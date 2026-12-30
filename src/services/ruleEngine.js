const mongoose = require('mongoose');
const YoutubeSong = require('../models/YoutubeSong');
const Song = require('../models/Song');
const {
  getAlgorithmConfig,
  deterministicUnit,
  getDateBucket,
  bayesianPopularity,
  buildUserTasteProfile,
  computeUserAffinity,
  computeTimeContextScore,
  serializeMedia,
} = require('./recommendationEngine');
const cache = require('./cacheService');

const OBJECT_ID_FIELDS = new Set(['category_id', 'sub_category_id', 'album_id', 'genre_id']);
const NUMERIC_FIELDS = new Set(['year', 'duration_seconds', 'play_count', 'like_count', 'bpm', 'energy', 'valence', 'acousticness']);
const ARRAY_FIELDS = new Set(['tags']);
const TEXT_FIELDS = new Set([
  'language', 'type', 'origin', 'keywords', 'artist', 'name',
  'country', 'video_type', 'mood', 'channel_name',
]);

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function toObjectIdOrString(value) {
  if (mongoose.Types.ObjectId.isValid(value) && String(value).length === 24) {
    return new mongoose.Types.ObjectId(value);
  }
  return value;
}

function ruleToClause(field, operator, rawValue) {
  const op = String(operator || '=').trim().toUpperCase();
  const value = String(rawValue ?? '').trim();
  if (!field || value === '') return null;

  if (op === 'BETWEEN' && NUMERIC_FIELDS.has(field)) {
    const [lo, hi] = value.split(',').map((n) => Number(n.trim()));
    if (!Number.isNaN(lo) && !Number.isNaN(hi)) return { [field]: { $gte: lo, $lte: hi } };
    return null;
  }

  if (op === 'IN' || op === 'NOT_IN') {
    const parts = value.split(',').map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return null;
    const mongoOp = op === 'IN' ? '$in' : '$nin';
    if (OBJECT_ID_FIELDS.has(field)) return { [field]: { [mongoOp]: parts.map(toObjectIdOrString) } };
    if (NUMERIC_FIELDS.has(field)) return { [field]: { [mongoOp]: parts.map(Number).filter((n) => !Number.isNaN(n)) } };
    if (ARRAY_FIELDS.has(field)) return { [field]: { [mongoOp]: parts.map((p) => p.toLowerCase()) } };
    return { [field]: { [mongoOp]: parts.map((p) => new RegExp(`^${escapeRegex(p)}$`, 'i')) } };
  }

  if (OBJECT_ID_FIELDS.has(field)) {
    const v = toObjectIdOrString(value);
    return (op === '!=' || op === '<>') ? { [field]: { $ne: v } } : { [field]: v };
  }

  if (NUMERIC_FIELDS.has(field)) {
    const num = Number(value);
    if (Number.isNaN(num)) return null;
    const map = { '=': num, '!=': { $ne: num }, '<>': { $ne: num }, '>': { $gt: num }, '<': { $lt: num }, '>=': { $gte: num }, '<=': { $lte: num } };
    return map[op] !== undefined ? { [field]: map[op] } : null;
  }

  if (ARRAY_FIELDS.has(field)) {
    const tokens = value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (op === '!=' || op === 'NOT_LIKE') return { [field]: { $nin: tokens } };
    return { [field]: { $in: tokens } };
  }

  if (op === 'LIKE' || op === 'NOT_LIKE') {
    const tokens = value.split(',').map((s) => s.trim()).filter(Boolean);
    if (op === 'NOT_LIKE') return { [field]: { $not: new RegExp(tokens.map(escapeRegex).join('|'), 'i') } };
    if (tokens.length > 1) return { $or: tokens.map((tok) => ({ [field]: { $regex: escapeRegex(tok), $options: 'i' } })) };
    return { [field]: { $regex: escapeRegex(value), $options: 'i' } };
  }

  if (op === '!=' || op === '<>') return { [field]: { $ne: value } };
  if (TEXT_FIELDS.has(field)) return { [field]: { $regex: `^${escapeRegex(value)}$`, $options: 'i' } };
  return { [field]: value };
}

function buildFilterFromRules(rules = [], matchMode = 'all', { forYoutube = false } = {}) {
  const base = { is_active: true };
  if (forYoutube) base.is_available = true;
  const clauses = [];
  const subCategoryIds = [];

  for (const r of rules || []) {
    if (!r || !r.field || !r.operator) continue;
    const field = String(r.field).trim();
    const operator = String(r.operator).trim().toUpperCase();
    const value = String(r.value ?? '').trim();
    if (!value) continue;

    if (!forYoutube && field === 'video_type') continue;
    if (forYoutube && ['bpm', 'energy', 'valence', 'acousticness'].includes(field)) continue;

    if (field === 'sub_category_id' && matchMode === 'all' && (operator === '=' || operator === 'IN')) {
      value.split(',').map((s) => s.trim()).filter(Boolean).forEach((v) => subCategoryIds.push(toObjectIdOrString(v)));
      continue;
    }

    const clause = ruleToClause(field, operator, value);
    if (clause) clauses.push(clause);
  }

  if (subCategoryIds.length) clauses.push({ sub_category_id: { $in: subCategoryIds } });
  if (!clauses.length) return base;
  return matchMode === 'any' ? { ...base, $or: clauses } : { ...base, $and: clauses };
}

function diversifyByMMR(scoredItems, limit, lambda = 0.78) {
  const selected = [];
  const remaining = [...scoredItems];

  while (selected.length < limit && remaining.length > 0) {
    let bestIdx = 0;
    let bestMmr = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      let maxSim = 0;
      for (const picked of selected) {
        let sim = 0;
        if (cand.item.artist && cand.item.artist === picked.item.artist) sim += 0.65;
        if (cand.item.sub_category_id && String(cand.item.sub_category_id) === String(picked.item.sub_category_id)) sim += 0.25;
        if (cand.item.video_type && cand.item.video_type === picked.item.video_type) sim += 0.1;
        if (sim > maxSim) maxSim = sim;
      }
      const mmr = lambda * cand.score - (1 - lambda) * maxSim;
      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }

    selected.push(remaining.splice(bestIdx, 1)[0]);
  }

  return selected.map((s) => ({ ...s.item, _algo_score: Number(s.score.toFixed(3)) }));
}

async function rankItems(items, sortMode, tasteProfile, limit, platform, seedContext = '') {
  if (!items.length) return [];

  if (sortMode === 'newest') return [...items].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)).slice(0, limit);
  if (sortMode === 'oldest') return [...items].sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0)).slice(0, limit);
  if (sortMode === 'name') return [...items].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))).slice(0, limit);
  if (sortMode === 'duration') return [...items].sort((a, b) => (Number(a.duration_seconds) || 0) - (Number(b.duration_seconds) || 0)).slice(0, limit);
  if (sortMode === 'random') {
    const bucket = getDateBucket();
    return [...items]
      .sort((a, b) => deterministicUnit(`${seedContext}:${bucket}:${a.id}`) - deterministicUnit(`${seedContext}:${bucket}:${b.id}`))
      .slice(0, limit);
  }

  const config = await getAlgorithmConfig();
  const rw = config.rule_weights;
  const decayRate = Number(config.freshness_decay_rate ?? 0.015);
  const now = Date.now();
  const maxEng = Math.max(1, ...items.map((x) => (x.play_count || 0) + (x.like_count || 0) * 3));
  const dateBucket = getDateBucket();

  const scored = items.map((item) => {
    const popularity = bayesianPopularity(item, maxEng, config.bayesian_prior_m ?? 15);
    const ageDays = Math.max(0, (now - new Date(item.created_at || now).getTime()) / 86400000);
    const freshness = Math.exp(-decayRate * ageDays);
    const engagement = Math.min(1, Math.max(0, Number(item.avg_completion ?? 0.78)));
    const affinity = tasteProfile ? computeUserAffinity(item, tasteProfile) : 0.5;
    const timeCtx = config.time_of_day_enabled ? computeTimeContextScore(item, platform) : 0.5;
    const jitter = config.deterministic_mode
      ? deterministicUnit(`${seedContext}:${dateBucket}:${item.id}`) * (config.exploration_rate ?? 0.04)
      : Math.random() * (config.exploration_rate ?? 0.04);

    const score = sortMode === 'trending'
      ? 0.50 * popularity + 0.24 * freshness + 0.22 * engagement + 0.04 * jitter
      : rw.popularity * popularity +
        rw.freshness * freshness +
        rw.completion * engagement +
        rw.affinity * affinity +
        rw.context * timeCtx +
        jitter;

    return { item, score };
  });

  scored.sort((a, b) => (b.score - a.score) || String(a.item.id).localeCompare(String(b.item.id)));
  return diversifyByMMR(scored, limit, config.mmr_lambda ?? 0.78);
}

async function getItemsBySection(section, { userId = null, platformOverride = null, skipCache = false } = {}) {
  const limit = Math.min(Math.max(Number(section.item_limit) || 12, 1), 48);
  const rules = section.rules || [];
  const platform = platformOverride || section.platform || (section.content_source === 'audio' ? 'audio' : 'video');
  const matchMode = section.match_mode || 'all';
  const sortMode = section.sort_mode || 'smart';

  const cacheKey = section._id ? `sec:${section._id}:${platform}:${userId || 'guest'}` : null;
  if (!skipCache && cacheKey) {
    const cached = cache.get(cacheKey);
    if (cached) return cached;
  }

  const fetchLimit = Math.min(limit * 4, 150);
  const tasteProfile = userId ? await buildUserTasteProfile(userId, platform) : null;

  let items = [];
  if (platform === 'audio') {
    const aFilter = buildFilterFromRules(rules, matchMode, { forYoutube: false });
    const rows = await Song.find(aFilter).limit(fetchLimit).lean();
    items = rows.map((r) => serializeMedia(r, 'audio'));
  } else {
    const yFilter = buildFilterFromRules(rules, matchMode, { forYoutube: true });
    const rows = await YoutubeSong.find(yFilter).limit(fetchLimit).lean();
    items = rows.map((r) => serializeMedia(r, 'video'));
  }

  const ranked = await rankItems(items, sortMode, tasteProfile, limit, platform, `${section.slug || section._id || 'preview'}:${userId || 'guest'}`);
  if (!skipCache && cacheKey) {
    const config = await getAlgorithmConfig();
    cache.set(cacheKey, ranked, config.cache_ttl_seconds ?? 120);
  }
  return ranked;
}

async function previewRules({ rules, platform, content_source, match_mode, sort_mode, item_limit }) {
  const resolvedPlatform = platform || (content_source === 'audio' ? 'audio' : 'video');
  return getItemsBySection(
    {
      rules: rules || [],
      platform: resolvedPlatform,
      content_source: resolvedPlatform === 'audio' ? 'audio' : 'youtube',
      match_mode: match_mode || 'all',
      sort_mode: sort_mode || 'smart',
      item_limit: item_limit || 12,
    },
    { skipCache: true }
  );
}

module.exports = { buildFilterFromRules, getItemsBySection, previewRules, ruleToClause };
