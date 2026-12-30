const mongoose = require('mongoose');
const { getEffectivePermissions, normalizeRole } = require('../config/rbac');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, default: null },
    gender: { type: String, enum: ['male', 'female', 'other', ''], default: '' },
    password_hash: { type: String, default: null },
    auth_provider: { type: String, enum: ['manual', 'google'], default: 'manual' },
    google_id: { type: String, default: null },
    avatar_path: { type: String, default: null },
    is_active: { type: Boolean, default: true },
    role: {
      type: String,
      enum: ['user', 'admin', 'super_admin', 'content_manager', 'ad_manager', 'algorithm_engineer', 'editor'],
      default: 'user',
      index: true,
    },
    permissions: [{ type: String }],
    department: { type: String, default: null },
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Active subscription tier
    plan_slug: { type: String, default: 'free', index: true },
    subscription_expires_at: { type: Date, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

userSchema.methods.isAdFree = function () {
  if (!this.plan_slug || this.plan_slug === 'free') return false;
  if (!this.subscription_expires_at) return true;
  return new Date(this.subscription_expires_at) > new Date();
};

userSchema.methods.toPublic = function () {
  const adFree = this.isAdFree();
  return {
    id: String(this._id),
    name: this.name,
    email: this.email,
    phone: this.phone,
    gender: this.gender,
    avatar_path: this.avatar_path,
    auth_provider: this.auth_provider,
    is_active: this.is_active,
    role: normalizeRole(this.role),
    permissions: getEffectivePermissions(this),
    department: this.department,
    plan_slug: adFree ? this.plan_slug : 'free',
    subscription_expires_at: adFree ? this.subscription_expires_at : null,
    ad_free: adFree,
    created_at: this.created_at,
  };
};

module.exports = mongoose.model('User', userSchema);
