const mongoose = require('mongoose');

const genreSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    slug: { type: String, default: '', index: true },
    description: { type: String, default: null },
    image_path: { type: String, default: null },
    icon_path: { type: String, default: null },
    color1: { type: String, default: '#1DB954' },
    color2: { type: String, default: '#009245' },
    is_active: { type: Boolean, default: true },
    song_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Song' }],
    yt_video_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'YoutubeSong' }],
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

module.exports = mongoose.model('Genre', genreSchema);
