const Genre = require('../../models/Genre');
const { sendJSON } = require('../../helpers/response');
const { asString, asBool, asId } = require('../../helpers/body');

function slugify(str) {
  return String(str || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

async function list(req, res) {
  try {
    const items = await Genre.find().sort({ name: 1 }).lean();
    const data = items.map((g) => ({
      ...g,
      id: String(g._id),
      slug: g.slug || slugify(g.name),
      is_active: g.is_active ? 1 : 0,
      song_count: (g.song_ids || []).length,
      yt_count: (g.yt_video_ids || []).length,
    }));
    return sendJSON(res, { success: true, data, genres: data });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function create(req, res) {
  try {
    const body = req.body || {};
    const name = asString(body.name);
    if (!name) return sendJSON(res, { success: false, message: 'name required' }, 422);

    const g = await Genre.create({
      name,
      slug: asString(body.slug) || slugify(name),
      description: asString(body.description) || null,
      color1: asString(body.color1) || '#1DB954',
      color2: asString(body.color2) || '#009245',
      is_active: asBool(body.is_active, true),
    });
    return sendJSON(res, {
      success: true,
      id: String(g._id),
      data: { ...g.toObject(), id: String(g._id), is_active: g.is_active ? 1 : 0 },
    });
  } catch (err) {
    console.error(err);
    return sendJSON(res, {
      success: false,
      message: err.code === 11000 ? 'Name already exists' : 'Create failed',
    }, 500);
  }
}

async function update(req, res) {
  try {
    const body = req.body || {};
    const id = asId(body.id || req.query.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);

    const g = await Genre.findById(id);
    if (!g) return sendJSON(res, { success: false, message: 'Not found' }, 404);

    if (body.name !== undefined) g.name = asString(body.name) || g.name;
    if (body.slug !== undefined) g.slug = asString(body.slug) || slugify(g.name);
    if (body.description !== undefined) g.description = asString(body.description) || null;
    if (body.color1 !== undefined) g.color1 = asString(body.color1) || g.color1;
    if (body.color2 !== undefined) g.color2 = asString(body.color2) || g.color2;
    if (body.is_active !== undefined) g.is_active = asBool(body.is_active, g.is_active);
    await g.save();

    return sendJSON(res, {
      success: true,
      data: { ...g.toObject(), id: String(g._id), is_active: g.is_active ? 1 : 0 },
    });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Update failed' }, 500);
  }
}

async function remove(req, res) {
  try {
    const id = asId(req.body?.id || req.query?.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    await Genre.findByIdAndDelete(id);
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Delete failed' }, 500);
  }
}

async function getSongs(req, res) {
  try {
    const id = asId(req.query.genre_id || req.query.id);
    const g = await Genre.findById(id).populate('song_ids').lean();
    if (!g) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    const songs = (g.song_ids || []).filter(Boolean).map((s) => ({
      ...s,
      id: String(s._id),
      is_active: s.is_active ? 1 : 0,
      source: 'audio',
    }));
    return sendJSON(res, { success: true, songs, data: songs, song_ids: songs.map((s) => s.id) });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function assignSongs(req, res) {
  try {
    const body = req.body || {};
    const id = asId(body.genre_id || body.id);
    const ids = body.song_ids || [];
    const g = await Genre.findById(id);
    if (!g) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    g.song_ids = Array.isArray(ids) ? ids : [];
    await g.save();
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function getYtVideos(req, res) {
  try {
    const id = asId(req.query.genre_id || req.query.id);
    const g = await Genre.findById(id).populate('yt_video_ids').lean();
    if (!g) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    const videos = (g.yt_video_ids || []).filter(Boolean).map((v) => ({ ...v, id: String(v._id) }));
    return sendJSON(res, {
      success: true,
      data: videos,
      yt_song_ids: videos.map((v) => v.id),
    });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function assignYtVideos(req, res) {
  try {
    const body = req.body || {};
    const id = asId(body.genre_id || body.id);
    let ids = body.yt_ids || body.video_ids || body.yt_song_ids || [];
    if (typeof ids === 'string') {
      try { ids = JSON.parse(ids); } catch { ids = ids.split(',').map((s) => s.trim()).filter(Boolean); }
    }
    const g = await Genre.findById(id);
    if (!g) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    g.yt_video_ids = Array.isArray(ids) ? ids : [];
    await g.save();
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

module.exports = { list, create, update, remove, getSongs, assignSongs, getYtVideos, assignYtVideos };
