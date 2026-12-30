const mongoose = require('mongoose');

const playlistSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: null },
    image_path: { type: String, default: null },
    platform: { type: String, enum: ['audio', 'video', 'mixed'], default: 'audio', index: true },
    is_public: { type: Boolean, default: false },
    songs: [
      {
        song_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Song' },
        position: { type: Number, default: 0 },
      },
    ],
    yt_videos: [
      {
        yt_id: { type: mongoose.Schema.Types.ObjectId, ref: 'YoutubeSong' },
        position: { type: Number, default: 0 },
      },
    ],
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

module.exports = mongoose.model('Playlist', playlistSchema);
