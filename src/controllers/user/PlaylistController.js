const mongoose = require('mongoose');
const Playlist = require('../../models/Playlist');
const Song = require('../../models/Song');
const YoutubeSong = require('../../models/YoutubeSong');
const { sendJSON } = require('../../helpers/response');

function serializePlaylist(p) {
  const o = p.toObject ? p.toObject() : { ...p };
  const audioCount = (o.songs || []).length;
  const videoCount = (o.yt_videos || []).length;
  const platform = o.platform || (videoCount > 0 && audioCount === 0 ? 'video' : 'audio');
  return {
    ...o,
    id: String(o._id),
    user_id: String(o.user_id),
    platform,
    is_public: o.is_public ? 1 : 0,
    song_count: audioCount + videoCount,
    audio_count: audioCount,
    video_count: videoCount,
  };
}

async function listByUser(req, res) {
  try {
    const userId = req.query.user_id;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return sendJSON(res, { success: false, message: 'Valid user_id required' }, 422);
    }

    const filter = { user_id: userId };
    if (req.query.platform === 'audio' || req.query.platform === 'video') {
      filter.$or = [{ platform: req.query.platform }, { platform: 'mixed' }];
    }

    const playlists = await Playlist.find(filter).sort({ _id: -1 }).lean();
    const data = playlists.map(serializePlaylist);
    return sendJSON(res, { success: true, playlists: data, data });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function explore(req, res) {
  try {
    const limit = Math.min(Number(req.query.limit) || 24, 100);
    const filter = { is_public: true };
    if (req.query.platform === 'audio' || req.query.platform === 'video') {
      filter.$or = [{ platform: req.query.platform }, { platform: 'mixed' }];
    }

    const playlists = await Playlist.find(filter).sort({ _id: -1 }).limit(limit).lean();
    const data = playlists.map(serializePlaylist);
    return sendJSON(res, { success: true, playlists: data, data });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function create(req, res) {
  try {
    const body = req.body || {};
    const userId = body.user_id;
    const name = (body.name || '').trim();
    if (!userId || !name) {
      return sendJSON(res, { success: false, message: 'user_id and name required' }, 422);
    }

    const platform = ['audio', 'video', 'mixed'].includes(body.platform) ? body.platform : 'audio';
    const pl = await Playlist.create({
      user_id: userId,
      name,
      description: body.description || null,
      platform,
      is_public: body.is_public === true || body.is_public === 1 || body.is_public === '1',
    });

    const data = serializePlaylist(pl);
    return sendJSON(res, { success: true, id: data.id, playlist: data, data });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Create failed' }, 500);
  }
}

async function getOne(req, res) {
  try {
    const playlistId = req.query.playlist_id || req.query.id;
    if (!playlistId || !mongoose.Types.ObjectId.isValid(playlistId)) {
      return sendJSON(res, { success: false, message: 'Valid playlist_id required' }, 422);
    }

    const pl = await Playlist.findById(playlistId)
      .populate('songs.song_id')
      .populate('yt_videos.yt_id')
      .lean();

    if (!pl) return sendJSON(res, { success: false, message: 'Not found' }, 404);

    const songs = (pl.songs || [])
      .filter((s) => s.song_id)
      .sort((a, b) => (a.position || 0) - (b.position || 0))
      .map((s) => ({ ...s.song_id, id: String(s.song_id._id), position: s.position, source: 'audio', platform: 'audio' }));

    const yt_videos = (pl.yt_videos || [])
      .filter((v) => v.yt_id)
      .sort((a, b) => (a.position || 0) - (b.position || 0))
      .map((v) => ({
        ...v.yt_id,
        id: String(v.yt_id._id),
        position: v.position,
        source: 'youtube',
        platform: 'video',
        video_type: v.yt_id.video_type || 'music_video',
        thumb_url: v.yt_id.thumb_url || `https://img.youtube.com/vi/${v.yt_id.youtube_video_id}/hqdefault.jpg`,
      }));

    const meta = serializePlaylist(pl);
    return sendJSON(res, {
      success: true,
      playlist: meta,
      songs,
      yt_videos,
      data: { ...meta, songs, yt_videos },
    });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function addSong(req, res) {
  try {
    const body = req.body || {};
    const { user_id, playlist_id, song_id } = body;
    if (!user_id || !playlist_id || !song_id) {
      return sendJSON(res, { success: false, message: 'user_id, playlist_id, song_id required' }, 422);
    }

    const pl = await Playlist.findOne({ _id: playlist_id, user_id });
    if (!pl) return sendJSON(res, { success: false, message: 'Playlist not found' }, 404);

    const song = await Song.findById(song_id);
    if (!song) return sendJSON(res, { success: false, message: 'Song not found' }, 404);

    const exists = pl.songs.some((s) => String(s.song_id) === String(song_id));
    if (!exists) {
      const maxPos = pl.songs.reduce((m, s) => Math.max(m, s.position || 0), 0);
      pl.songs.push({ song_id, position: maxPos + 1 });
      await pl.save();
    }
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function removeSong(req, res) {
  try {
    const body = req.body || {};
    const { user_id, playlist_id, song_id } = body;
    const pl = await Playlist.findOne({ _id: playlist_id, ...(user_id ? { user_id } : {}) });
    if (!pl) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    pl.songs = pl.songs.filter((s) => String(s.song_id) !== String(song_id));
    await pl.save();
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function remove(req, res) {
  try {
    const body = req.body || {};
    const { user_id, playlist_id } = body;
    await Playlist.deleteOne({ _id: playlist_id, ...(user_id ? { user_id } : {}) });
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function addYtVideo(req, res) {
  try {
    const body = req.body || {};
    const user_id = body.user_id;
    const playlist_id = body.playlist_id;
    const yt_id = body.yt_id || body.yt_video_id || body.video_id;
    if (!user_id || !playlist_id || !yt_id) {
      return sendJSON(res, { success: false, message: 'user_id, playlist_id, yt_id required' }, 422);
    }
    const pl = await Playlist.findOne({ _id: playlist_id, user_id });
    if (!pl) return sendJSON(res, { success: false, message: 'Not found' }, 404);

    const yt = await YoutubeSong.findById(yt_id);
    if (!yt) return sendJSON(res, { success: false, message: 'Video not found' }, 404);

    const exists = pl.yt_videos.some((v) => String(v.yt_id) === String(yt_id));
    if (!exists) {
      const maxPos = pl.yt_videos.reduce((m, v) => Math.max(m, v.position || 0), 0);
      pl.yt_videos.push({ yt_id, position: maxPos + 1 });
      await pl.save();
    }
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function removeYtVideo(req, res) {
  try {
    const body = req.body || {};
    const user_id = body.user_id;
    const playlist_id = body.playlist_id;
    const yt_id = body.yt_id || body.yt_video_id || body.video_id;
    const pl = await Playlist.findOne({ _id: playlist_id, ...(user_id ? { user_id } : {}) });
    if (!pl) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    pl.yt_videos = pl.yt_videos.filter((v) => String(v.yt_id) !== String(yt_id));
    await pl.save();
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

module.exports = {
  listByUser,
  explore,
  create,
  getOne,
  addSong,
  removeSong,
  remove,
  addYtVideo,
  removeYtVideo,
};
