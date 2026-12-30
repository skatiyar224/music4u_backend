const mongoose = require('mongoose');
const UserLike = require('../../models/UserLike');
const Song = require('../../models/Song');
const YoutubeSong = require('../../models/YoutubeSong');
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

async function toggle(req, res) {
  try {
    const user = await resolveUser(req);
    if (!user) return sendJSON(res, { success: false, message: 'Unauthorized' }, 401);

    const targetType = (req.body?.target_type || req.body?.platform || 'audio') === 'video' ? 'video' : 'audio';
    const targetId = req.body?.target_id || req.body?.song_id || req.body?.yt_id;
    if (!targetId || !mongoose.Types.ObjectId.isValid(targetId)) {
      return sendJSON(res, { success: false, message: 'Valid target_id required' }, 422);
    }

    const Model = targetType === 'audio' ? Song : YoutubeSong;
    const existing = await UserLike.findOne({ user_id: user._id, target_type: targetType, target_id: targetId });

    let liked = false;
    if (existing) {
      await UserLike.deleteOne({ _id: existing._id });
      await Model.findByIdAndUpdate(targetId, { $inc: { like_count: -1 } });
      liked = false;
    } else {
      await UserLike.create({ user_id: user._id, target_type: targetType, target_id: targetId });
      await Model.findByIdAndUpdate(targetId, { $inc: { like_count: 1 } });
      liked = true;
    }

    return sendJSON(res, { success: true, liked, target_id: String(targetId), target_type: targetType });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed to toggle like' }, 500);
  }
}

async function list(req, res) {
  try {
    const user = await resolveUser(req);
    if (!user) return sendJSON(res, { success: false, message: 'Unauthorized' }, 401);

    const targetType = req.query.target_type || req.query.platform || null;
    const filter = { user_id: user._id };
    if (targetType === 'audio' || targetType === 'video') filter.target_type = targetType;

    const likes = await UserLike.find(filter).sort({ created_at: -1 }).lean();
    const audioIds = likes.filter((l) => l.target_type === 'audio').map((l) => l.target_id);
    const videoIds = likes.filter((l) => l.target_type === 'video').map((l) => l.target_id);

    const [songs, videos] = await Promise.all([
      audioIds.length ? Song.find({ _id: { $in: audioIds }, is_active: true }).lean() : Promise.resolve([]),
      videoIds.length ? YoutubeSong.find({ _id: { $in: videoIds }, is_active: true }).lean() : Promise.resolve([]),
    ]);

    return sendJSON(res, {
      success: true,
      liked_audio_ids: audioIds.map(String),
      liked_video_ids: videoIds.map(String),
      songs: songs.map((s) => ({ ...s, id: String(s._id), source: 'audio', platform: 'audio' })),
      videos: videos.map((v) => ({
        ...v,
        id: String(v._id),
        source: 'youtube',
        platform: 'video',
        thumb_url: v.thumb_url || `https://img.youtube.com/vi/${v.youtube_video_id}/hqdefault.jpg`,
      })),
    });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed to list likes' }, 500);
  }
}

module.exports = { toggle, list };
