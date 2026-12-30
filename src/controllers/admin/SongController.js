const Song = require('../../models/Song');
const { sendJSON } = require('../../helpers/response');
const { publicPath } = require('../../helpers/upload');
const { asString, asBool, asId } = require('../../helpers/body');

function parseTags(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((s) => String(s).trim().toLowerCase()).filter(Boolean);
  return String(raw).split(/[,;|]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
}

function serialize(s) {
  const o = s.toObject ? s.toObject() : { ...s };
  return {
    ...o,
    id: String(o._id || o.id),
    is_active: o.is_active ? 1 : 0,
    source: 'audio',
    platform: 'audio',
  };
}

async function list(req, res) {
  try {
    const search = asString(req.query.search || req.query.qtext || '');
    let filter = {};
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter = { $or: [{ name: rx }, { artist: rx }, { keywords: rx }, { mood: rx }, { tags: rx }] };
    }
    const songs = await Song.find(filter).sort({ _id: -1 }).lean();
    const data = songs.map(serialize);
    return sendJSON(res, { success: true, data, songs: data });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed to list songs' }, 500);
  }
}

async function getOne(req, res) {
  try {
    const id = asId(req.query.id || req.body?.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    const song = await Song.findById(id).lean();
    if (!song) return sendJSON(res, { success: false, message: 'Song not found' }, 404);
    const data = serialize(song);
    return sendJSON(res, { success: true, song: data, data });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function create(req, res) {
  try {
    const body = req.body || {};
    const name = asString(body.name);
    if (!name) return sendJSON(res, { success: false, message: 'Name required' }, 422);

    let image_path = null;
    let file_path = null;

    if (req.files) {
      if (req.files.image?.[0]) image_path = publicPath('songs_img', req.files.image[0].filename);
      if (req.files.file?.[0]) file_path = publicPath('music_files', req.files.file[0].filename);
    }

    if (!file_path) return sendJSON(res, { success: false, message: 'Audio file required' }, 422);

    const song = await Song.create({
      name,
      description: asString(body.description) || null,
      artist: asString(body.artist) || null,
      duration_seconds: body.duration_seconds ? Number(body.duration_seconds) : null,
      image_path,
      file_path,
      is_active: asBool(body.is_active, true),
      category_id: asId(body.category_id) || null,
      sub_category_id: asId(body.sub_category_id) || null,
      album_id: asId(body.album_id) || null,
      genre_id: asId(body.genre_id) || null,
      year: body.year ? Number(body.year) : null,
      language: asString(body.language) || null,
      type: asString(body.type) || 'audio',
      origin: asString(body.origin) || null,
      mood: asString(body.mood) || null,
      bpm: body.bpm ? Number(body.bpm) : null,
      tags: parseTags(body.tags || body.keywords),
      keywords: asString(body.keywords) || null,
      country: asString(body.country) || null,
    });

    const data = serialize(song);
    return sendJSON(res, { success: true, id: String(song._id), data, song: data });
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

    const song = await Song.findById(id);
    if (!song) return sendJSON(res, { success: false, message: 'Not found' }, 404);

    if (body.name !== undefined) song.name = asString(body.name) || song.name;
    if (body.description !== undefined) song.description = asString(body.description) || null;
    if (body.artist !== undefined) song.artist = asString(body.artist) || null;
    if (body.duration_seconds !== undefined) song.duration_seconds = body.duration_seconds ? Number(body.duration_seconds) : null;
    if (body.is_active !== undefined) song.is_active = asBool(body.is_active, song.is_active);
    if (body.category_id !== undefined) song.category_id = asId(body.category_id);
    if (body.sub_category_id !== undefined) song.sub_category_id = asId(body.sub_category_id);
    if (body.album_id !== undefined) song.album_id = asId(body.album_id);
    if (body.genre_id !== undefined) song.genre_id = asId(body.genre_id);
    if (body.year !== undefined) song.year = body.year ? Number(body.year) : null;
    if (body.language !== undefined) song.language = asString(body.language) || null;
    if (body.type !== undefined) song.type = asString(body.type) || null;
    if (body.origin !== undefined) song.origin = asString(body.origin) || null;
    if (body.mood !== undefined) song.mood = asString(body.mood) || null;
    if (body.bpm !== undefined) song.bpm = body.bpm ? Number(body.bpm) : null;
    if (body.tags !== undefined) song.tags = parseTags(body.tags);
    if (body.keywords !== undefined) song.keywords = asString(body.keywords) || null;
    if (body.country !== undefined) song.country = asString(body.country) || null;

    if (req.files) {
      if (req.files.image?.[0]) song.image_path = publicPath('songs_img', req.files.image[0].filename);
      if (req.files.file?.[0]) song.file_path = publicPath('music_files', req.files.file[0].filename);
    }

    await song.save();
    const data = serialize(song);
    return sendJSON(res, { success: true, data, song: data });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Update failed' }, 500);
  }
}

async function remove(req, res) {
  try {
    const id = asId(req.body?.id || req.query?.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    await Song.findByIdAndDelete(id);
    return sendJSON(res, { success: true });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Delete failed' }, 500);
  }
}

module.exports = { list, getOne, create, update, remove };
