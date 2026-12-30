const mongoose = require('mongoose');

const RULE_FIELDS = [
  'category_id',
  'sub_category_id',
  'video_type',
  'mood',
  'tags',
  'year',
  'language',
  'type',
  'origin',
  'duration_seconds',
  'keywords',
  'artist',
  'channel_name',
  'name',
  'country',
  'play_count',
];

const ruleSchema = new mongoose.Schema(
  {
    field: { type: String, required: true },
    operator: {
      type: String,
      required: true,
      enum: ['=', '!=', '>', '<', '>=', '<=', 'LIKE', 'NOT_LIKE', 'IN', 'NOT_IN', 'BETWEEN'],
      default: '=',
    },
    value: { type: String, required: true },
    weight: { type: Number, default: 1 },
  },
  { _id: true }
);

const homeSectionSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, default: '', trim: true, index: true },
    subtitle: { type: String, default: '', trim: true },
    icon: { type: String, default: 'music' },
    /**
     * Strict dual-platform discriminator:
     * audio – Spotify-style audio section (songs only)
     * video – YouTube-style video section (videos/podcasts/storytelling only)
     */
    platform: {
      type: String,
      enum: ['audio', 'video'],
      default: 'audio',
      index: true,
    },
    /** Legacy compatibility alias */
    content_source: {
      type: String,
      enum: ['youtube', 'audio', 'mixed'],
      default: 'audio',
      index: true,
    },
    /** all = every rule must match (AND); any = at least one (OR) */
    match_mode: {
      type: String,
      enum: ['all', 'any'],
      default: 'all',
    },
    /** Ranking strategy */
    sort_mode: {
      type: String,
      enum: ['smart', 'trending', 'random', 'newest', 'oldest', 'name', 'duration'],
      default: 'smart',
    },
    sort_order: { type: Number, default: 0, index: true },
    is_active: { type: Boolean, default: true, index: true },
    item_limit: { type: Number, default: 12 },
    rules: [ruleSchema],
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

module.exports = mongoose.model('HomeSection', homeSectionSchema);
module.exports.RULE_FIELDS = RULE_FIELDS;
