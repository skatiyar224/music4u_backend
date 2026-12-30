const mongoose = require('mongoose');

const userLikeSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    target_type: { type: String, enum: ['audio', 'video'], required: true, index: true },
    target_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);

userLikeSchema.index({ user_id: 1, target_type: 1, target_id: 1 }, { unique: true });

module.exports = mongoose.model('UserLike', userLikeSchema);
