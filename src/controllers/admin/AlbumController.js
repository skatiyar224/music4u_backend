const Album = require('../../models/Album');
const { sendJSON } = require('../../helpers/response');
const { publicPath } = require('../../helpers/upload');
const { asString, asBool, asId } = require('../../helpers/body');

function slugify(str) {
  return String(str || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

async function list(req, res) {
  try {
    const search = asString(req.query.search || req.query.qtext || '');
    const platform = asString(req.query.platform || '');
    const filter = {};
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { description: rx }];
    }
    if (platform === 'audio' || platform === 'video') {
      filter.$or = filter.$or
        ? filter.$or
        : [{ platform }, { platform: 'mixed' }, { platform: { $exists: false } }];
    }

    const albums = await Album.find(filter).sort({ _id: -1 }).lean();
    const data = albums.map((a) => ({
      ...a,
      id: String(a._id),
      cover_path: a.image_path,
      is_active: a.is_active ? 1 : 0,
      song_count: (a.song_ids || []).length + (a.yt_video_ids || []).length,
      audio_count: (a.song_ids || []).length,
      video_count: (a.yt_video_ids || []).length,
    }));
    return sendJSON(res, { success: true, data, albums: data });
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

    let image_path = null;
    if (req.file) image_path = publicPath('album_img', req.file.filename);

    const album = await Album.create({
      name,
      slug: asString(body.slug) || slugify(name),
      description: asString(body.description) || null,
      image_path,
      platform: ['audio', 'video', 'mixed'].includes(body.platform) ? body.platform : 'audio',
      release_date: body.release_date || null,
      is_active: asBool(body.is_active, true),
    });

    return sendJSON(res, { success: true, id: String(album._id), data: { ...album.toObject(), id: String(album._id), cover_path: album.image_path } });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Create failed' }, 500);
  }
}

async function update(req, res) {
  try {
    const id = asId(req.body?.id || req.query?.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    const album = await Album.findById(id);
    if (!album) return sendJSON(res, { success: false, message: 'Not found' }, 404);

    const body = req.body || {};
    if (body.name !== undefined) {
      album.name = asString(body.name) || album.name;
      album.slug = asString(body.slug) || slugify(album.name);
    }
    if (body.description !== undefined) album.description = body.description;
    if (body.platform !== undefined && ['audio', 'video', 'mixed'].includes(body.platform)) album.platform = body.platform;
    if (body.release_date !== undefined) album.release_date = body.release_date;
    if (body.is_active !== undefined) album.is_active = asBool(body.is_active, album.is_active);
    if (req.file) album.image_path = publicPath('album_img', req.file.filename);

    await album.save();
    return sendJSON(res, { success: true, data: { ...album.toObject(), id: String(album._id), cover_path: album.image_path } });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Update failed' }, 500);
  }
}

async function remove(req, res) {
  try {
    const id = asId(req.body?.id || req.query?.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    await Album.findByIdAndDelete(id);
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Delete failed' }, 500);
  }
}

async function getSongs(req, res) {
  try {
    const id = asId(req.query.album_id || req.query.id);
    const album = await Album.findById(id).populate('song_ids').lean();
    if (!album) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    const songs = (album.song_ids || []).filter(Boolean).map((s, i) => ({
      ...s,
      id: String(s._id),
      position: i,
      is_active: s.is_active ? 1 : 0,
      source: 'audio',
    }));
    return sendJSON(res, { success: true, songs, data: songs, song_ids: songs.map((s) => s.id) });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function setSongs(req, res) {
  try {
    const id = asId(req.body?.album_id || req.body?.id);
    const ids = req.body?.song_ids || [];
    const album = await Album.findById(id);
    if (!album) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    album.song_ids = Array.isArray(ids) ? ids : [];
    await album.save();
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function getYtVideos(req, res) {
  try {
    const id = asId(req.query.album_id || req.query.id);
    const album = await Album.findById(id).populate('yt_video_ids').lean();
    if (!album) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    const videos = (album.yt_video_ids || []).filter(Boolean).map((v) => ({ ...v, id: String(v._id) }));
    return sendJSON(res, {
      success: true,
      data: videos,
      videos,
      yt_song_ids: videos.map((v) => v.id),
    });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function setYtVideos(req, res) {
  try {
    const id = asId(req.body?.album_id || req.body?.id);
    const ids = req.body?.yt_song_ids || req.body?.yt_ids || req.body?.video_ids || [];
    const album = await Album.findById(id);
    if (!album) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    album.yt_video_ids = Array.isArray(ids) ? ids : [];
    await album.save();
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function addYtVideo(req, res) {
  try {
    const id = asId(req.body?.album_id || req.body?.id);
    const ytId = asId(req.body?.yt_id || req.body?.video_id || req.body?.yt_song_id);
    const album = await Album.findById(id);
    if (!album) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    if (!album.yt_video_ids.map(String).includes(String(ytId))) {
      album.yt_video_ids.push(ytId);
      await album.save();
    }
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function removeYtVideo(req, res) {
  try {
    const id = asId(req.body?.album_id || req.body?.id);
    const ytId = asId(req.body?.yt_id || req.body?.video_id || req.body?.yt_song_id);
    const album = await Album.findById(id);
    if (!album) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    album.yt_video_ids = album.yt_video_ids.filter((v) => String(v) !== String(ytId));
    await album.save();
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

module.exports = {
  list, create, update, remove,
  getSongs, setSongs,
  getYtVideos, setYtVideos, addYtVideo, removeYtVideo,
};
