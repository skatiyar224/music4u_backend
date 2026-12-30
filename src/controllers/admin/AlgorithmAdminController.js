const AlgorithmConfig = require('../../models/AlgorithmConfig');
const { DEFAULT_CONFIG, STRATEGIES } = require('../../models/AlgorithmConfig');
const YoutubeSong = require('../../models/YoutubeSong');
const { VIDEO_TYPES } = require('../../models/YoutubeSong');
const Song = require('../../models/Song');
const { sendJSON } = require('../../helpers/response');
const { extractYoutubeId, getYoutubeThumb } = require('../../helpers/youtube');
const { getAlgorithmConfig, getSmartUpNext, evaluateRankingMetrics } = require('../../services/recommendationEngine');
const { getDashboardAnalytics, getCatalogHealth } = require('../../services/analyticsService');
const { runPipelineJob, listJobs } = require('../../services/processingService');
const cache = require('../../services/cacheService');

async function getConfig(req, res) {
  try {
    const [config, jobs] = await Promise.all([getAlgorithmConfig(), listJobs(12)]);
    return sendJSON(res, {
      success: true,
      config,
      data: config,
      strategies: Object.entries(STRATEGIES).map(([key, s]) => ({ key, ...s })),
      jobs,
      cache: cache.getStats(),
    });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to load algorithm config' }, 500);
  }
}

async function updateConfig(req, res) {
  try {
    const body = req.body || {};
    let doc = await AlgorithmConfig.findOne({ key: 'default' });
    if (!doc) doc = new AlgorithmConfig(DEFAULT_CONFIG);

    if (body.active_strategy && STRATEGIES[body.active_strategy]) {
      doc.active_strategy = body.active_strategy;
      if (body.apply_strategy_preset) {
        doc.rec_weights = { ...STRATEGIES[body.active_strategy].rec_weights };
        doc.mmr_lambda = STRATEGIES[body.active_strategy].mmr_lambda;
      }
    }
    if (body.deterministic_mode !== undefined) doc.deterministic_mode = Boolean(body.deterministic_mode);
    if (body.rule_weights && typeof body.rule_weights === 'object') {
      doc.rule_weights = { ...(doc.rule_weights.toObject?.() || doc.rule_weights), ...body.rule_weights };
    }
    if (body.rec_weights && typeof body.rec_weights === 'object') {
      doc.rec_weights = { ...(doc.rec_weights.toObject?.() || doc.rec_weights), ...body.rec_weights };
    }
    if (body.mmr_lambda !== undefined) doc.mmr_lambda = Math.min(0.98, Math.max(0.3, Number(body.mmr_lambda)));
    if (body.exploration_rate !== undefined) doc.exploration_rate = Math.min(0.3, Math.max(0, Number(body.exploration_rate)));
    if (body.freshness_decay_rate !== undefined) doc.freshness_decay_rate = Math.min(0.2, Math.max(0.001, Number(body.freshness_decay_rate)));
    if (body.bayesian_prior_m !== undefined) doc.bayesian_prior_m = Math.min(100, Math.max(1, Number(body.bayesian_prior_m)));
    if (body.skip_penalty !== undefined) doc.skip_penalty = Math.min(0.8, Math.max(0, Number(body.skip_penalty)));
    if (body.max_creator_per_window !== undefined) doc.max_creator_per_window = Math.min(6, Math.max(1, Number(body.max_creator_per_window)));
    if (body.time_of_day_enabled !== undefined) doc.time_of_day_enabled = Boolean(body.time_of_day_enabled);
    if (body.cache_ttl_seconds !== undefined) doc.cache_ttl_seconds = Math.min(600, Math.max(10, Number(body.cache_ttl_seconds)));

    await doc.save();
    cache.flush();
    return sendJSON(res, { success: true, config: doc.toObject(), data: doc.toObject() });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed to update algorithm config' }, 500);
  }
}

async function resetConfig(req, res) {
  try {
    const doc = await AlgorithmConfig.findOneAndUpdate({ key: 'default' }, { $set: DEFAULT_CONFIG }, { upsert: true, new: true }).lean();
    cache.flush();
    return sendJSON(res, { success: true, config: doc, data: doc });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Reset failed' }, 500);
  }
}

async function simulate(req, res) {
  try {
    const body = req.body || {};
    const platform = body.platform === 'video' ? 'video' : 'audio';
    const userId = body.user_id || null;
    const seedIds = body.seed_id ? [String(body.seed_id)] : (Array.isArray(body.seed_ids) ? body.seed_ids : []);
    const videoType = body.video_type || null;
    const limit = Math.min(Math.max(Number(body.limit) || 10, 1), 25);
    const strategyOverride = body.strategy || null;

    const results = await getSmartUpNext({ platform, seedIds, userId, videoType, limit, explain: true, strategyOverride });
    const metrics = evaluateRankingMetrics(results);
    return sendJSON(res, { success: true, results, metrics, data: results, count: results.length });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Simulation failed' }, 500);
  }
}

/** Side-by-side A/B Strategy Comparison in Admin Studio */
async function compareStrategies(req, res) {
  try {
    const body = req.body || {};
    const platform = body.platform === 'video' ? 'video' : 'audio';
    const userId = body.user_id || null;
    const seedIds = body.seed_id ? [String(body.seed_id)] : [];
    const stratA = STRATEGIES[body.strategy_a] ? body.strategy_a : 'hybrid_ensemble';
    const stratB = STRATEGIES[body.strategy_b] ? body.strategy_b : 'markov_sequential';
    const limit = Math.min(Math.max(Number(body.limit) || 8, 1), 15);

    const [resA, resB] = await Promise.all([
      getSmartUpNext({ platform, seedIds, userId, limit, explain: true, strategyOverride: stratA }),
      getSmartUpNext({ platform, seedIds, userId, limit, explain: true, strategyOverride: stratB }),
    ]);

    const idsA = new Set(resA.map((x) => x.id));
    const overlap = resB.filter((x) => idsA.has(x.id)).length;

    return sendJSON(res, {
      success: true,
      strategy_a: { key: stratA, label: STRATEGIES[stratA].label, items: resA, metrics: evaluateRankingMetrics(resA) },
      strategy_b: { key: stratB, label: STRATEGIES[stratB].label, items: resB, metrics: evaluateRankingMetrics(resB) },
      overlap_count: overlap,
    });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'A/B comparison failed' }, 500);
  }
}

async function runJob(req, res) {
  try {
    const jobType = req.body?.job_type || 'full_pipeline';
    const triggeredBy = req.adminUser?.email || 'admin';
    const out = await runPipelineJob(jobType, triggeredBy);
    return sendJSON(res, { success: true, ...out });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Processing job failed' }, 500);
  }
}

async function getJobs(req, res) {
  try {
    const jobs = await listJobs(25);
    return sendJSON(res, { success: true, jobs, data: jobs });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to load jobs' }, 500);
  }
}

async function recalculate(req, res) {
  try {
    const out = await runPipelineJob('recalculate_scores', req.adminUser?.email || 'admin');
    return sendJSON(res, { success: true, ...out.summary, job: out.job });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Recalculation failed' }, 500);
  }
}

async function flushCache(req, res) {
  const cleared = cache.flush();
  return sendJSON(res, { success: true, cleared, cache: cache.getStats() });
}

async function analytics(req, res) {
  try {
    const data = await getDashboardAnalytics();
    return sendJSON(res, { success: true, data, ...data });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Analytics failed' }, 500);
  }
}

async function catalogHealth(req, res) {
  try {
    const data = await getCatalogHealth();
    return sendJSON(res, { success: true, data, ...data });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Health check failed' }, 500);
  }
}

async function bulkImportVideos(req, res) {
  try {
    const body = req.body || {};
    const items = Array.isArray(body.items) ? body.items : [];
    const defaultType = VIDEO_TYPES.includes(body.video_type) ? body.video_type : 'music_video';
    const defaultLanguage = body.language || 'Hindi';
    const defaultMood = body.mood || 'chill';
    const defaultCategoryId = body.category_id || null;

    if (!items.length) return sendJSON(res, { success: false, message: 'No video items provided' }, 422);

    let created = 0, skipped = 0;
    const errors = [];

    for (const raw of items) {
      const videoId = extractYoutubeId(raw.youtube_url || raw.youtube_video_id || raw.url);
      if (!videoId) { errors.push(`Invalid YouTube URL: ${raw.youtube_url || raw.url || raw.name}`); continue; }
      if (await YoutubeSong.findOne({ youtube_video_id: videoId })) { skipped++; continue; }

      const vtype = VIDEO_TYPES.includes(raw.video_type) ? raw.video_type : defaultType;
      const tags = Array.isArray(raw.tags)
        ? raw.tags
        : String(raw.tags || raw.keywords || `${vtype},${defaultMood}`).split(/[,;|]+/).map((t) => t.trim().toLowerCase()).filter(Boolean);

      await YoutubeSong.create({
        name: (raw.name || `YouTube Video (${videoId})`).trim(),
        artist: raw.artist || raw.channel_name || 'Creator',
        channel_name: raw.channel_name || raw.artist || 'YouTube Channel',
        description: raw.description || null,
        youtube_video_id: videoId,
        thumb_url: getYoutubeThumb(videoId),
        video_type: vtype,
        duration_seconds: raw.duration_seconds ? Number(raw.duration_seconds) : 240,
        category_id: raw.category_id || defaultCategoryId || null,
        language: raw.language || defaultLanguage,
        mood: raw.mood || defaultMood,
        tags,
        keywords: raw.keywords || tags.join(', '),
        year: raw.year ? Number(raw.year) : new Date().getFullYear(),
        is_active: true,
        is_available: true,
      });
      created++;
    }
    cache.flush();
    return sendJSON(res, { success: true, created, skipped, errors, message: `Imported ${created} videos (${skipped} duplicates skipped)` });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Bulk import failed' }, 500);
  }
}

async function bulkTagAudio(req, res) {
  try {
    const body = req.body || {};
    const songIds = Array.isArray(body.song_ids) ? body.song_ids : [];
    if (!songIds.length) return sendJSON(res, { success: false, message: 'song_ids required' }, 422);
    const patch = {};
    if (body.mood) patch.mood = String(body.mood).trim().toLowerCase();
    if (body.language) patch.language = String(body.language).trim();
    if (body.category_id) patch.category_id = body.category_id;
    if (body.tags) patch.tags = String(body.tags).split(/[,;|]+/).map((t) => t.trim().toLowerCase()).filter(Boolean);
    const resUpdate = await Song.updateMany({ _id: { $in: songIds } }, { $set: patch });
    cache.flush();
    return sendJSON(res, { success: true, modified: resUpdate.modifiedCount || 0 });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Bulk tag failed' }, 500);
  }
}

module.exports = {
  getConfig, updateConfig, resetConfig, simulate, compareStrategies,
  runJob, getJobs, recalculate, flushCache, analytics, catalogHealth,
  bulkImportVideos, bulkTagAudio,
};
