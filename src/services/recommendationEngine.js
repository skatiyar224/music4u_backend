const mongoose = require('mongoose');
const Song = require('../models/Song');
const YoutubeSong = require('../models/YoutubeSong');
const Playlist = require('../models/Playlist');
const UserLike = require('../models/UserLike');
const PlayTransition = require('../models/PlayTransition');
const AlgorithmConfig = require('../models/AlgorithmConfig');
const { DEFAULT_CONFIG, STRATEGIES } = require('../models/AlgorithmConfig');
const { UserRecentPlay, UserYtRecentPlay } = require('../models/UserPlay');
const cache = require('./cacheService');

function isValidObjectId(id) {
  return Boolean(id && mongoose.Types.ObjectId.isValid(id) && String(id).length === 24);
}

/** Deterministic FNV-1a 32-bit hash -> float in [0, 1) for 100% consistent rankings */
function deterministicUnit(seedStr) {
  let h = 2166136261;
  const s = String(seedStr || 'music4u');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

function getDateBucket() {
  const d = new Date();
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
}

async function getAlgorithmConfig() {
  const cached = cache.get('algo:config');
  if (cached) return cached;
  let doc = await AlgorithmConfig.findOne({ key: 'default' }).lean();
  if (!doc) {
    doc = await AlgorithmConfig.create(DEFAULT_CONFIG);
    doc = doc.toObject();
  }
  const merged = {
    ...DEFAULT_CONFIG,
    ...doc,
    rule_weights: { ...DEFAULT_CONFIG.rule_weights, ...(doc.rule_weights || {}) },
    rec_weights: { ...DEFAULT_CONFIG.rec_weights, ...(doc.rec_weights || {}) },
  };
  cache.set('algo:config', merged, 120);
  return merged;
}

function extractTokens(item, platform) {
  const tokens = [];
  const push = (prefix, val, repeat = 1) => {
    if (!val) return;
    const clean = String(val).toLowerCase().trim();
    if (!clean) return;
    for (let i = 0; i < repeat; i++) tokens.push(`${prefix}:${clean}`);
  };
  push('cat', item.category_id, 2);
  push('sub', item.sub_category_id, 2);
  push('art', item.artist, 2);
  push('lang', item.language, 2);
  push('mood', item.mood, 2);
  if (platform === 'video') {
    push('vtype', item.video_type, 3);
    push('ch', item.channel_name, 2);
  }
  if (Array.isArray(item.tags)) item.tags.forEach((t) => push('tag', t, 1));
  if (item.keywords) String(item.keywords).split(/[,;|]+/).forEach((k) => push('kw', k, 1));
  return tokens;
}

function buildTfIdfIndex(docs, platform) {
  const df = new Map();
  const docTokens = new Map();
  const N = Math.max(1, docs.length);
  for (const d of docs) {
    const id = String(d._id || d.id);
    const toks = extractTokens(d, platform);
    docTokens.set(id, toks);
    for (const t of new Set(toks)) df.set(t, (df.get(t) || 0) + 1);
  }
  const vectors = new Map();
  for (const [id, toks] of docTokens.entries()) {
    const tf = new Map();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
    const vec = new Map();
    let normSq = 0;
    for (const [t, count] of tf.entries()) {
      const idf = Math.log((N + 1) / ((df.get(t) || 0) + 1)) + 1;
      const w = (1 + Math.log(count)) * idf;
      vec.set(t, w);
      normSq += w * w;
    }
    vectors.set(id, { vec, norm: Math.sqrt(normSq) || 1 });
  }
  return vectors;
}

function cosineSimilarity(vA, vB) {
  if (!vA || !vB) return 0;
  let dot = 0;
  const [small, big] = vA.vec.size <= vB.vec.size ? [vA.vec, vB.vec] : [vB.vec, vA.vec];
  for (const [k, w] of small.entries()) {
    const bw = big.get(k);
    if (bw) dot += w * bw;
  }
  return Math.min(1, dot / (vA.norm * vB.norm));
}

function audioFeatureSimilarity(a, b) {
  const bpmA = Math.min(200, Math.max(50, Number(a.bpm || 110))) / 200;
  const bpmB = Math.min(200, Math.max(50, Number(b.bpm || 110))) / 200;
  const eA = Number(a.energy ?? 0.65);
  const eB = Number(b.energy ?? 0.65);
  const vA = Number(a.valence ?? 0.6);
  const vB = Number(b.valence ?? 0.6);
  const acA = Number(a.acousticness ?? 0.3);
  const acB = Number(b.acousticness ?? 0.3);
  const dist = Math.sqrt(
    Math.pow(bpmA - bpmB, 2) * 1.4 +
    Math.pow(eA - eB, 2) * 1.3 +
    Math.pow(vA - vB, 2) * 1.0 +
    Math.pow(acA - acB, 2) * 0.9
  );
  return Math.exp(-dist * 1.8);
}

/** Bayesian Smoothed Popularity & Quality Rating */
function bayesianPopularity(item, maxEng, priorM = 15) {
  const plays = Number(item.play_count || 0);
  const likes = Number(item.like_count || 0);
  const comp = Math.min(1, Math.max(0, Number(item.avg_completion ?? 0.78)));
  const rawEng = plays + likes * 3;
  const logPop = Math.log1p(rawEng) / Math.log1p(Math.max(1, maxEng));
  // Smooth completion quality with Bayesian prior (0.75) so low-play items aren't noisy
  const smoothedQuality = (plays * comp + priorM * 0.75) / (plays + priorM);
  return Math.min(1, 0.55 * logPop + 0.45 * smoothedQuality);
}

function getCurrentTimeSlot() {
  const hr = new Date().getHours();
  if (hr >= 5 && hr < 12) return 'morning';
  if (hr >= 12 && hr < 17) return 'afternoon';
  if (hr >= 17 && hr < 22) return 'evening';
  return 'night';
}

const TIME_SLOT_MOODS = {
  morning: new Set(['calm', 'happy', 'focused', 'inspiring', 'chill']),
  afternoon: new Set(['focused', 'energetic', 'happy', 'curious', 'workout']),
  evening: new Set(['party', 'energetic', 'romantic', 'happy', 'soulful']),
  night: new Set(['chill', 'calm', 'romantic', 'suspense', 'soulful']),
};

const TIME_SLOT_VIDEO_TYPES = {
  morning: new Set(['podcast', 'educational', 'live_session']),
  afternoon: new Set(['podcast', 'documentary', 'educational', 'music_video']),
  evening: new Set(['music_video', 'live_session', 'comedy']),
  night: new Set(['storytelling', 'documentary', 'live_session', 'podcast']),
};

function computeTimeContextScore(item, platform) {
  const slot = getCurrentTimeSlot();
  let score = 0.45;
  if (item.mood && TIME_SLOT_MOODS[slot].has(String(item.mood).toLowerCase())) score += 0.38;
  if (platform === 'video' && item.video_type && TIME_SLOT_VIDEO_TYPES[slot].has(item.video_type)) score += 0.17;
  if (platform === 'audio') {
    const energy = Number(item.energy ?? 0.65);
    if (slot === 'night' && energy <= 0.55) score += 0.17;
    else if (slot === 'evening' && energy >= 0.65) score += 0.17;
    else if (slot === 'morning' && energy >= 0.35 && energy <= 0.75) score += 0.12;
  }
  return Math.min(1, score);
}

function serializeMedia(doc, platform, extra = {}) {
  const isAudio = platform === 'audio';
  return {
    ...doc,
    id: String(doc._id || doc.id),
    source: isAudio ? 'audio' : 'youtube',
    platform,
    video_type: isAudio ? undefined : (doc.video_type || 'music_video'),
    thumb_url: isAudio
      ? (doc.image_path || null)
      : (doc.thumb_url || (doc.youtube_video_id ? `https://img.youtube.com/vi/${doc.youtube_video_id}/hqdefault.jpg` : null)),
    ...extra,
  };
}

/** Record sequential Markov Chain transition (from_id -> to_id) */
async function recordTransition(platform, fromId, toId, completionRate = 0.85) {
  if (!isValidObjectId(fromId) || !isValidObjectId(toId) || String(fromId) === String(toId)) return;
  try {
    await PlayTransition.findOneAndUpdate(
      { platform, from_id: fromId, to_id: toId },
      {
        $inc: { count: 1, completion_sum: Math.min(1, Math.max(0.1, Number(completionRate) || 0.85)) },
        $set: { last_seen_at: new Date() },
      },
      { upsert: true }
    );
  } catch {}
}

/** Query Markov transition probability map from seed tracks */
async function getMarkovScores(seedIds, platform) {
  const validSeeds = seedIds.filter(isValidObjectId);
  if (!validSeeds.length) return new Map();

  const rows = await PlayTransition.find({
    platform,
    from_id: { $in: validSeeds },
  }).sort({ count: -1 }).limit(120).lean();

  const scores = new Map();
  const lastSeed = String(validSeeds[validSeeds.length - 1]);

  for (const r of rows) {
    const to = String(r.to_id);
    const avgComp = r.count > 0 ? Math.min(1, (r.completion_sum || r.count * 0.8) / r.count) : 0.8;
    const recencyWeight = String(r.from_id) === lastSeed ? 1.8 : 1.0;
    const val = Math.log1p(r.count) * avgComp * recencyWeight;
    scores.set(to, (scores.get(to) || 0) + val);
  }
  return scores;
}

async function buildUserTasteProfile(userId, platform = 'audio') {
  if (!isValidObjectId(userId)) return null;
  const cacheKey = `taste:${platform}:${userId}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const config = await getAlgorithmConfig();
  const isAudio = platform === 'audio';

  const [recents, likes] = await Promise.all([
    isAudio
      ? UserRecentPlay.find({ user_id: userId }).sort({ last_played_at: -1 }).limit(60).populate('song_id').lean()
      : UserYtRecentPlay.find({ user_id: userId }).sort({ last_played_at: -1 }).limit(60).populate('yt_id').lean(),
    UserLike.find({ user_id: userId, target_type: platform }).limit(100).lean(),
  ]);

  const likedIds = new Set(likes.map((l) => String(l.target_id)));
  const likedDocs = likedIds.size
    ? await (isAudio ? Song : YoutubeSong).find({ _id: { $in: [...likedIds] } }).lean()
    : [];

  const weights = {
    category: new Map(), subCategory: new Map(), artist: new Map(),
    language: new Map(), mood: new Map(), videoType: new Map(), tags: new Map(),
  };
  const skippedPenalty = new Map();
  const recentIds = new Set();
  let totalPlays = 0;

  const bump = (map, key, val) => {
    if (!key) return;
    const k = String(key).toLowerCase();
    map.set(k, (map.get(k) || 0) + val);
  };

  const now = Date.now();
  for (const rec of recents) {
    const doc = isAudio ? rec.song_id : rec.yt_id;
    if (!doc) continue;
    const id = String(doc._id);
    recentIds.add(id);
    totalPlays += Number(rec.play_count || 1);

    const daysAgo = Math.max(0, (now - new Date(rec.last_played_at || now).getTime()) / 86400000);
    const decay = Math.exp(-0.07 * daysAgo);
    const completion = Math.min(1, Math.max(0, Number(rec.completion_rate ?? 0.72)));

    if ((rec.skip_count || 0) >= 2 && completion < 0.25) {
      skippedPenalty.set(id, config.skip_penalty ?? 0.35);
      continue;
    }

    const signal = Math.log1p(rec.play_count || 1) * (0.35 + 0.65 * completion) * decay;
    bump(weights.category, doc.category_id, signal * 1.4);
    bump(weights.subCategory, doc.sub_category_id, signal * 1.25);
    bump(weights.artist, doc.artist || doc.channel_name, signal * 1.4);
    bump(weights.language, doc.language, signal * 1.0);
    bump(weights.mood, doc.mood, signal * 1.25);
    if (!isAudio) bump(weights.videoType, doc.video_type, signal * 1.55);
    (doc.tags || []).forEach((t) => bump(weights.tags, t, signal * 0.6));
  }

  for (const doc of likedDocs) {
    bump(weights.category, doc.category_id, 2.5);
    bump(weights.subCategory, doc.sub_category_id, 2.1);
    bump(weights.artist, doc.artist || doc.channel_name, 2.7);
    bump(weights.language, doc.language, 1.5);
    bump(weights.mood, doc.mood, 2.2);
    if (!isAudio) bump(weights.videoType, doc.video_type, 2.6);
    (doc.tags || []).forEach((t) => bump(weights.tags, t, 1.0));
  }

  const profile = { weights, likedIds, recentIds, skippedPenalty, totalPlays };
  cache.set(cacheKey, profile, 90);
  return profile;
}

function computeUserAffinity(item, profile) {
  if (!profile) return 0.5;
  const { weights, skippedPenalty } = profile;
  const id = String(item._id || item.id);
  const read = (map, key) => (key ? map.get(String(key).toLowerCase()) || 0 : 0);

  let raw = 0;
  raw += read(weights.category, item.category_id) * 1.5;
  raw += read(weights.subCategory, item.sub_category_id) * 1.25;
  raw += read(weights.artist, item.artist || item.channel_name) * 1.45;
  raw += read(weights.language, item.language) * 1.0;
  raw += read(weights.mood, item.mood) * 1.25;
  if (item.video_type) raw += read(weights.videoType, item.video_type) * 1.65;
  (item.tags || []).forEach((t) => { raw += read(weights.tags, t) * 0.5; });

  const normalized = 1 - Math.exp(-raw / 8);
  return Math.max(0, Math.min(1, normalized - (skippedPenalty.get(id) || 0)));
}

/** Item-Item Collaborative Filtering across Playlists + Shared User Histories */
async function getCollaborativeScores(seedIds, platform) {
  const validSeeds = seedIds.filter(isValidObjectId);
  if (!validSeeds.length) return new Map();

  const isAudio = platform === 'audio';
  const plField = isAudio ? 'songs.song_id' : 'yt_videos.yt_id';
  const PlayModel = isAudio ? UserRecentPlay : UserYtRecentPlay;
  const itemKey = isAudio ? 'song_id' : 'yt_id';

  const [playlists, seedUserPlays] = await Promise.all([
    Playlist.find({ [plField]: { $in: validSeeds } }).limit(80).lean(),
    PlayModel.find({ [itemKey]: { $in: validSeeds } }).select('user_id').limit(60).lean(),
  ]);

  const counts = new Map();
  const seedSet = new Set(validSeeds.map(String));

  // 1. Playlist co-occurrence (weight 1.5)
  for (const pl of playlists) {
    const ids = isAudio
      ? (pl.songs || []).map((s) => String(s.song_id))
      : (pl.yt_videos || []).map((v) => String(v.yt_id));
    for (const id of ids) {
      if (!seedSet.has(id)) counts.set(id, (counts.get(id) || 0) + 1.5);
    }
  }

  // 2. Peer-listener co-consumption (weight 1.0)
  const peerUserIds = [...new Set(seedUserPlays.map((p) => String(p.user_id)))].slice(0, 30);
  if (peerUserIds.length) {
    const peerItems = await PlayModel.find({
      user_id: { $in: peerUserIds },
      [itemKey]: { $nin: validSeeds },
    }).select(`${itemKey} completion_rate`).limit(200).lean();

    for (const row of peerItems) {
      const id = String(row[itemKey]);
      if (!seedSet.has(id)) {
        counts.set(id, (counts.get(id) || 0) + Math.max(0.3, Number(row.completion_rate ?? 0.75)));
      }
    }
  }

  return counts;
}

function diversifyCandidates(scored, limit, { lambda = 0.78, maxCreator = 2 } = {}) {
  const selected = [];
  const remaining = [...scored];
  const creatorCount = new Map();

  while (selected.length < limit && remaining.length > 0) {
    let bestIdx = -1;
    let bestMmr = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      const creator = (cand.cand.artist || cand.cand.channel_name || '').toLowerCase();
      if (creator && (creatorCount.get(creator) || 0) >= maxCreator && remaining.length > limit - selected.length) {
        continue;
      }

      let maxSim = 0;
      for (const picked of selected) {
        let sim = 0;
        if (creator && creator === (picked.cand.artist || picked.cand.channel_name || '').toLowerCase()) sim += 0.65;
        if (cand.cand.mood && cand.cand.mood === picked.cand.mood) sim += 0.15;
        if (cand.cand.sub_category_id && String(cand.cand.sub_category_id) === String(picked.cand.sub_category_id)) sim += 0.2;
        if (sim > maxSim) maxSim = sim;
      }

      const mmr = lambda * cand.total - (1 - lambda) * maxSim;
      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) bestIdx = 0;
    const chosen = remaining.splice(bestIdx, 1)[0];
    const creator = (chosen.cand.artist || chosen.cand.channel_name || '').toLowerCase();
    if (creator) creatorCount.set(creator, (creatorCount.get(creator) || 0) + 1);
    selected.push(chosen);
  }

  return selected;
}

/** Evaluate list quality metrics (Diversity, Creator Coverage, Avg Score) for Admin Studio A/B Testing */
function evaluateRankingMetrics(items) {
  if (!items.length) return { count: 0, avg_score: 0, creator_diversity: 0, mood_diversity: 0 };
  const creators = new Set(items.map((x) => (x.artist || x.channel_name || '').toLowerCase()).filter(Boolean));
  const moods = new Set(items.map((x) => (x.mood || x.video_type || '').toLowerCase()).filter(Boolean));
  const avgScore = items.reduce((s, x) => s + Number(x.match_score || 0), 0) / items.length;
  return {
    count: items.length,
    avg_score: Number(avgScore.toFixed(3)),
    creator_diversity: Number((creators.size / items.length).toFixed(2)),
    mood_diversity: Number((moods.size / items.length).toFixed(2)),
  };
}

/**
 * Deterministic, Multi-Strategy Smart "Up Next / Autoplay / Track Radio" Engine
 */
async function getSmartUpNext({
  platform = 'audio',
  seedIds = [],
  excludeIds = [],
  userId = null,
  videoType = null,
  mood = null,
  limit = 15,
  explain = false,
  strategyOverride = null,
}) {
  const config = await getAlgorithmConfig();
  const strategyKey = strategyOverride && STRATEGIES[strategyOverride] ? strategyOverride : config.active_strategy;
  const strategyObj = STRATEGIES[strategyKey] || STRATEGIES.hybrid_ensemble;

  const w = strategyOverride
    ? strategyObj.rec_weights
    : { ...strategyObj.rec_weights, ...(config.rec_weights || {}) };

  const mmrLambda = strategyOverride ? strategyObj.mmr_lambda : (config.mmr_lambda ?? 0.78);
  const isAudio = platform === 'audio';
  const Model = isAudio ? Song : YoutubeSong;

  const cleanSeeds = (Array.isArray(seedIds) ? seedIds : []).filter(isValidObjectId).map(String);
  const cleanExclude = (Array.isArray(excludeIds) ? excludeIds : []).filter(isValidObjectId).map(String);
  const excludeSet = new Set([...cleanSeeds, ...cleanExclude]);

  const baseFilter = isAudio ? { is_active: true } : { is_active: true, is_available: true };
  if (!isAudio && videoType && videoType !== 'all') baseFilter.video_type = videoType;
  if (mood && mood !== 'all') baseFilter.mood = new RegExp(`^${String(mood).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

  const [seeds, initialCandidates, tasteProfile, collabMap, markovMap] = await Promise.all([
    cleanSeeds.length ? Model.find({ _id: { $in: cleanSeeds } }).lean() : Promise.resolve([]),
    Model.find({ ...baseFilter, _id: { $nin: [...excludeSet] } }).limit(300).lean(),
    userId ? buildUserTasteProfile(userId, platform) : Promise.resolve(null),
    cleanSeeds.length ? getCollaborativeScores(cleanSeeds, platform) : Promise.resolve(new Map()),
    cleanSeeds.length ? getMarkovScores(cleanSeeds, platform) : Promise.resolve(new Map()),
  ]);

  let candidates = initialCandidates;
  if (!candidates.length) {
    const lastPlayed = cleanSeeds.length ? [cleanSeeds[cleanSeeds.length - 1]] : [];
    candidates = await Model.find({ is_active: true, ...(!isAudio ? { is_available: true } : {}), _id: { $nin: lastPlayed } }).limit(120).lean();
  }

  if (!isAudio && candidates.length < Math.min(limit, 5) && baseFilter.video_type) {
    delete baseFilter.video_type;
    const extra = await Model.find({ ...baseFilter, _id: { $nin: [...excludeSet, ...candidates.map((c) => String(c._id))] } }).limit(60).lean();
    candidates = [...candidates, ...extra];
  }

  const allDocs = [...seeds, ...candidates];
  const tfidf = buildTfIdfIndex(allDocs, platform);

  const maxCollab = Math.max(1, ...collabMap.values());
  const maxMarkov = Math.max(1, ...markovMap.values());
  const maxEng = Math.max(1, ...candidates.map((c) => (c.play_count || 0) + (c.like_count || 0) * 3));
  const explore = Number(config.exploration_rate ?? 0.04);
  const dateBucket = getDateBucket();

  const scored = candidates.map((cand) => {
    const id = String(cand._id);
    const candVec = tfidf.get(id);

    let tfidfSim = 0.5;
    let audioFeatSim = 0.5;

    if (seeds.length) {
      let simSum = 0;
      let featSum = 0;
      let wTotal = 0;
      seeds.forEach((seed, idx) => {
        const weight = idx === seeds.length - 1 ? 2.2 : 1.0;
        const seedVec = tfidf.get(String(seed._id));
        const yearProx = seed.year && cand.year ? Math.exp(-Math.abs(seed.year - cand.year) / 6) : 0.6;
        simSum += (cosineSimilarity(seedVec, candVec) * 0.85 + yearProx * 0.15) * weight;
        featSum += (isAudio ? audioFeatureSimilarity(seed, cand) : (seed.video_type === cand.video_type ? 1 : 0.25)) * weight;
        wTotal += weight;
      });
      tfidfSim = simSum / wTotal;
      audioFeatSim = featSum / wTotal;
    }

    const collab = collabMap.has(id) ? collabMap.get(id) / maxCollab : 0;
    const markov = markovMap.has(id) ? markovMap.get(id) / maxMarkov : 0;
    const affinity = tasteProfile ? computeUserAffinity(cand, tasteProfile) : 0.5;
    const pop = bayesianPopularity(cand, maxEng, config.bayesian_prior_m ?? 15);
    const timeCtx = config.time_of_day_enabled ? computeTimeContextScore(cand, platform) : 0.5;
    const novelty = tasteProfile?.recentIds?.has(id) ? -0.12 : 0.04;

    // Deterministic seeded jitter (100% consistent across page refreshes!)
    const jitter = config.deterministic_mode
      ? deterministicUnit(`${userId || 'guest'}:${dateBucket}:${cleanSeeds.join(',')}:${id}`) * explore
      : Math.random() * explore;

    const total =
      (w.content_similarity ?? 0.30) * tfidfSim +
      (w.audio_feature_similarity ?? 0.14) * audioFeatSim +
      (w.user_affinity ?? 0.20) * affinity +
      (w.collaborative ?? 0.14) * collab +
      (w.markov_transition ?? 0.10) * markov +
      (w.popularity ?? 0.06) * pop +
      (w.time_context ?? 0.06) * timeCtx +
      novelty +
      jitter;

    return {
      cand,
      total,
      breakdown: {
        strategy: strategyKey,
        content_similarity: Number(tfidfSim.toFixed(3)),
        feature_similarity: Number(audioFeatSim.toFixed(3)),
        user_affinity: Number(affinity.toFixed(3)),
        collaborative: Number(collab.toFixed(3)),
        markov_transition: Number(markov.toFixed(3)),
        popularity: Number(pop.toFixed(3)),
        time_context: Number(timeCtx.toFixed(3)),
        final_score: Number(total.toFixed(3)),
      },
    };
  });

  // Stable deterministic tie-break by _id
  scored.sort((a, b) => (b.total - a.total) || String(a.cand._id).localeCompare(String(b.cand._id)));

  const diversified = diversifyCandidates(scored, limit, {
    lambda: mmrLambda,
    maxCreator: config.max_creator_per_window ?? 2,
  });

  return diversified.map(({ cand, total, breakdown }) =>
    serializeMedia(cand, platform, {
      match_score: Number(total.toFixed(3)),
      ...(explain ? { score_breakdown: breakdown } : {}),
    })
  );
}

/** Deterministic Personalized "Made For You" Feed */
async function getForYouFeed({ platform = 'audio', userId = null, videoType = null, mood = null, limit = 16 }) {
  const slot = getCurrentTimeSlot();
  const cacheKey = `foryou:${platform}:${userId || 'guest'}:${videoType || 'all'}:${mood || 'all'}:${slot}:${limit}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const config = await getAlgorithmConfig();
  const isAudio = platform === 'audio';
  const Model = isAudio ? Song : YoutubeSong;
  const filter = isAudio ? { is_active: true } : { is_active: true, is_available: true };
  if (!isAudio && videoType && videoType !== 'all') filter.video_type = videoType;
  if (mood && mood !== 'all') filter.mood = new RegExp(`^${String(mood).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

  const [candidates, tasteProfile] = await Promise.all([
    Model.find(filter).limit(250).lean(),
    userId ? buildUserTasteProfile(userId, platform) : Promise.resolve(null),
  ]);

  const now = Date.now();
  const maxEng = Math.max(1, ...candidates.map((c) => (c.play_count || 0) + (c.like_count || 0) * 3));
  const rw = config.rule_weights;
  const decayRate = Number(config.freshness_decay_rate ?? 0.015);
  const dateBucket = getDateBucket();

  const scored = candidates.map((cand) => {
    const id = String(cand._id);
    const affinity = tasteProfile ? computeUserAffinity(cand, tasteProfile) : 0.5;
    const pop = bayesianPopularity(cand, maxEng, config.bayesian_prior_m ?? 15);
    const ageDays = Math.max(0, (now - new Date(cand.created_at || now).getTime()) / 86400000);
    const freshness = Math.exp(-decayRate * ageDays);
    const completion = Math.min(1, Math.max(0, Number(cand.avg_completion ?? 0.78)));
    const timeCtx = config.time_of_day_enabled ? computeTimeContextScore(cand, platform) : 0.5;
    const likedBoost = tasteProfile?.likedIds?.has(id) ? 0.06 : 0;
    const jitter = config.deterministic_mode
      ? deterministicUnit(`fy:${userId || 'guest'}:${dateBucket}:${slot}:${id}`) * (config.exploration_rate ?? 0.04)
      : Math.random() * (config.exploration_rate ?? 0.04);

    const total =
      rw.affinity * affinity +
      rw.popularity * pop +
      rw.freshness * freshness +
      rw.completion * completion +
      rw.context * timeCtx +
      likedBoost +
      jitter;

    return { cand, total };
  });

  scored.sort((a, b) => (b.total - a.total) || String(a.cand._id).localeCompare(String(b.cand._id)));
  const diversified = diversifyCandidates(scored, limit, {
    lambda: config.mmr_lambda ?? 0.78,
    maxCreator: config.max_creator_per_window ?? 2,
  });

  const result = diversified.map(({ cand, total }) =>
    serializeMedia(cand, platform, { match_score: Number(total.toFixed(3)) })
  );
  cache.set(cacheKey, result, config.cache_ttl_seconds ?? 120);
  return result;
}

/** Deterministic Dynamic Daily Mixes */
async function getDailyMixes({ platform = 'audio', userId = null }) {
  const slot = getCurrentTimeSlot();
  const dateBucket = getDateBucket();
  const cacheKey = `dailymixes:${platform}:${userId || 'guest'}:${dateBucket}:${slot}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const isAudio = platform === 'audio';
  const Model = isAudio ? Song : YoutubeSong;
  const all = await Model.find(isAudio ? { is_active: true } : { is_active: true, is_available: true }).limit(250).lean();
  const tasteProfile = userId ? await buildUserTasteProfile(userId, platform) : null;

  const rankPool = (pool, mixId) =>
    pool
      .map((item) => ({
        item,
        score:
          (tasteProfile ? computeUserAffinity(item, tasteProfile) : 0.5) * 0.6 +
          Math.log1p((item.play_count || 0) + (item.like_count || 0) * 3) * 0.08 +
          deterministicUnit(`${userId || 'guest'}:${dateBucket}:${mixId}:${item._id}`) * 0.05,
      }))
      .sort((a, b) => b.score - a.score)
      .map((x) => serializeMedia(x.item, platform));

  const defs = isAudio
    ? [
        {
          id: 'daily-mix-1', title: 'Daily Mix 1',
          subtitle: 'Bollywood, Hindi & party favorites tailored to you',
          gradient: 'from-rose-600/80 via-orange-600/50 to-black',
          filter: (x) => ['hindi', 'punjabi'].includes(String(x.language || '').toLowerCase()) || (x.tags || []).includes('bollywood'),
        },
        {
          id: 'daily-mix-2', title: 'Chill & Focus Mix',
          subtitle: 'Lo-Fi, acoustic & calm tracks for deep flow',
          gradient: 'from-indigo-600/80 via-purple-600/50 to-black',
          filter: (x) => ['chill', 'calm'].includes(String(x.mood || '').toLowerCase()) || Number(x.energy ?? 1) <= 0.55,
        },
        {
          id: 'daily-mix-3', title: 'Workout & Phonk Mix',
          subtitle: 'High-BPM bass drops & energetic anthems',
          gradient: 'from-emerald-600/80 via-teal-600/50 to-black',
          filter: (x) => ['workout', 'energetic', 'party'].includes(String(x.mood || '').toLowerCase()) || Number(x.bpm || 0) >= 125,
        },
        {
          id: 'daily-mix-4', title: `${slot.charAt(0).toUpperCase() + slot.slice(1)} Vibe Radio`,
          subtitle: `Context-aware tracks curated for your ${slot}`,
          gradient: 'from-cyan-600/80 via-blue-700/50 to-black',
          filter: (x) => computeTimeContextScore(x, 'audio') >= 0.7,
        },
      ]
    : [
        {
          id: 'video-mix-1', title: 'Music Video Mix',
          subtitle: 'Trending HD music videos & live studio sets',
          gradient: 'from-red-600/80 via-rose-700/50 to-black',
          filter: (x) => ['music_video', 'live_session'].includes(x.video_type),
        },
        {
          id: 'video-mix-2', title: 'Deep Dive Podcasts',
          subtitle: 'Tech, startups, neuroscience & creator talks',
          gradient: 'from-sky-600/80 via-blue-700/50 to-black',
          filter: (x) => x.video_type === 'podcast',
        },
        {
          id: 'video-mix-3', title: 'Storytelling Hour',
          subtitle: 'Mysteries, Indian epics & immersive audio-visual tales',
          gradient: 'from-amber-600/80 via-orange-700/50 to-black',
          filter: (x) => x.video_type === 'storytelling',
        },
        {
          id: 'video-mix-4', title: 'Learn & Laugh Mix',
          subtitle: 'Documentaries, explainers & stand-up highlights',
          gradient: 'from-purple-600/80 via-fuchsia-700/50 to-black',
          filter: (x) => ['documentary', 'educational', 'comedy'].includes(x.video_type),
        },
      ];

  const mixes = defs
    .map((d) => {
      const matched = all.filter(d.filter);
      const tracks = rankPool(matched.length ? matched : all, d.id).slice(0, 12);
      return {
        id: d.id, title: d.title, subtitle: d.subtitle, gradient: d.gradient,
        platform, cover: tracks[0]?.thumb_url || tracks[0]?.image || null,
        track_count: tracks.length, items: tracks,
      };
    })
    .filter((m) => m.items.length > 0);

  cache.set(cacheKey, mixes, 120);
  return mixes;
}

/**
 * Spotify 2026 Smart Reorder (DJ BPM & Energy Wave Flow):
 * Orders a list of audio tracks into a smooth harmonic/tempo arc (warm-up -> peak -> cool-down).
 */
function smartReorderAudioTracks(tracks = []) {
  if (!Array.isArray(tracks) || tracks.length <= 2) return tracks;
  const sorted = [...tracks].sort((a, b) => {
    const scoreA = (Number(a.bpm || 110) / 200) * 0.6 + Number(a.energy ?? 0.6) * 0.4;
    const scoreB = (Number(b.bpm || 110) / 200) * 0.6 + Number(b.energy ?? 0.6) * 0.4;
    return scoreA - scoreB;
  });
  // Build DJ arc: rise steadily to peak (~70% through), then smooth cool-down
  const rise = [];
  const cool = [];
  sorted.forEach((t, i) => {
    if (i % 3 === 2) cool.unshift(t);
    else rise.push(t);
  });
  return [...rise, ...cool];
}

async function getUserTasteSummary(userId) {
  if (!isValidObjectId(userId)) return null;
  const [audioProfile, videoProfile] = await Promise.all([
    buildUserTasteProfile(userId, 'audio'),
    buildUserTasteProfile(userId, 'video'),
  ]);
  const topKey = (map) => {
    let best = null, bestVal = -1;
    for (const [k, v] of (map || new Map()).entries()) {
      if (v > bestVal) { bestVal = v; best = k; }
    }
    return best;
  };
  return {
    audio: {
      total_plays: audioProfile?.totalPlays || 0,
      liked_count: audioProfile?.likedIds?.size || 0,
      top_mood: topKey(audioProfile?.weights?.mood) || 'chill',
      top_artist: topKey(audioProfile?.weights?.artist) || 'Various Artists',
      top_language: topKey(audioProfile?.weights?.language) || 'Hindi',
    },
    video: {
      total_plays: videoProfile?.totalPlays || 0,
      liked_count: videoProfile?.likedIds?.size || 0,
      top_format: topKey(videoProfile?.weights?.videoType) || 'music_video',
      top_creator: topKey(videoProfile?.weights?.artist) || 'Various Creators',
    },
    current_time_slot: getCurrentTimeSlot(),
  };
}

module.exports = {
  getAlgorithmConfig,
  deterministicUnit,
  getDateBucket,
  bayesianPopularity,
  buildUserTasteProfile,
  computeUserAffinity,
  computeTimeContextScore,
  getCurrentTimeSlot,
  recordTransition,
  getSmartUpNext,
  getForYouFeed,
  getDailyMixes,
  smartReorderAudioTracks,
  evaluateRankingMetrics,
  getUserTasteSummary,
  serializeMedia,
};
