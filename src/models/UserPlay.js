const mongoose = require('mongoose');

const userRecentPlaySchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    song_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Song', required: true },
    last_played_at: { type: Date, default: Date.now },
    last_position_seconds: { type: Number, default: 0 },
    play_count: { type: Number, default: 1 },
    completion_rate: { type: Number, default: 0.7 },
    skip_count: { type: Number, default: 0 },
  },
  { timestamps: false }
);
userRecentPlaySchema.index({ user_id: 1, song_id: 1 }, { unique: true });

const userPlayProgressSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    song_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Song', required: true },
    last_position_seconds: { type: Number, default: 0 },
    updated_at: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

const userYtRecentPlaySchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    yt_id: { type: mongoose.Schema.Types.ObjectId, ref: 'YoutubeSong', required: true },
    last_played_at: { type: Date, default: Date.now },
    last_position_seconds: { type: Number, default: 0 },
    play_count: { type: Number, default: 1 },
    completion_rate: { type: Number, default: 0.7 },
    skip_count: { type: Number, default: 0 },
  },
  { timestamps: false }
);
userYtRecentPlaySchema.index({ user_id: 1, yt_id: 1 }, { unique: true });

const userYtPlayProgressSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    yt_id: { type: mongoose.Schema.Types.ObjectId, ref: 'YoutubeSong', required: true },
    last_position_seconds: { type: Number, default: 0 },
    updated_at: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

module.exports = {
  UserRecentPlay: mongoose.model('UserRecentPlay', userRecentPlaySchema),
  UserPlayProgress: mongoose.model('UserPlayProgress', userPlayProgressSchema),
  UserYtRecentPlay: mongoose.model('UserYtRecentPlay', userYtRecentPlaySchema),
  UserYtPlayProgress: mongoose.model('UserYtPlayProgress', userYtPlayProgressSchema),
};
