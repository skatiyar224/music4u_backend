const { sendJSON } = require('../../helpers/response');
const { authUserFromToken } = require('../../helpers/auth');
const Song = require('../../models/Song');
const {
  getForYouFeed,
  getSmartUpNext,
  getDailyMixes,
  getUserTasteSummary,
  recordTransition,
  smartReorderAudioTracks,
  serializeMedia,
} = require('../../services/recommendationEngine');

async function resolveUserId(req) {
  const user = await authUserFromToken(req);
  if (user) return String(user._id);
  return req.query?.user_id || req.body?.user_id || null;
}

function parseIdList(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.map(String).filter(Boolean);
  return String(val).split(',').map((s) => s.trim()).filter(Boolean);
}

async function audioForYou(req, res) {
  try {
    const userId = await resolveUserId(req);
    const mood = req.query.mood || null;
    const limit = Math.min(Math.max(Number(req.query.limit) || 16, 1), 40);
    const items = await getForYouFeed({ platform: 'audio', userId, mood, limit });
    return sendJSON(res, { success: true, data: items, songs: items, count: items.length });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to load audio recommendations' }, 500);
  }
}

async function audioNext(req, res) {
  try {
    const userId = await resolveUserId(req);
    const seedIds = parseIdList(req.query.seed_ids || req.body?.seed_ids || req.query.song_id || req.body?.song_id);
    const excludeIds = parseIdList(req.query.exclude_ids || req.body?.exclude_ids);
    const mood = req.query.mood || req.body?.mood || null;
    const limit = Math.min(Math.max(Number(req.query.limit || req.body?.limit) || 12, 1), 30);
    const items = await getSmartUpNext({ platform: 'audio', seedIds, excludeIds, userId, mood, limit });
    return sendJSON(res, { success: true, data: items, songs: items, next: items, count: items.length });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to compute next audio tracks' }, 500);
  }
}

async function audioDailyMixes(req, res) {
  try {
    const userId = await resolveUserId(req);
    const mixes = await getDailyMixes({ platform: 'audio', userId });
    return sendJSON(res, { success: true, mixes, data: mixes });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to build audio daily mixes' }, 500);
  }
}

async function videoForYou(req, res) {
  try {
    const userId = await resolveUserId(req);
    const videoType = req.query.video_type || null;
    const mood = req.query.mood || null;
    const limit = Math.min(Math.max(Number(req.query.limit) || 16, 1), 40);
    const items = await getForYouFeed({ platform: 'video', userId, videoType, mood, limit });
    return sendJSON(res, { success: true, data: items, videos: items, songs: items, count: items.length });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to load video recommendations' }, 500);
  }
}

async function videoNext(req, res) {
  try {
    const userId = await resolveUserId(req);
    const seedIds = parseIdList(req.query.seed_ids || req.body?.seed_ids || req.query.yt_id || req.body?.yt_id);
    const excludeIds = parseIdList(req.query.exclude_ids || req.body?.exclude_ids);
    const videoType = req.query.video_type || req.body?.video_type || null;
    const limit = Math.min(Math.max(Number(req.query.limit || req.body?.limit) || 12, 1), 30);
    const items = await getSmartUpNext({ platform: 'video', seedIds, excludeIds, userId, videoType, limit });
    return sendJSON(res, { success: true, data: items, videos: items, next: items, count: items.length });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to compute next videos' }, 500);
  }
}

async function videoDailyMixes(req, res) {
  try {
    const userId = await resolveUserId(req);
    const mixes = await getDailyMixes({ platform: 'video', userId });
    return sendJSON(res, { success: true, mixes, data: mixes });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to build video daily mixes' }, 500);
  }
}

async function trackTransition(req, res) {
  const b = req.body || {};
  await recordTransition(b.platform === 'video' ? 'video' : 'audio', b.from_id, b.to_id, b.completion_rate);
  return sendJSON(res, { success: true });
}

async function smartReorder(req, res) {
  try {
    const ids = parseIdList(req.body?.song_ids);
    if (!ids.length) return sendJSON(res, { success: false, message: 'song_ids required' }, 422);
    const rows = await Song.find({ _id: { $in: ids } }).lean();
    const reordered = smartReorderAudioTracks(rows).map((r) => serializeMedia(r, 'audio'));
    return sendJSON(res, { success: true, songs: reordered, data: reordered });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Smart reorder failed' }, 500);
  }
}

async function tasteSummary(req, res) {
  try {
    const userId = await resolveUserId(req);
    if (!userId) return sendJSON(res, { success: true, summary: null, data: null });
    const summary = await getUserTasteSummary(userId);
    return sendJSON(res, { success: true, summary, data: summary });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to load taste summary' }, 500);
  }
}

module.exports = {
  audioForYou, audioNext, audioDailyMixes,
  videoForYou, videoNext, videoDailyMixes,
  trackTransition, smartReorder, tasteSummary,
};
