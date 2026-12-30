const mongoose = require('mongoose');

const userTokenSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    token: { type: String, required: true, unique: true, index: true },
    remember: { type: Boolean, default: false },
    ip: { type: String, default: null },
    user_agent: { type: String, default: null },
    expires_at: { type: Date, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);

module.exports = mongoose.model('UserToken', userTokenSchema);
