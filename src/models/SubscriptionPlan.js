const mongoose = require('mongoose');

const subscriptionPlanSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    tagline: { type: String, default: '' },
    monthly_price: { type: Number, required: true, default: 0 },
    yearly_price: { type: Number, required: true, default: 0 },
    currency: { type: String, default: 'INR' },
    features: [{ type: String }],
    ad_free: { type: Boolean, default: false },
    audio_quality: { type: String, enum: ['standard', 'high', 'lossless'], default: 'standard' },
    max_skips_per_hour: { type: Number, default: 6 }, // 0 = unlimited
    offline_enabled: { type: Boolean, default: false },
    max_accounts: { type: Number, default: 1 },
    badge_color: { type: String, default: '#10b981' },
    is_popular: { type: Boolean, default: false },
    is_active: { type: Boolean, default: true, index: true },
    sort_order: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

module.exports = mongoose.model('SubscriptionPlan', subscriptionPlanSchema);
