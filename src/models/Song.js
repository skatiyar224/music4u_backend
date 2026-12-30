const mongoose = require('mongoose');

const songSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: null },
    artist: { type: String, default: null, index: true },
    duration_seconds: { type: Number, default: null },
    image_path: { type: String, default: null },
    file_path: { type: String, required: true },
    is_active: { type: Boolean, default: true, index: true },
    // Taxonomy & metadata
    category_id: { type: mongoose.Schema.Types.ObjectId, ref: 'MusicCategory', default: null, index: true },
    sub_category_id: { type: mongoose.Schema.Types.ObjectId, ref: 'MusicSubCategory', default: null, index: true },
    album_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Album', default: null, index: true },
    genre_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Genre', default: null, index: true },
    year: { type: Number, default: null, index: true },
    language: { type: String, default: null, index: true },
    type: { type: String, default: 'audio' },
    origin: { type: String, default: null },
    mood: { type: String, default: null, index: true },
    // Spotify-style audio feature vector (0.0 - 1.0 + BPM)
    bpm: { type: Number, default: 110 },
    energy: { type: Number, default: 0.65, min: 0, max: 1 },
    valence: { type: Number, default: 0.6, min: 0, max: 1 },
    acousticness: { type: Number, default: 0.3, min: 0, max: 1 },
    tags: [{ type: String, lowercase: true, trim: true }],
    keywords: { type: String, default: null },
    country: { type: String, default: null },
    // Behavioral engagement & computed velocity signals
    play_count: { type: Number, default: 0, index: true },
    like_count: { type: Number, default: 0 },
    skip_count: { type: Number, default: 0 },
    avg_completion: { type: Number, default: 0.8 },
    engagement_score: { type: Number, default: 0.5, index: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

// Prevent MongoDB from treating `language: "Hindi"` as a text-index language override
songSchema.index(
  { name: 'text', artist: 'text', keywords: 'text', tags: 'text', description: 'text' },
  { default_language: 'english', language_override: 'text_search_language' }
);

module.exports = mongoose.model('Song', songSchema);
