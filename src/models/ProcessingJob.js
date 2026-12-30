const mongoose = require('mongoose');

const processingJobSchema = new mongoose.Schema(
  {
    job_type: {
      type: String,
      enum: [
        'recalculate_scores',
        'rebuild_markov_graph',
        'auto_enrich_metadata',
        'cleanup_expired',
        'full_pipeline',
      ],
      required: true,
      index: true,
    },
    status: { type: String, enum: ['running', 'completed', 'failed'], default: 'completed' },
    triggered_by: { type: String, default: 'system' },
    duration_ms: { type: Number, default: 0 },
    summary: { type: mongoose.Schema.Types.Mixed, default: {} },
    error_message: { type: String, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false } }
);

module.exports = mongoose.model('ProcessingJob', processingJobSchema);
