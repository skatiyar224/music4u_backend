const mongoose = require('mongoose');
const AdCampaign = require('../../models/AdCampaign');
const AlgorithmConfig = require('../../models/AlgorithmConfig');
const User = require('../../models/User');
const { sendJSON } = require('../../helpers/response');
const { publicPath } = require('../../helpers/upload');
const { asString, asBool, asId } = require('../../helpers/body');
const { extractYoutubeId, getYoutubeThumb } = require('../../helpers/youtube');
const { authUserFromToken } = require('../../helpers/auth');
const { getAlgorithmConfig } = require('../../services/recommendationEngine');
const cache = require('../../services/cacheService');

function serializeAd(a) {
  const o = a.toObject ? a.toObject() : { ...a };
  const ctr = o.impressions > 0 ? Number(((o.clicks / o.impressions) * 100).toFixed(2)) : 0;
  return {
    ...o,
    id: String(o._id),
    ctr,
    is_active: o.is_active ? 1 : 0,
    banner_url: o.banner_image_path || (o.youtube_video_id ? getYoutubeThumb(o.youtube_video_id) : null),
  };
}

/** Public endpoint: returns next ad ONLY if user is on Free tier or Guest */
async function getNextAd(req, res) {
  try {
    const config = await getAlgorithmConfig();
    if (!config.ads_enabled) {
      return sendJSON(res, { success: true, show_ad: false, ad_free: true, ad: null });
    }

    let user = await authUserFromToken(req);
    if (!user && req.query.user_id && mongoose.Types.ObjectId.isValid(req.query.user_id)) {
      user = await User.findById(req.query.user_id);
    }

    if (user && user.isAdFree()) {
      return sendJSON(res, {
        success: true,
        show_ad: false,
        ad_free: true,
        plan_slug: user.plan_slug,
        ad: null,
      });
    }

    const mediaType = req.query.platform === 'video' || req.query.media_type === 'video' ? 'video' : 'audio';
    const interval = mediaType === 'video' ? (config.video_ad_interval || 2) : (config.audio_ad_interval || 2);

    const now = new Date();
    const ads = await AdCampaign.find({
      media_type: mediaType,
      is_active: true,
      $and: [
        { $or: [{ starts_at: null }, { starts_at: { $lte: now } }] },
        { $or: [{ ends_at: null }, { ends_at: { $gte: now } }] },
      ],
    }).lean();

    if (!ads.length) {
      return sendJSON(res, { success: true, show_ad: false, ad_free: false, interval, ad: null });
    }

    // Priority-weighted deterministic/fair selection
    const totalWeight = ads.reduce((s, a) => s + Math.max(1, Number(a.priority_weight || 5)), 0);
    let r = Math.random() * totalWeight;
    let chosen = ads[0];
    for (const a of ads) {
      r -= Math.max(1, Number(a.priority_weight || 5));
      if (r <= 0) {
        chosen = a;
        break;
      }
    }

    return sendJSON(res, {
      success: true,
      show_ad: true,
      ad_free: false,
      interval,
      ad: serializeAd(chosen),
    });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed to fetch ad' }, 500);
  }
}

async function trackEvent(req, res) {
  try {
    const id = req.body?.ad_id || req.body?.id;
    const event = req.body?.event || 'impression';
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return sendJSON(res, { success: false, message: 'Valid ad_id required' }, 422);
    }
    const inc = {};
    if (event === 'click') inc.clicks = 1;
    else if (event === 'complete') inc.completions = 1;
    else inc.impressions = 1;

    await AdCampaign.findByIdAndUpdate(id, { $inc: inc });
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

/* ===== ADMIN AD MANAGEMENT ===== */
async function list(req, res) {
  try {
    const filter = {};
    if (req.query.media_type === 'audio' || req.query.media_type === 'video') {
      filter.media_type = req.query.media_type;
    }
    const [ads, config] = await Promise.all([
      AdCampaign.find(filter).sort({ created_at: -1 }).lean(),
      getAlgorithmConfig(),
    ]);
    const data = ads.map(serializeAd);
    return sendJSON(res, {
      success: true,
      ads: data,
      data,
      settings: {
        ads_enabled: config.ads_enabled,
        audio_ad_interval: config.audio_ad_interval,
        video_ad_interval: config.video_ad_interval,
      },
    });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to list ads' }, 500);
  }
}

async function create(req, res) {
  try {
    const body = req.body || {};
    const title = asString(body.title);
    const advertiser = asString(body.advertiser);
    const mediaType = body.media_type === 'video' ? 'video' : 'audio';

    if (!title || !advertiser) {
      return sendJSON(res, { success: false, message: 'title and advertiser are required' }, 422);
    }

    let audio_file_path = asString(body.audio_file_path) || null;
    let video_file_path = asString(body.video_file_path) || null;
    let banner_image_path = asString(body.banner_image_path) || null;
    let youtube_video_id = extractYoutubeId(body.youtube_url || body.youtube_video_id) || null;

    if (req.files) {
      if (req.files.audio_file?.[0]) audio_file_path = publicPath('ads_audio', req.files.audio_file[0].filename);
      if (req.files.video_file?.[0]) video_file_path = publicPath('ads_video', req.files.video_file[0].filename);
      if (req.files.banner_image?.[0]) banner_image_path = publicPath('ads_img', req.files.banner_image[0].filename);
    }

    if (mediaType === 'audio' && !audio_file_path) {
      return sendJSON(res, { success: false, message: 'Audio file is required for audio ads' }, 422);
    }
    if (mediaType === 'video' && !video_file_path && !youtube_video_id) {
      return sendJSON(res, { success: false, message: 'Video file or YouTube URL is required for video ads' }, 422);
    }

    const doc = await AdCampaign.create({
      title,
      advertiser,
      description: asString(body.description) || '',
      media_type: mediaType,
      audio_file_path,
      video_file_path,
      youtube_video_id,
      banner_image_path,
      click_url: asString(body.click_url) || '/pricing',
      cta_text: asString(body.cta_text) || 'Learn More',
      duration_seconds: Number(body.duration_seconds) || 15,
      skippable_after_seconds: body.skippable_after_seconds !== undefined ? Number(body.skippable_after_seconds) : 5,
      priority_weight: Math.min(10, Math.max(1, Number(body.priority_weight) || 5)),
      target_language: asString(body.target_language) || 'All',
      is_active: asBool(body.is_active, true),
      created_by: req.adminUser?._id || null,
    });

    return sendJSON(res, { success: true, ad: serializeAd(doc), data: serializeAd(doc) });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed to create ad campaign' }, 500);
  }
}

async function update(req, res) {
  try {
    const body = req.body || {};
    const id = asId(body.id || req.query.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);

    const doc = await AdCampaign.findById(id);
    if (!doc) return sendJSON(res, { success: false, message: 'Ad not found' }, 404);

    if (body.title !== undefined) doc.title = asString(body.title) || doc.title;
    if (body.advertiser !== undefined) doc.advertiser = asString(body.advertiser) || doc.advertiser;
    if (body.description !== undefined) doc.description = asString(body.description);
    if (body.click_url !== undefined) doc.click_url = asString(body.click_url) || '/pricing';
    if (body.cta_text !== undefined) doc.cta_text = asString(body.cta_text) || 'Learn More';
    if (body.duration_seconds !== undefined) doc.duration_seconds = Number(body.duration_seconds) || 15;
    if (body.skippable_after_seconds !== undefined) doc.skippable_after_seconds = Number(body.skippable_after_seconds);
    if (body.priority_weight !== undefined) doc.priority_weight = Math.min(10, Math.max(1, Number(body.priority_weight) || 5));
    if (body.is_active !== undefined) doc.is_active = asBool(body.is_active, doc.is_active);
    if (body.youtube_url || body.youtube_video_id) {
      const yid = extractYoutubeId(body.youtube_url || body.youtube_video_id);
      if (yid) doc.youtube_video_id = yid;
    }

    if (req.files) {
      if (req.files.audio_file?.[0]) doc.audio_file_path = publicPath('ads_audio', req.files.audio_file[0].filename);
      if (req.files.video_file?.[0]) doc.video_file_path = publicPath('ads_video', req.files.video_file[0].filename);
      if (req.files.banner_image?.[0]) doc.banner_image_path = publicPath('ads_img', req.files.banner_image[0].filename);
    }

    await doc.save();
    return sendJSON(res, { success: true, ad: serializeAd(doc), data: serializeAd(doc) });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Update failed' }, 500);
  }
}

async function remove(req, res) {
  try {
    const id = asId(req.body?.id || req.query?.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    await AdCampaign.findByIdAndDelete(id);
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Delete failed' }, 500);
  }
}

async function updateSettings(req, res) {
  try {
    const body = req.body || {};
    const patch = {};
    if (body.ads_enabled !== undefined) patch.ads_enabled = Boolean(body.ads_enabled);
    if (body.audio_ad_interval !== undefined) patch.audio_ad_interval = Math.min(20, Math.max(1, Number(body.audio_ad_interval) || 2));
    if (body.video_ad_interval !== undefined) patch.video_ad_interval = Math.min(20, Math.max(1, Number(body.video_ad_interval) || 2));

    const doc = await AlgorithmConfig.findOneAndUpdate({ key: 'default' }, { $set: patch }, { upsert: true, new: true }).lean();
    cache.flush();
    return sendJSON(res, {
      success: true,
      settings: {
        ads_enabled: doc.ads_enabled,
        audio_ad_interval: doc.audio_ad_interval,
        video_ad_interval: doc.video_ad_interval,
      },
    });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to save ad settings' }, 500);
  }
}

module.exports = { getNextAd, trackEvent, list, create, update, remove, updateSettings };
