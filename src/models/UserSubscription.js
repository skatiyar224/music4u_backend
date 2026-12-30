const mongoose = require('mongoose');

const userSubscriptionSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    plan_id: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPlan', required: true },
    plan_slug: { type: String, required: true, index: true },
    plan_name: { type: String, required: true },
    billing_cycle: { type: String, enum: ['monthly', 'yearly'], default: 'monthly' },
    amount_paid: { type: Number, default: 0 },
    discount_amount: { type: Number, default: 0 },
    coupon_code: { type: String, default: null },
    currency: { type: String, default: 'INR' },
    payment_method: { type: String, enum: ['upi', 'card', 'netbanking', 'wallet', 'free'], default: 'upi' },
    transaction_id: { type: String, required: true, unique: true, index: true },
    status: { type: String, enum: ['active', 'cancelled', 'expired'], default: 'active', index: true },
    starts_at: { type: Date, default: Date.now },
    expires_at: { type: Date, required: true, index: true },
    auto_renew: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

module.exports = mongoose.model('UserSubscription', userSubscriptionSchema);
