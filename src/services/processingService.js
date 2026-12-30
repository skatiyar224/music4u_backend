const Song = require('../models/Song');
const YoutubeSong = require('../models/YoutubeSong');
const Playlist = require('../models/Playlist');
const User = require('../models/User');
const UserToken = require('../models/UserToken');
const UserSubscription = require('../models/UserSubscription');
const PlayTransition = require('../models/PlayTransition');
const ProcessingJob = require('../models/ProcessingJob');
const AlgorithmConfig = require('../models/AlgorithmConfig');
const cache = require('./cacheService');

async function runLoggedJob(jobType, triggeredBy, fn) {
  const start = Date.now();
  const job = await ProcessingJob.create({
    job_type: jobType,
    status: 'running',
    triggered_by: triggeredBy || 'admin',
  });
  try {
    const summary = await fn();
    job.status = 'completed';
    job.duration_ms = Date.now() - start;
    job.summary = summary;
    await job.save();
    return { job: job.toObject(), summary };
  } catch (err) {
    job.status = 'failed';
    job.duration_ms = Date.now() - start;
    job.error_message = err.message;
    await job.save();
    throw err;
  }
}

async function recalculateScores() {
  const [songs, videos] = await Promise.all([Song.find({}).lean(), YoutubeSong.find({}).lean()]);
  const buildOps = (docs) => {
    const maxEng = Math.max(1, ...docs.map((d) => (d.play_count || 0) + (d.like_count || 0) * 3));
    return docs.map((d) => {
      const pop = Math.log1p((d.play_count || 0) + (d.like_count || 0) * 3) / Math.log1p(maxEng);
      const comp = Math.min(1, Math.max(0, Number(d.avg_completion ?? 0.8)));
      const skipRatio = (d.skip_count || 0) / Math.max(1, (d.play_count || 0) + (d.skip_count || 0));
      const score = Math.max(0, Math.min(1, 0.48 * pop + 0.37 * comp + 0.15 * (1 - skipRatio)));
      return {
        updateOne: {
          filter: { _id: d._id },
          update: { $set: { engagement_score: Number(score.toFixed(4)) } },
        },
      };
    });
  };
  const sOps = buildOps(songs);
  const vOps = buildOps(videos);
  if (sOps.length) await Song.bulkWrite(sOps);
  if (vOps.length) await YoutubeSong.bulkWrite(vOps);
  await AlgorithmConfig.findOneAndUpdate({ key: 'default' }, { $set: { last_recalculated_at: new Date() } }, { upsert: true });
  const flushed = cache.flush();
  return { songs_updated: sOps.length, videos_updated: vOps.length, cache_flushed: flushed };
}

async function rebuildMarkovGraph() {
  const playlists = await Playlist.find({}).lean();
  let audioEdges = 0;
  let videoEdges = 0;

  for (const pl of playlists) {
    const sIds = (pl.songs || []).sort((a, b) => (a.position || 0) - (b.position || 0)).map((s) => s.song_id).filter(Boolean);
    for (let i = 0; i < sIds.length - 1; i++) {
      await PlayTransition.findOneAndUpdate(
        { platform: 'audio', from_id: sIds[i], to_id: sIds[i + 1] },
        { $inc: { count: 1, completion_sum: 0.88 }, $set: { last_seen_at: new Date() } },
        { upsert: true }
      );
      audioEdges++;
    }
    const vIds = (pl.yt_videos || []).sort((a, b) => (a.position || 0) - (b.position || 0)).map((v) => v.yt_id).filter(Boolean);
    for (let i = 0; i < vIds.length - 1; i++) {
      await PlayTransition.findOneAndUpdate(
        { platform: 'video', from_id: vIds[i], to_id: vIds[i + 1] },
        { $inc: { count: 1, completion_sum: 0.86 }, $set: { last_seen_at: new Date() } },
        { upsert: true }
      );
      videoEdges++;
    }
  }
  cache.flush();
  return { audio_transitions_reinforced: audioEdges, video_transitions_reinforced: videoEdges };
}

const MOOD_KEYWORDS = {
  chill: ['lofi', 'lo-fi', 'study', 'rain', 'chill', 'cafe', 'coffee', 'focus'],
  romantic: ['love', 'romantic', 'dil', 'ishq', 'pyaar', 'heart', 'monsoon'],
  party: ['party', 'dance', 'club', 'dj', 'heels', 'banger', 'festival'],
  workout: ['phonk', 'gym', 'workout', 'bass', 'drift', 'turbo', 'cyberpunk'],
  calm: ['sleep', 'calm', 'ambient', 'sufi', 'ghazal', 'peace', 'acoustic'],
  focused: ['podcast', 'ai', 'tech', 'engineering', 'startup', 'system'],
};

function inferMoodFromText(text) {
  const lower = String(text || '').toLowerCase();
  for (const [mood, kws] of Object.entries(MOOD_KEYWORDS)) {
    if (kws.some((k) => lower.includes(k))) return mood;
  }
  return 'chill';
}

async function autoEnrichMetadata() {
  const untaggedSongs = await Song.find({ $or: [{ mood: null }, { mood: '' }, { tags: { $size: 0 } }] }).limit(100);
  let enrichedSongs = 0;
  for (const s of untaggedSongs) {
    const text = `${s.name} ${s.description || ''} ${s.keywords || ''}`;
    if (!s.mood) s.mood = inferMoodFromText(text);
    if (!s.tags || !s.tags.length) {
      s.tags = [s.mood, (s.language || 'music').toLowerCase()].filter(Boolean);
    }
    await s.save();
    enrichedSongs++;
  }

  const untaggedVideos = await YoutubeSong.find({ $or: [{ mood: null }, { mood: '' }, { tags: { $size: 0 } }] }).limit(100);
  let enrichedVideos = 0;
  for (const v of untaggedVideos) {
    const text = `${v.name} ${v.description || ''} ${v.keywords || ''} ${v.video_type || ''}`;
    if (!v.mood) v.mood = inferMoodFromText(text);
    if (!v.tags || !v.tags.length) {
      v.tags = [v.video_type || 'video', v.mood].filter(Boolean);
    }
    await v.save();
    enrichedVideos++;
  }

  cache.flush();
  return { enriched_songs: enrichedSongs, enriched_videos: enrichedVideos };
}

async function cleanupExpired() {
  const now = new Date();
  const [tokRes, subRes, usrRes] = await Promise.all([
    UserToken.deleteMany({ expires_at: { $ne: null, $lt: now } }),
    UserSubscription.updateMany({ status: 'active', expires_at: { $lt: now } }, { $set: { status: 'expired' } }),
    User.updateMany(
      { plan_slug: { $ne: 'free' }, subscription_expires_at: { $ne: null, $lt: now } },
      { $set: { plan_slug: 'free', subscription_expires_at: null } }
    ),
  ]);
  return {
    expired_tokens_removed: tokRes.deletedCount || 0,
    expired_subscriptions_updated: subRes.modifiedCount || 0,
    downgraded_users: usrRes.modifiedCount || 0,
  };
}

async function runPipelineJob(jobType = 'full_pipeline', triggeredBy = 'admin') {
  return runLoggedJob(jobType, triggeredBy, async () => {
    if (jobType === 'recalculate_scores') return recalculateScores();
    if (jobType === 'rebuild_markov_graph') return rebuildMarkovGraph();
    if (jobType === 'auto_enrich_metadata') return autoEnrichMetadata();
    if (jobType === 'cleanup_expired') return cleanupExpired();

    // full_pipeline
    const scores = await recalculateScores();
    const markov = await rebuildMarkovGraph();
    const enrich = await autoEnrichMetadata();
    const cleanup = await cleanupExpired();
    return { scores, markov, enrich, cleanup };
  });
}

async function listJobs(limit = 20) {
  const rows = await ProcessingJob.find({}).sort({ created_at: -1 }).limit(limit).lean();
  return rows.map((r) => ({ ...r, id: String(r._id) }));
}

module.exports = { runPipelineJob, listJobs, recalculateScores, rebuildMarkovGraph };
