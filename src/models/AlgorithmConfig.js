const mongoose = require('mongoose');

const STRATEGIES = {
  hybrid_ensemble: {
    label: 'Hybrid Ensemble (Spotify Pro)',
    description: 'Balanced TF-IDF + Audio Features + Markov Transitions + Collaborative + Time Context + MMR Diversity.',
    rec_weights: {
      content_similarity: 0.30,
      audio_feature_similarity: 0.14,
      user_affinity: 0.20,
      collaborative: 0.14,
      markov_transition: 0.10,
      popularity: 0.06,
      time_context: 0.06,
    },
    mmr_lambda: 0.78,
  },
  collaborative_heavy: {
    label: 'Collaborative & Community Driven',
    description: 'Prioritizes Item-Item Collaborative Filtering, User Taste, and Markov Session Transitions.',
    rec_weights: {
      content_similarity: 0.16,
      audio_feature_similarity: 0.08,
      user_affinity: 0.26,
      collaborative: 0.26,
      markov_transition: 0.14,
      popularity: 0.06,
      time_context: 0.04,
    },
    mmr_lambda: 0.82,
  },
  content_discovery: {
    label: 'Deep Audio & Content Discovery',
    description: 'Focuses on sonic similarity (BPM, Energy, Valence, Acousticness) & TF-IDF tags for niche discovery.',
    rec_weights: {
      content_similarity: 0.38,
      audio_feature_similarity: 0.24,
      user_affinity: 0.16,
      collaborative: 0.06,
      markov_transition: 0.06,
      popularity: 0.04,
      time_context: 0.06,
    },
    mmr_lambda: 0.70,
  },
  markov_sequential: {
    label: 'Markov Session Flow (DJ Continuity)',
    description: 'Strongly weights sequential track-to-track Markov transitions & tempo continuity for smooth sessions.',
    rec_weights: {
      content_similarity: 0.18,
      audio_feature_similarity: 0.20,
      user_affinity: 0.16,
      collaborative: 0.10,
      markov_transition: 0.26,
      popularity: 0.05,
      time_context: 0.05,
    },
    mmr_lambda: 0.80,
  },
  trending_velocity: {
    label: 'Bayesian Trending & Viral Velocity',
    description: 'Highlights high-completion rising hits using Bayesian smoothed popularity & freshness decay.',
    rec_weights: {
      content_similarity: 0.15,
      audio_feature_similarity: 0.08,
      user_affinity: 0.18,
      collaborative: 0.12,
      markov_transition: 0.07,
      popularity: 0.32,
      time_context: 0.08,
    },
    mmr_lambda: 0.85,
  },
};

const DEFAULT_CONFIG = {
  key: 'default',
  active_strategy: 'hybrid_ensemble',
  deterministic_mode: true, // Consistent seeded ranking (zero flicker across page refreshes)
  rule_weights: {
    popularity: 0.24,
    freshness: 0.16,
    completion: 0.18,
    affinity: 0.34,
    context: 0.08,
  },
  rec_weights: { ...STRATEGIES.hybrid_ensemble.rec_weights },
  mmr_lambda: 0.78,
  exploration_rate: 0.04,
  freshness_decay_rate: 0.015,
  bayesian_prior_m: 15, // Bayesian smoothing prior count
  skip_penalty: 0.35,
  max_creator_per_window: 2,
  time_of_day_enabled: true,
  cache_ttl_seconds: 120,
  // Free-tier Ads configuration
  ads_enabled: true,
  audio_ad_interval: 2, // Show 1 audio ad every N audio tracks for Free tier
  video_ad_interval: 2, // Show 1 video ad every N videos for Free tier
};

const algorithmConfigSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true, index: true },
    active_strategy: {
      type: String,
      enum: Object.keys(STRATEGIES),
      default: 'hybrid_ensemble',
    },
    deterministic_mode: { type: Boolean, default: true },
    rule_weights: {
      popularity: { type: Number, default: DEFAULT_CONFIG.rule_weights.popularity },
      freshness: { type: Number, default: DEFAULT_CONFIG.rule_weights.freshness },
      completion: { type: Number, default: DEFAULT_CONFIG.rule_weights.completion },
      affinity: { type: Number, default: DEFAULT_CONFIG.rule_weights.affinity },
      context: { type: Number, default: DEFAULT_CONFIG.rule_weights.context },
    },
    rec_weights: {
      content_similarity: { type: Number, default: DEFAULT_CONFIG.rec_weights.content_similarity },
      audio_feature_similarity: { type: Number, default: DEFAULT_CONFIG.rec_weights.audio_feature_similarity },
      user_affinity: { type: Number, default: DEFAULT_CONFIG.rec_weights.user_affinity },
      collaborative: { type: Number, default: DEFAULT_CONFIG.rec_weights.collaborative },
      markov_transition: { type: Number, default: DEFAULT_CONFIG.rec_weights.markov_transition },
      popularity: { type: Number, default: DEFAULT_CONFIG.rec_weights.popularity },
      time_context: { type: Number, default: DEFAULT_CONFIG.rec_weights.time_context },
    },
    mmr_lambda: { type: Number, default: DEFAULT_CONFIG.mmr_lambda },
    exploration_rate: { type: Number, default: DEFAULT_CONFIG.exploration_rate },
    freshness_decay_rate: { type: Number, default: DEFAULT_CONFIG.freshness_decay_rate },
    bayesian_prior_m: { type: Number, default: DEFAULT_CONFIG.bayesian_prior_m },
    skip_penalty: { type: Number, default: DEFAULT_CONFIG.skip_penalty },
    max_creator_per_window: { type: Number, default: DEFAULT_CONFIG.max_creator_per_window },
    time_of_day_enabled: { type: Boolean, default: DEFAULT_CONFIG.time_of_day_enabled },
    cache_ttl_seconds: { type: Number, default: DEFAULT_CONFIG.cache_ttl_seconds },
    ads_enabled: { type: Boolean, default: true },
    audio_ad_interval: { type: Number, default: 2, min: 1, max: 20 },
    video_ad_interval: { type: Number, default: 2, min: 1, max: 20 },
    last_recalculated_at: { type: Date, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

module.exports = mongoose.model('AlgorithmConfig', algorithmConfigSchema);
module.exports.DEFAULT_CONFIG = DEFAULT_CONFIG;
module.exports.STRATEGIES = STRATEGIES;
