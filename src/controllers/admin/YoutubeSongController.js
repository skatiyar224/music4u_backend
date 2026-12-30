const YoutubeSong = require('../../models/YoutubeSong');
const { VIDEO_TYPES } = require('../../models/YoutubeSong');
const { sendJSON } = require('../../helpers/response');
const { asString, asBool, asId } = require('../../helpers/body');
const { extractYoutubeId, getYoutubeThumb } = require('../../helpers/youtube');

function parseTags(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((s) => String(s).trim().toLowerCase()).filter(Boolean);
  return String(raw).split(/[,;|]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
}

function serialize(s) {
  const o = s.toObject ? s.toObject() : { ...s };
  const catObj = o.category_id && typeof o.category_id === 'object' ? o.category_id : null;
  const subObj = o.sub_category_id && typeof o.sub_category_id === 'object' ? o.sub_category_id : null;
  return {
    ...o,
    id: String(o._id),
    category_id: catObj ? String(catObj._id) : (o.category_id ? String(o.category_id) : null),
    sub_category_id: subObj ? String(subObj._id) : (o.sub_category_id ? String(o.sub_category_id) : null),
    category_name: catObj?.name || o.category_name || null,
    sub_category_name: subObj?.name || o.sub_category_name || null,
    thumb_url: o.thumb_url || getYoutubeThumb(o.youtube_video_id),
    video_type: o.video_type || 'music_video',
    is_active: o.is_active ? 1 : 0,
    is_available: o.is_available === false ? 0 : 1,
    source: 'youtube',
    platform: 'video',
  };
}

async function list(req, res) {
  try {
    const q = asString(req.query.search || req.query.qtext || '');
    const videoType = asString(req.query.video_type || '');
    const filter = {};

    if (videoType && videoType !== 'all' && VIDEO_TYPES.includes(videoType)) {
      filter.video_type = videoType;
    }
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { name: rx },
        { artist: rx },
        { channel_name: rx },
        { youtube_video_id: rx },
        { keywords: rx },
        { tags: rx },
        { video_type: rx },
      ];
    }

    const items = await YoutubeSong.find(filter)
      .populate('category_id', 'name')
      .populate('sub_category_id', 'name')
      .sort({ _id: -1 })
      .lean();

    const data = items.map(serialize);
    return sendJSON(res, { success: true, data, songs: data, videos: data, yt_songs: data });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed to list YouTube videos' }, 500);
  }
}

async function create(req, res) {
  try {
    const body = req.body || {};
    const name = asString(body.name);
    const videoId = extractYoutubeId(body.youtube_video_id || body.youtube_url || body.url || body.youtube);

    if (!name || !videoId) {
      return sendJSON(res, { success: false, message: 'name and a valid YouTube URL or video ID are required' }, 422);
    }

    const exists = await YoutubeSong.findOne({ youtube_video_id: videoId });
    if (exists) {
      return sendJSON(res, { success: false, message: 'This YouTube video already exists' }, 409);
    }

    const videoType = VIDEO_TYPES.includes(body.video_type) ? body.video_type : 'music_video';
    const doc = await YoutubeSong.create({
      name,
      description: asString(body.description) || null,
      artist: asString(body.artist) || null,
      channel_name: asString(body.channel_name) || asString(body.artist) || null,
      youtube_video_id: videoId,
      thumb_url: asString(body.thumb_url) || getYoutubeThumb(videoId),
      video_type: videoType,
      duration_seconds: body.duration_seconds ? Number(body.duration_seconds) : null,
      is_active: asBool(body.is_active, true),
      is_available: true,
      category_id: asId(body.category_id) || null,
      sub_category_id: asId(body.sub_category_id) || null,
      year: body.year ? Number(body.year) : null,
      type: asString(body.type) || videoType,
      origin: asString(body.origin) || null,
      mood: asString(body.mood) || null,
      tags: parseTags(body.tags || body.keywords),
      keywords: asString(body.keywords) || null,
      language: asString(body.language) || null,
      country: asString(body.country) || null,
    });

    return sendJSON(res, { success: true, id: String(doc._id), data: serialize(doc) });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Create failed' }, 500);
  }
}

async function update(req, res) {
  try {
    const body = req.body || {};
    const id = asId(body.id || req.query.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);

    const doc = await YoutubeSong.findById(id);
    if (!doc) return sendJSON(res, { success: false, message: 'Not found' }, 404);

    if (body.name !== undefined) doc.name = asString(body.name) || doc.name;
    if (body.description !== undefined) doc.description = asString(body.description) || null;
    if (body.artist !== undefined) doc.artist = asString(body.artist) || null;
    if (body.channel_name !== undefined) doc.channel_name = asString(body.channel_name) || null;
    if (body.youtube_url || body.youtube_video_id) {
      const extracted = extractYoutubeId(body.youtube_url || body.youtube_video_id);
      if (extracted) {
        doc.youtube_video_id = extracted;
        doc.thumb_url = asString(body.thumb_url) || getYoutubeThumb(extracted);
      }
    }
    if (body.video_type !== undefined && VIDEO_TYPES.includes(body.video_type)) {
      doc.video_type = body.video_type;
    }
    if (body.duration_seconds !== undefined) doc.duration_seconds = body.duration_seconds ? Number(body.duration_seconds) : null;
    if (body.is_active !== undefined) doc.is_active = asBool(body.is_active, doc.is_active);
    if (body.category_id !== undefined) doc.category_id = asId(body.category_id);
    if (body.sub_category_id !== undefined) doc.sub_category_id = asId(body.sub_category_id);
    if (body.year !== undefined) doc.year = body.year ? Number(body.year) : null;
    if (body.type !== undefined) doc.type = asString(body.type) || null;
    if (body.origin !== undefined) doc.origin = asString(body.origin) || null;
    if (body.mood !== undefined) doc.mood = asString(body.mood) || null;
    if (body.tags !== undefined) doc.tags = parseTags(body.tags);
    if (body.keywords !== undefined) {
      doc.keywords = asString(body.keywords) || null;
      if (body.tags === undefined) doc.tags = parseTags(body.keywords);
    }
    if (body.language !== undefined) doc.language = asString(body.language) || null;
    if (body.country !== undefined) doc.country = asString(body.country) || null;

    await doc.save();
    return sendJSON(res, { success: true, data: serialize(doc) });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Update failed' }, 500);
  }
}

async function remove(req, res) {
  try {
    const id = asId(req.body?.id || req.query?.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    await YoutubeSong.findByIdAndDelete(id);
    return sendJSON(res, { success: true });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Delete failed' }, 500);
  }
}

async function checkExists(req, res) {
  try {
    const raw = req.query.youtube || req.query.youtube_video_id || req.body?.youtube_url || req.body?.youtube_video_id;
    const videoId = extractYoutubeId(raw);
    if (!videoId) {
      return sendJSON(res, { success: true, exists: false, valid: false, message: 'Invalid YouTube URL or ID' });
    }
    const exists = await YoutubeSong.findOne({ youtube_video_id: videoId });
    return sendJSON(res, {
      success: true,
      valid: true,
      video_id: videoId,
      exists: !!exists,
      id: exists ? String(exists._id) : null,
      message: exists ? 'Video already exists in catalog' : 'Valid YouTube link (available to add)',
    });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function markUnavailable(req, res) {
  try {
    const id = asId(req.body?.id || req.query?.id);
    const reason = asString(req.body?.reason) || 'unavailable';
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    await YoutubeSong.findByIdAndUpdate(id, { is_available: false, unavailable_reason: reason });
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

module.exports = { list, create, update, remove, checkExists, markUnavailable };
