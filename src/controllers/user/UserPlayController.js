const mongoose = require('mongoose');
const Song = require('../../models/Song');
const YoutubeSong = require('../../models/YoutubeSong');
const {
  UserRecentPlay,
  UserPlayProgress,
  UserYtRecentPlay,
  UserYtPlayProgress,
} = require('../../models/UserPlay');
const User = require('../../models/User');
const { sendJSON } = require('../../helpers/response');
const { authUserFromToken } = require('../../helpers/auth');

async function resolveUser(req) {
  let user = await authUserFromToken(req);
  if (!user) {
    const uid = req.body?.user_id || req.query?.user_id;
    if (uid && mongoose.Types.ObjectId.isValid(uid)) user = await User.findById(uid);
  }
  return user;
}

async function recentList(req, res) {
  try {
    const user = await resolveUser(req);
    if (!user) return sendJSON(res, { success: false, message: 'Unauthorized' }, 401);

    const limit = Math.min(Number(req.query.limit) || 20, 50);
    const recents = await UserRecentPlay.find({ user_id: user._id })
      .sort({ last_played_at: -1 })
      .limit(limit)
      .populate('song_id')
      .lean();

    const data = recents
      .filter((r) => r.song_id)
      .map((r) => ({
        ...r.song_id,
        id: String(r.song_id._id),
        source: 'audio',
        platform: 'audio',
        last_played_at: r.last_played_at,
        last_position_seconds: r.last_position_seconds,
      }));

    return sendJSON(res, { success: true, recent: data, data, songs: data });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function saveProgress(req, res) {
  try {
    const user = await resolveUser(req);
    if (!user) return sendJSON(res, { success: false, message: 'Unauthorized' }, 401);

    const body = req.body || {};
    const songId = body.song_id;
    const position = Math.max(0, Number(body.position ?? body.position_seconds ?? body.last_position_seconds ?? 0));
    const duration = Number(body.duration || body.duration_seconds || 0);

    if (!songId || !mongoose.Types.ObjectId.isValid(songId)) {
      return sendJSON(res, { success: false, message: 'Valid song_id required' }, 422);
    }

    const song = await Song.findById(songId);
    if (!song || song.is_active === false) {
      return sendJSON(res, { success: false, message: 'Song not found' }, 404);
    }

    const totalDur = duration || song.duration_seconds || 0;
    const completionRate = totalDur > 0 ? Math.min(1, position / totalDur) : undefined;

    const updateDoc = {
      last_played_at: new Date(),
      last_position_seconds: position,
    };
    if (completionRate !== undefined) updateDoc.completion_rate = completionRate;

    const prev = await UserRecentPlay.findOne({ user_id: user._id, song_id: songId });
    const isNewPlay = !prev || (Date.now() - new Date(prev.last_played_at).getTime() > 60000 && position < 15);

    await UserRecentPlay.findOneAndUpdate(
      { user_id: user._id, song_id: songId },
      {
        $set: updateDoc,
        ...(isNewPlay ? { $inc: { play_count: 1 } } : {}),
      },
      { upsert: true, new: true }
    );

    if (isNewPlay) {
      await Song.findByIdAndUpdate(songId, { $inc: { play_count: 1 } });
    }

    await UserPlayProgress.findOneAndUpdate(
      { user_id: user._id },
      { song_id: songId, last_position_seconds: position, updated_at: new Date() },
      { upsert: true, new: true }
    );

    return sendJSON(res, { success: true });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function getResume(req, res) {
  try {
    const user = await resolveUser(req);
    if (!user) return sendJSON(res, { success: false, message: 'Unauthorized' }, 401);

    const prog = await UserPlayProgress.findOne({ user_id: user._id }).populate('song_id').lean();
    if (!prog || !prog.song_id) {
      return sendJSON(res, { success: true, data: null, resume: null });
    }

    const resume = {
      ...prog.song_id,
      id: String(prog.song_id._id),
      song_id: String(prog.song_id._id),
      last_position_seconds: prog.last_position_seconds,
      source: 'audio',
    };

    return sendJSON(res, { success: true, data: resume, resume });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function recentYoutubeList(req, res) {
  try {
    const user = await resolveUser(req);
    if (!user) return sendJSON(res, { success: false, message: 'Unauthorized' }, 401);

    const limit = Math.min(Number(req.query.limit) || 20, 50);
    const recents = await UserYtRecentPlay.find({ user_id: user._id })
      .sort({ last_played_at: -1 })
      .limit(limit)
      .populate('yt_id')
      .lean();

    const data = recents
      .filter((r) => r.yt_id)
      .map((r) => ({
        ...r.yt_id,
        id: String(r.yt_id._id),
        source: 'youtube',
        platform: 'video',
        video_type: r.yt_id.video_type || 'music_video',
        thumb_url: r.yt_id.thumb_url || `https://img.youtube.com/vi/${r.yt_id.youtube_video_id}/hqdefault.jpg`,
        last_played_at: r.last_played_at,
        last_position_seconds: r.last_position_seconds,
      }));

    return sendJSON(res, { success: true, recent: data, data, videos: data, songs: data });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function saveYoutubeProgress(req, res) {
  try {
    const user = await resolveUser(req);
    if (!user) return sendJSON(res, { success: false, message: 'Unauthorized' }, 401);

    const body = req.body || {};
    const ytId = body.yt_id || body.yt_song_id || body.youtube_id || body.video_id;
    const position = Math.max(0, Number(body.position ?? body.position_seconds ?? body.last_position_seconds ?? 0));
    const duration = Number(body.duration || body.duration_seconds || 0);

    if (!ytId || !mongoose.Types.ObjectId.isValid(ytId)) {
      return sendJSON(res, { success: false, message: 'Valid yt_id required' }, 422);
    }

    const yt = await YoutubeSong.findById(ytId);
    if (!yt) return sendJSON(res, { success: false, message: 'Video not found' }, 404);

    const totalDur = duration || yt.duration_seconds || 0;
    const completionRate = totalDur > 0 ? Math.min(1, position / totalDur) : undefined;

    const prev = await UserYtRecentPlay.findOne({ user_id: user._id, yt_id: ytId });
    const isNewPlay = !prev || (Date.now() - new Date(prev.last_played_at).getTime() > 60000 && position < 20);

    await UserYtRecentPlay.findOneAndUpdate(
      { user_id: user._id, yt_id: ytId },
      {
        $set: {
          last_played_at: new Date(),
          last_position_seconds: position,
          ...(completionRate !== undefined ? { completion_rate: completionRate } : {}),
        },
        ...(isNewPlay ? { $inc: { play_count: 1 } } : {}),
      },
      { upsert: true, new: true }
    );

    if (isNewPlay) {
      await YoutubeSong.findByIdAndUpdate(ytId, { $inc: { play_count: 1 } });
    }

    await UserYtPlayProgress.findOneAndUpdate(
      { user_id: user._id },
      { yt_id: ytId, last_position_seconds: position, updated_at: new Date() },
      { upsert: true, new: true }
    );

    return sendJSON(res, { success: true });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function getYoutubeResume(req, res) {
  try {
    const user = await resolveUser(req);
    if (!user) return sendJSON(res, { success: false, message: 'Unauthorized' }, 401);

    const prog = await UserYtPlayProgress.findOne({ user_id: user._id }).populate('yt_id').lean();
    if (!prog || !prog.yt_id) {
      return sendJSON(res, { success: true, data: null, resume: null });
    }

    const resume = {
      ...prog.yt_id,
      id: String(prog.yt_id._id),
      yt_id: String(prog.yt_id._id),
      last_position_seconds: prog.last_position_seconds,
      source: 'youtube',
      platform: 'video',
    };
    return sendJSON(res, { success: true, data: resume, resume });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

/**
 * Behavioral feedback endpoint for the smart algorithm: records complete/skip events.
 */
async function trackEvent(req, res) {
  try {
    const user = await resolveUser(req);
    if (!user) return sendJSON(res, { success: true, ignored: true });

    const body = req.body || {};
    const platform = body.platform === 'video' ? 'video' : 'audio';
    const targetId = body.target_id || body.song_id || body.yt_id;
    const event = body.event === 'skip' ? 'skip' : 'complete';
    const completionRate = Math.min(1, Math.max(0, Number(body.completion_rate ?? (event === 'complete' ? 1 : 0.1))));

    if (!targetId || !mongoose.Types.ObjectId.isValid(targetId)) {
      return sendJSON(res, { success: false, message: 'Valid target_id required' }, 422);
    }

    if (platform === 'audio') {
      await UserRecentPlay.findOneAndUpdate(
        { user_id: user._id, song_id: targetId },
        {
          $set: { last_played_at: new Date(), completion_rate: completionRate },
          ...(event === 'skip' ? { $inc: { skip_count: 1 } } : {}),
        },
        { upsert: true }
      );
      const song = await Song.findById(targetId);
      if (song) {
        song.avg_completion = Number(((song.avg_completion || 0.8) * 0.85 + completionRate * 0.15).toFixed(3));
        await song.save();
      }
    } else {
      await UserYtRecentPlay.findOneAndUpdate(
        { user_id: user._id, yt_id: targetId },
        {
          $set: { last_played_at: new Date(), completion_rate: completionRate },
          ...(event === 'skip' ? { $inc: { skip_count: 1 } } : {}),
        },
        { upsert: true }
      );
      const yt = await YoutubeSong.findById(targetId);
      if (yt) {
        yt.avg_completion = Number(((yt.avg_completion || 0.75) * 0.85 + completionRate * 0.15).toFixed(3));
        await yt.save();
      }
    }

    return sendJSON(res, { success: true });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed to track event' }, 500);
  }
}

module.exports = {
  recentList,
  saveProgress,
  getResume,
  recentYoutubeList,
  saveYoutubeProgress,
  getYoutubeResume,
  trackEvent,
};
