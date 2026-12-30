const HomeSection = require('../../models/HomeSection');
const { sendJSON } = require('../../helpers/response');
const { authUserFromToken } = require('../../helpers/auth');
const { getItemsBySection } = require('../../services/ruleEngine');

/**
 * Public home feed: active sections strictly isolated by platform ('audio' | 'video').
 * Resolves items using the upgraded algorithmic ruleEngine + user taste personalization.
 */
async function home(req, res) {
  try {
    const platform = req.query.platform === 'video' ? 'video' : (req.query.platform === 'audio' ? 'audio' : null);
    const user = await authUserFromToken(req);
    const userId = user ? String(user._id) : (req.query.user_id || null);

    const filter = { is_active: true };
    if (platform === 'audio') {
      filter.$or = [{ platform: 'audio' }, { platform: { $exists: false }, content_source: 'audio' }];
    } else if (platform === 'video') {
      filter.$or = [{ platform: 'video' }, { platform: { $exists: false }, content_source: { $in: ['youtube', 'mixed'] } }];
    }

    const sections = await HomeSection.find(filter)
      .sort({ sort_order: 1, _id: 1 })
      .lean();

    const result = await Promise.all(
      sections.map(async (sec) => {
        const secPlatform = platform || sec.platform || (sec.content_source === 'audio' ? 'audio' : 'video');
        const items = await getItemsBySection(sec, { userId, platformOverride: secPlatform });
        return {
          id: String(sec._id),
          key: sec.slug || String(sec._id),
          title: sec.title,
          subtitle: sec.subtitle || '',
          icon: sec.icon || (secPlatform === 'audio' ? 'music' : 'youtube'),
          platform: secPlatform,
          source: secPlatform === 'audio' ? 'audio' : 'youtube',
          sort_mode: sec.sort_mode || 'smart',
          songs: items,
          items,
        };
      })
    );

    return sendJSON(res, { success: true, platform: platform || 'all', sections: result, data: result });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed to load home sections' }, 500);
  }
}

module.exports = { home };
