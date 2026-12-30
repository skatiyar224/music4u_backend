const mongoose = require('mongoose');

const VIDEO_TYPES = [
  'music_video',
  'podcast',
  'storytelling',
  'live_session',
  'documentary',
  'educational',
  'comedy',
  'other',
];

const youtubeSongSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: null },
    artist: { type: String, default: null, index: true },
    channel_name: { type: String, default: null, index: true },
    youtube_video_id: { type: String, required: true, unique: true, index: true },
    thumb_url: { type: String, default: null },
    video_type: {
      type: String,
      enum: VIDEO_TYPES,
      default: 'music_video',
      index: true,
    },
    duration_seconds: { type: Number, default: null },
    is_active: { type: Boolean, default: true, index: true },
    is_available: { type: Boolean, default: true, index: true },
    unavailable_reason: { type: String, default: null },
    category_id: { type: mongoose.Schema.Types.ObjectId, ref: 'MusicCategory', default: null, index: true },
    sub_category_id: { type: mongoose.Schema.Types.ObjectId, ref: 'MusicSubCategory', default: null, index: true },
    year: { type: Number, default: null, index: true },
    type: { type: String, default: null },
    origin: { type: String, default: null },
    mood: { type: String, default: null, index: true },
    tags: [{ type: String, lowercase: true, trim: true }],
    keywords: { type: String, default: null },
    language: { type: String, default: null, index: true },
    country: { type: String, default: null },
    // Behavioral engagement signals
    play_count: { type: Number, default: 0, index: true },
    like_count: { type: Number, default: 0 },
    skip_count: { type: Number, default: 0 },
    avg_completion: { type: Number, default: 0.78 },
    engagement_score: { type: Number, default: 0.5, index: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

youtubeSongSchema.index(
  { name: 'text', artist: 'text', channel_name: 'text', keywords: 'text', tags: 'text', description: 'text' },
  { default_language: 'english', language_override: 'text_search_language' }
);

module.exports = mongoose.model('YoutubeSong', youtubeSongSchema);
module.exports.VIDEO_TYPES = VIDEO_TYPES;
