const Song = require('../models/Song');
const YoutubeSong = require('../models/YoutubeSong');
const User = require('../models/User');
const Album = require('../models/Album');
const Genre = require('../models/Genre');
const Playlist = require('../models/Playlist');
const Blog = require('../models/Blog');
const HomeSection = require('../models/HomeSection');
const AdCampaign = require('../models/AdCampaign');
const UserSubscription = require('../models/UserSubscription');
const PlayTransition = require('../models/PlayTransition');
const cache = require('./cacheService');
const { recalculateScores } = require('./processingService');

async function getDashboardAnalytics() {
  const [
    users,
    songsCount,
    videosCount,
    albums,
    genres,
    playlists,
    blogs,
    sectionsCount,
    topSongs,
    topVideos,
    videoTypesAgg,
    audioMoodsAgg,
    unavailableVideos,
    activeAds,
    adStatsAgg,
    activeSubsCount,
    revenueAgg,
    markovCount,
  ] = await Promise.all([
    User.countDocuments({ role: 'user' }),
    Song.countDocuments(),
    YoutubeSong.countDocuments(),
    Album.countDocuments(),
    Genre.countDocuments(),
    Playlist.countDocuments(),
    Blog.countDocuments(),
    HomeSection.countDocuments({ is_active: true }),
    Song.find({ is_active: true }).sort({ play_count: -1 }).limit(6).select('name artist play_count like_count avg_completion mood engagement_score').lean(),
    YoutubeSong.find({ is_active: true }).sort({ play_count: -1 }).limit(6).select('name artist channel_name video_type play_count like_count avg_completion engagement_score').lean(),
    YoutubeSong.aggregate([{ $group: { _id: '$video_type', count: { $sum: 1 }, plays: { $sum: '$play_count' } } }, { $sort: { count: -1 } }]),
    Song.aggregate([{ $group: { _id: '$mood', count: { $sum: 1 }, plays: { $sum: '$play_count' } } }, { $sort: { count: -1 } }]),
    YoutubeSong.countDocuments({ is_available: false }),
    AdCampaign.countDocuments({ is_active: true }),
    AdCampaign.aggregate([{ $group: { _id: null, impressions: { $sum: '$impressions' }, clicks: { $sum: '$clicks' }, completions: { $sum: '$completions' } } }]),
    UserSubscription.countDocuments({ status: 'active', expires_at: { $gt: new Date() } }),
    UserSubscription.aggregate([{ $match: { status: 'active' } }, { $group: { _id: null, total: { $sum: '$amount_paid' } } }]),
    PlayTransition.countDocuments(),
  ]);

  const adTot = adStatsAgg[0] || { impressions: 0, clicks: 0, completions: 0 };
  const ctr = adTot.impressions > 0 ? Number(((adTot.clicks / adTot.impressions) * 100).toFixed(2)) : 0;

  return {
    totals: {
      users,
      songs: songsCount,
      yt_songs: videosCount,
      total_tracks: songsCount + videosCount,
      albums,
      genres,
      playlists,
      blogs,
      active_sections: sectionsCount,
      unavailable_videos: unavailableVideos,
      active_ads: activeAds,
      ad_impressions: adTot.impressions || 0,
      ad_clicks: adTot.clicks || 0,
      ad_ctr: ctr,
      active_subscribers: activeSubsCount,
      total_revenue: revenueAgg[0]?.total || 0,
      markov_edges: markovCount,
    },
    top_audio: topSongs.map((s) => ({ ...s, id: String(s._id) })),
    top_videos: topVideos.map((v) => ({ ...v, id: String(v._id) })),
    video_type_distribution: videoTypesAgg.map((r) => ({ type: r._id || 'other', count: r.count, plays: r.plays || 0 })),
    audio_mood_distribution: audioMoodsAgg.map((r) => ({ mood: r._id || 'untagged', count: r.count, plays: r.plays || 0 })),
    cache: cache.getStats(),
  };
}

async function getCatalogHealth() {
  const [untaggedSongs, untaggedVideos, unavailableVideos, lowCompletionSongs] = await Promise.all([
    Song.find({ $or: [{ mood: null }, { mood: '' }, { tags: { $size: 0 } }] }).limit(30).select('name artist mood language tags').lean(),
    YoutubeSong.find({ $or: [{ mood: null }, { mood: '' }, { tags: { $size: 0 } }] }).limit(30).select('name artist video_type mood tags').lean(),
    YoutubeSong.find({ is_available: false }).limit(30).select('name youtube_video_id unavailable_reason').lean(),
    Song.find({ avg_completion: { $lt: 0.45 }, play_count: { $gt: 5 } }).limit(20).select('name artist play_count skip_count avg_completion').lean(),
  ]);

  return {
    untagged_songs: untaggedSongs.map((s) => ({ ...s, id: String(s._id) })),
    untagged_videos: untaggedVideos.map((v) => ({ ...v, id: String(v._id) })),
    unavailable_videos: unavailableVideos.map((v) => ({ ...v, id: String(v._id) })),
    low_completion_songs: lowCompletionSongs.map((s) => ({ ...s, id: String(s._id) })),
  };
}

module.exports = { recalculateCatalogScores: recalculateScores, getDashboardAnalytics, getCatalogHealth };
