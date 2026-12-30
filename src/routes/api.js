const express = require('express');
const router = express.Router();

const AuthController = require('../controllers/auth/AuthController');
const GoogleAuthController = require('../controllers/auth/GoogleAuthController');
const SongController = require('../controllers/admin/SongController');
const YoutubeSongController = require('../controllers/admin/YoutubeSongController');
const AlbumController = require('../controllers/admin/AlbumController');
const GenreController = require('../controllers/admin/GenreController');
const MusicCategoryController = require('../controllers/admin/MusicCategoryController');
const BlogController = require('../controllers/admin/BlogController');
const UserController = require('../controllers/admin/UserController');
const StatsController = require('../controllers/admin/StatsController');
const HomeSectionController = require('../controllers/admin/HomeSectionController');
const HomeSectionAdminController = require('../controllers/admin/HomeSectionAdminController');
const AlgorithmAdminController = require('../controllers/admin/AlgorithmAdminController');
const AdminTeamController = require('../controllers/admin/AdminTeamController');
const AdController = require('../controllers/admin/AdController');
const UserPlayController = require('../controllers/user/UserPlayController');
const PlaylistController = require('../controllers/user/PlaylistController');
const RecommendationController = require('../controllers/user/RecommendationController');
const UserLikeController = require('../controllers/user/UserLikeController');
const SubscriptionController = require('../controllers/user/SubscriptionController');

const { uploadSongFiles, uploadAdFiles, uploadAlbumImage, uploadBlogImage } = require('../helpers/upload');
const { requireAdminAuth } = require('../helpers/auth');
const { PERMISSIONS } = require('../config/rbac');
const { sendJSON } = require('../helpers/response');

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.all('/', asyncHandler(async (req, res) => {
  const q = req.query.q || '';
  const method = req.method.toUpperCase();

  // RBAC helper: returns false if response was already sent (401/403)
  const guard = async (perm, opts = {}) => {
    const ok = await requireAdminAuth(req, res, perm, opts);
    return Boolean(ok);
  };

  switch (q) {
    /* ===== AUTH ===== */
    case 'auth.register':
      if (method !== 'POST') return sendJSON(res, { success: false, message: 'Invalid method' }, 405);
      return AuthController.register(req, res);
    case 'auth.login':
      if (method !== 'POST') return sendJSON(res, { success: false, message: 'Invalid method' }, 405);
      return AuthController.login(req, res);
    case 'auth.adminLogin':
      if (method !== 'POST') return sendJSON(res, { success: false, message: 'Invalid method' }, 405);
      return AuthController.adminLogin(req, res);
    case 'auth.google':
      if (method !== 'POST') return sendJSON(res, { success: false, message: 'Invalid method' }, 405);
      return GoogleAuthController.login(req, res);
    case 'auth.me':
      if (method !== 'GET') return sendJSON(res, { success: false, message: 'Invalid method' }, 405);
      return AuthController.me(req, res);
    case 'auth.logout':
      if (method !== 'POST') return sendJSON(res, { success: false, message: 'Invalid method' }, 405);
      return AuthController.logout(req, res);
    case 'auth.check':
      if (method !== 'POST') return sendJSON(res, { success: false, message: 'Invalid method' }, 405);
      return AuthController.checkAvailability(req, res);
    case 'auth.setPassword':
      if (method !== 'POST') return sendJSON(res, { success: false, message: 'Invalid method' }, 405);
      return AuthController.setPassword(req, res);
    case 'auth.forgotPassword':
      if (method !== 'POST') return sendJSON(res, { success: false, message: 'Invalid method' }, 405);
      return AuthController.forgotPassword(req, res);
    case 'auth.resetPassword':
      if (method !== 'POST') return sendJSON(res, { success: false, message: 'Invalid method' }, 405);
      return AuthController.resetPassword(req, res);

    /* ===== HOME & RECOMMENDATIONS ===== */
    case 'music.home.sections':
      return HomeSectionController.home(req, res);
    case 'recommend.audio.forYou':
      return RecommendationController.audioForYou(req, res);
    case 'recommend.audio.next':
      return RecommendationController.audioNext(req, res);
    case 'recommend.audio.dailyMixes':
      return RecommendationController.audioDailyMixes(req, res);
    case 'recommend.video.forYou':
      return RecommendationController.videoForYou(req, res);
    case 'recommend.video.next':
      return RecommendationController.videoNext(req, res);
    case 'recommend.video.dailyMixes':
      return RecommendationController.videoDailyMixes(req, res);
    case 'recommend.transition':
      return RecommendationController.trackTransition(req, res);
    case 'recommend.audio.smartReorder':
      return RecommendationController.smartReorder(req, res);
    case 'user.taste.summary':
      return RecommendationController.tasteSummary(req, res);

    /* ===== SUBSCRIPTIONS & PACKAGES (PUBLIC/USER) ===== */
    case 'plans.list':
      return SubscriptionController.listPlans(req, res);
    case 'subscription.me':
      return SubscriptionController.getMySubscription(req, res);
    case 'subscription.coupon.validate':
      return SubscriptionController.validateCoupon(req, res);
    case 'subscription.checkout':
      return SubscriptionController.checkout(req, res);
    case 'subscription.cancel':
      return SubscriptionController.cancelSubscription(req, res);

    /* ===== FREE-TIER ADS (PUBLIC/USER) ===== */
    case 'ads.next':
      return AdController.getNextAd(req, res);
    case 'ads.event':
      return AdController.trackEvent(req, res);

    /* ===== LIKES ===== */
    case 'user.like.toggle':
      return UserLikeController.toggle(req, res);
    case 'user.likes.list':
      return UserLikeController.list(req, res);

    /* ===== ADMIN: TEAM & RBAC (HEAD ADMIN ONLY) ===== */
    case 'admin.team.roles':
      if (!(await guard(PERMISSIONS.VIEW_DASHBOARD))) return;
      return AdminTeamController.listRoles(req, res);
    case 'admin.team.list':
      if (!(await guard(PERMISSIONS.MANAGE_TEAM))) return;
      return AdminTeamController.listStaff(req, res);
    case 'admin.team.create':
      if (!(await guard(PERMISSIONS.MANAGE_TEAM))) return;
      return AdminTeamController.createStaff(req, res);
    case 'admin.team.update':
      if (!(await guard(PERMISSIONS.MANAGE_TEAM))) return;
      return AdminTeamController.updateStaff(req, res);
    case 'admin.team.delete':
      if (!(await guard(PERMISSIONS.MANAGE_TEAM))) return;
      return AdminTeamController.deleteStaff(req, res);

    /* ===== ADMIN: ADS MANAGER ===== */
    case 'admin.ads.list':
      if (!(await guard(PERMISSIONS.MANAGE_ADS))) return;
      return AdController.list(req, res);
    case 'admin.ad.create':
      if (!(await guard(PERMISSIONS.MANAGE_ADS))) return;
      return uploadAdFiles(req, res, (err) => {
        if (err) return sendJSON(res, { success: false, message: err.message }, 400);
        AdController.create(req, res);
      });
    case 'admin.ad.update':
      if (!(await guard(PERMISSIONS.MANAGE_ADS))) return;
      return uploadAdFiles(req, res, (err) => {
        if (err) return sendJSON(res, { success: false, message: err.message }, 400);
        AdController.update(req, res);
      });
    case 'admin.ad.delete':
      if (!(await guard(PERMISSIONS.MANAGE_ADS))) return;
      return AdController.remove(req, res);
    case 'admin.ads.settings':
      if (!(await guard(PERMISSIONS.MANAGE_ADS))) return;
      return AdController.updateSettings(req, res);

    /* ===== ADMIN: PLANS & SUBSCRIPTIONS ===== */
    case 'admin.plans.list':
      if (!(await guard(PERMISSIONS.MANAGE_PLANS))) return;
      return SubscriptionController.listPlans(req, res);
    case 'admin.plan.create':
      if (!(await guard(PERMISSIONS.MANAGE_PLANS))) return;
      return SubscriptionController.adminCreatePlan(req, res);
    case 'admin.plan.update':
      if (!(await guard(PERMISSIONS.MANAGE_PLANS))) return;
      return SubscriptionController.adminUpdatePlan(req, res);
    case 'admin.plan.delete':
      if (!(await guard(PERMISSIONS.MANAGE_PLANS))) return;
      return SubscriptionController.adminDeletePlan(req, res);
    case 'admin.subscriptions.list':
      if (!(await guard(PERMISSIONS.MANAGE_PLANS))) return;
      return SubscriptionController.adminListSubscriptions(req, res);

    /* ===== ADMIN: ALGORITHM STUDIO, A/B COMPARE & PROCESSING JOBS ===== */
    case 'admin.algorithm.get':
      if (!(await guard(PERMISSIONS.MANAGE_ALGORITHMS))) return;
      return AlgorithmAdminController.getConfig(req, res);
    case 'admin.algorithm.update':
      if (!(await guard(PERMISSIONS.MANAGE_ALGORITHMS))) return;
      return AlgorithmAdminController.updateConfig(req, res);
    case 'admin.algorithm.reset':
      if (!(await guard(PERMISSIONS.MANAGE_ALGORITHMS))) return;
      return AlgorithmAdminController.resetConfig(req, res);
    case 'admin.algorithm.simulate':
      if (!(await guard(PERMISSIONS.MANAGE_ALGORITHMS))) return;
      return AlgorithmAdminController.simulate(req, res);
    case 'admin.algorithm.compare':
      if (!(await guard(PERMISSIONS.MANAGE_ALGORITHMS))) return;
      return AlgorithmAdminController.compareStrategies(req, res);
    case 'admin.algorithm.recalculate':
      if (!(await guard(PERMISSIONS.MANAGE_ALGORITHMS))) return;
      return AlgorithmAdminController.recalculate(req, res);
    case 'admin.processing.run':
      if (!(await guard(PERMISSIONS.MANAGE_ALGORITHMS))) return;
      return AlgorithmAdminController.runJob(req, res);
    case 'admin.processing.jobs':
      if (!(await guard(PERMISSIONS.MANAGE_ALGORITHMS))) return;
      return AlgorithmAdminController.getJobs(req, res);
    case 'admin.cache.flush':
      if (!(await guard(PERMISSIONS.MANAGE_ALGORITHMS))) return;
      return AlgorithmAdminController.flushCache(req, res);
    case 'admin.analytics.dashboard':
      if (!(await guard(PERMISSIONS.VIEW_DASHBOARD))) return;
      return AlgorithmAdminController.analytics(req, res);
    case 'admin.catalog.health':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return AlgorithmAdminController.catalogHealth(req, res);
    case 'admin.yt_songs.bulk_import':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return AlgorithmAdminController.bulkImportVideos(req, res);
    case 'admin.songs.bulk_tag':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return AlgorithmAdminController.bulkTagAudio(req, res);

    /* ===== AUDIO SONGS ===== */
    case 'user.song.get':
      return SongController.getOne(req, res);
    case 'admin.songs.list':
      return SongController.list(req, res); // also used by public catalog
    case 'admin.song.create':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return uploadSongFiles(req, res, (err) => {
        if (err) return sendJSON(res, { success: false, message: err.message }, 400);
        SongController.create(req, res);
      });
    case 'admin.song.update':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return uploadSongFiles(req, res, (err) => {
        if (err) return sendJSON(res, { success: false, message: err.message }, 400);
        SongController.update(req, res);
      });
    case 'admin.song.delete':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return SongController.remove(req, res);

    /* ===== YOUTUBE VIDEOS ===== */
    case 'admin.yt_songs.list':
      return YoutubeSongController.list(req, res); // also used by public catalog
    case 'admin.yt_song.create':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return YoutubeSongController.create(req, res);
    case 'admin.yt_song.update':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return YoutubeSongController.update(req, res);
    case 'admin.yt_song.delete':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return YoutubeSongController.remove(req, res);
    case 'admin.yt_song.check':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return YoutubeSongController.checkExists(req, res);
    case 'admin.yt_song.mark_unavailable':
      return YoutubeSongController.markUnavailable(req, res);

    /* ===== ALBUMS ===== */
    case 'admin.albums.list':
      return AlbumController.list(req, res);
    case 'admin.album.create':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return uploadAlbumImage(req, res, (err) => {
        if (err) return sendJSON(res, { success: false, message: err.message }, 400);
        AlbumController.create(req, res);
      });
    case 'admin.album.update':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return uploadAlbumImage(req, res, (err) => {
        if (err) return sendJSON(res, { success: false, message: err.message }, 400);
        AlbumController.update(req, res);
      });
    case 'admin.album.delete':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return AlbumController.remove(req, res);
    case 'admin.album.getSongs':
      return AlbumController.getSongs(req, res);
    case 'admin.album.setSongs':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return AlbumController.setSongs(req, res);
    case 'admin.album.getYtVideos':
      return AlbumController.getYtVideos(req, res);
    case 'admin.album.setYtVideos':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return AlbumController.setYtVideos(req, res);
    case 'admin.album.addYtVideo':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return AlbumController.addYtVideo(req, res);
    case 'admin.album.removeYtVideo':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return AlbumController.removeYtVideo(req, res);

    /* ===== GENRES ===== */
    case 'admin.genres.list':
      return GenreController.list(req, res);
    case 'admin.genre.create':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return GenreController.create(req, res);
    case 'admin.genre.update':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return GenreController.update(req, res);
    case 'admin.genre.delete':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return GenreController.remove(req, res);
    case 'admin.genre.getSongs':
      return GenreController.getSongs(req, res);
    case 'admin.genre.assignSongs':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return GenreController.assignSongs(req, res);
    case 'admin.genre.getYtVideos':
      return GenreController.getYtVideos(req, res);
    case 'admin.genre.assignYtVideos':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return GenreController.assignYtVideos(req, res);

    /* ===== USER PLAYBACK & TELEMETRY ===== */
    case 'user.recent.list':
      return UserPlayController.recentList(req, res);
    case 'user.play.progress':
      return UserPlayController.saveProgress(req, res);
    case 'user.resume.get':
      return UserPlayController.getResume(req, res);
    case 'user.yt_recent.list':
      return UserPlayController.recentYoutubeList(req, res);
    case 'user.yt_play.progress':
      return UserPlayController.saveYoutubeProgress(req, res);
    case 'user.yt_resume.get':
      return UserPlayController.getYoutubeResume(req, res);
    case 'user.play.event':
      return UserPlayController.trackEvent(req, res);

    /* ===== PLAYLISTS ===== */
    case 'user.playlists.list':
      return PlaylistController.listByUser(req, res);
    case 'playlists.explore':
      return PlaylistController.explore(req, res);
    case 'user.playlist.create':
      return PlaylistController.create(req, res);
    case 'user.playlist.get':
      return PlaylistController.getOne(req, res);
    case 'user.playlist.addSong':
      return PlaylistController.addSong(req, res);
    case 'user.playlist.removeSong':
      return PlaylistController.removeSong(req, res);
    case 'user.playlist.delete':
      return PlaylistController.remove(req, res);
    case 'user.playlist.addYtVideo':
      return PlaylistController.addYtVideo(req, res);
    case 'user.playlist.removeYtVideo':
      return PlaylistController.removeYtVideo(req, res);

    /* ===== ADMIN USERS ===== */
    case 'admin.users.list':
      if (!(await guard(PERMISSIONS.MANAGE_USERS))) return;
      return UserController.list(req, res);
    case 'admin.user.create':
      if (!(await guard(PERMISSIONS.MANAGE_USERS))) return;
      return UserController.create(req, res);
    case 'admin.user.update':
      if (!(await guard(PERMISSIONS.MANAGE_USERS))) return;
      return UserController.update(req, res);
    case 'admin.user.delete':
      if (!(await guard(PERMISSIONS.MANAGE_USERS))) return;
      return UserController.remove(req, res);

    /* ===== STATS ===== */
    case 'admin.stats.dashboard':
      if (!(await guard(PERMISSIONS.VIEW_DASHBOARD))) return;
      return StatsController.dashboard(req, res);

    /* ===== HOME SECTIONS ADMIN ===== */
    case 'admin.home_sections.list':
      if (!(await guard(PERMISSIONS.MANAGE_SECTIONS))) return;
      return HomeSectionAdminController.list(req, res);
    case 'admin.home_section.create':
      if (!(await guard(PERMISSIONS.MANAGE_SECTIONS))) return;
      return HomeSectionAdminController.create(req, res);
    case 'admin.home_section.update':
      if (!(await guard(PERMISSIONS.MANAGE_SECTIONS))) return;
      return HomeSectionAdminController.update(req, res);
    case 'admin.home_section.delete':
      if (!(await guard(PERMISSIONS.MANAGE_SECTIONS))) return;
      return HomeSectionAdminController.remove(req, res);
    case 'admin.home_section.rules':
      if (!(await guard(PERMISSIONS.MANAGE_SECTIONS))) return;
      return HomeSectionAdminController.rules(req, res);
    case 'admin.home_section.rule.add':
      if (!(await guard(PERMISSIONS.MANAGE_SECTIONS))) return;
      return HomeSectionAdminController.addRule(req, res);
    case 'admin.home_section.rule.delete':
      if (!(await guard(PERMISSIONS.MANAGE_SECTIONS))) return;
      return HomeSectionAdminController.deleteRule(req, res);
    case 'admin.home_section.preview':
      if (!(await guard(PERMISSIONS.MANAGE_SECTIONS))) return;
      return HomeSectionAdminController.preview(req, res);

    /* ===== MUSIC CATEGORIES ===== */
    case 'admin.music_categories.list':
      return MusicCategoryController.listCategories(req, res);
    case 'admin.music_category.create':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return MusicCategoryController.createCategory(req, res);
    case 'admin.music_category.update':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return MusicCategoryController.updateCategory(req, res);
    case 'admin.music_category.delete':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return MusicCategoryController.deleteCategory(req, res);
    case 'admin.music_subcategories.list':
    case 'admin.music_sub_categories.list':
      return MusicCategoryController.listSubCategories(req, res);
    case 'admin.music_sub_category.create':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return MusicCategoryController.createSubCategory(req, res);
    case 'admin.music_sub_category.update':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return MusicCategoryController.updateSubCategory(req, res);
    case 'admin.music_sub_category.delete':
      if (!(await guard(PERMISSIONS.MANAGE_CONTENT))) return;
      return MusicCategoryController.deleteSubCategory(req, res);

    /* ===== BLOGS ===== */
    case 'admin.blogs.list':
      if (!(await guard(PERMISSIONS.MANAGE_BLOGS))) return;
      return BlogController.list(req, res);
    case 'admin.blog.create':
      if (!(await guard(PERMISSIONS.MANAGE_BLOGS))) return;
      return uploadBlogImage(req, res, (err) => {
        if (err) return sendJSON(res, { success: false, message: err.message }, 400);
        BlogController.create(req, res);
      });
    case 'admin.blog.update':
      if (!(await guard(PERMISSIONS.MANAGE_BLOGS))) return;
      return uploadBlogImage(req, res, (err) => {
        if (err) return sendJSON(res, { success: false, message: err.message }, 400);
        BlogController.update(req, res);
      });
    case 'admin.blog.delete':
      if (!(await guard(PERMISSIONS.MANAGE_BLOGS))) return;
      return BlogController.remove(req, res);
    case 'public.blogs.list':
      return BlogController.list(req, res);
    case 'public.blog.get':
      return BlogController.getBySlug(req, res);

    default:
      return sendJSON(res, { success: false, message: 'Route not found: ' + q }, 404);
  }
}));

module.exports = router;
