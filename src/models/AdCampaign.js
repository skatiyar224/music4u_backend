const mongoose = require('mongoose');

const adCampaignSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    advertiser: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    media_type: { type: String, enum: ['audio', 'video'], required: true, index: true },
    audio_file_path: { type: String, default: null },
    video_file_path: { type: String, default: null },
    youtube_video_id: { type: String, default: null },
    banner_image_path: { type: String, default: null },
    click_url: { type: String, default: '/pricing' },
    cta_text: { type: String, default: 'Learn More' },
    duration_seconds: { type: Number, default: 15 },
    skippable_after_seconds: { type: Number, default: 5 },
    priority_weight: { type: Number, default: 5, min: 1, max: 10 },
    target_language: { type: String, default: 'All' },
    impressions: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
    completions: { type: Number, default: 0 },
    is_active: { type: Boolean, default: true, index: true },
    starts_at: { type: Date, default: null },
    ends_at: { type: Date, default: null },
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

module.exports = mongoose.model('AdCampaign', adCampaignSchema);
