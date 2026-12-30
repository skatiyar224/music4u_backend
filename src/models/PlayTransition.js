const mongoose = require('mongoose');

const playTransitionSchema = new mongoose.Schema(
  {
    platform: { type: String, enum: ['audio', 'video'], required: true, index: true },
    from_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    to_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    count: { type: Number, default: 1 },
    completion_sum: { type: Number, default: 0.85 },
    last_seen_at: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

playTransitionSchema.index({ platform: 1, from_id: 1, to_id: 1 }, { unique: true });

module.exports = mongoose.model('PlayTransition', playTransitionSchema);
