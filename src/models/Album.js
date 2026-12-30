const mongoose = require('mongoose');

const albumSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, default: '', index: true },
    description: { type: String, default: null },
    image_path: { type: String, default: null },
    release_date: { type: Date, default: null },
    platform: { type: String, enum: ['audio', 'video', 'mixed'], default: 'audio', index: true },
    is_active: { type: Boolean, default: true },
    song_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Song' }],
    yt_video_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'YoutubeSong' }],
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

module.exports = mongoose.model('Album', albumSchema);
