const User = require('../../models/User');
const UserToken = require('../../models/UserToken');
const { sendJSON } = require('../../helpers/response');
const { makeToken } = require('../../helpers/auth');

/**
 * Accepts body: { access_token } (from Google implicit flow)
 * Optionally also accepts { google_id, email, name, avatar_url } directly
 */
async function login(req, res) {
  try {
    const body = req.body || {};
    let google_id = body.google_id || body.sub || null;
    let email = (body.email || '').toLowerCase().trim();
    let name = (body.name || body.given_name || '').trim();
    let avatar = body.avatar_url || body.picture || null;

    // Preferred path: access_token from Google OAuth (matches original PHP + frontend)
    if (body.access_token) {
      try {
        const gRes = await fetch(
          `https://www.googleapis.com/oauth2/v3/userinfo?access_token=${encodeURIComponent(body.access_token)}`
        );
        if (!gRes.ok) {
          return sendJSON(res, { success: false, message: 'Google verification failed' }, 401);
        }
        const g = await gRes.json();
        if (!g.email || !g.sub) {
          return sendJSON(res, { success: false, message: 'Invalid Google token' }, 401);
        }
        email = String(g.email).toLowerCase().trim();
        name = g.name || g.given_name || 'User';
        avatar = g.picture || null;
        google_id = g.sub;
      } catch (e) {
        console.error('Google userinfo error', e);
        return sendJSON(res, { success: false, message: 'Google verification failed' }, 401);
      }
    }

    if (!google_id || !email) {
      return sendJSON(res, {
        success: false,
        message: 'Access token missing or google_id and email required',
      }, 422);
    }

    if (!name) name = 'User';

    let user = await User.findOne({ $or: [{ google_id }, { email }] });

    if (user) {
      // Email registered with password only
      if (user.auth_provider === 'manual' && !user.google_id) {
        return sendJSON(res, {
          success: false,
          message: 'This email is registered using email & password.',
        }, 409);
      }
      if (!user.google_id) {
        user.google_id = google_id;
        if (avatar && !user.avatar_path) user.avatar_path = avatar;
        await user.save();
      }
    } else {
      user = await User.create({
        name,
        email,
        google_id,
        avatar_path: avatar,
        auth_provider: 'google',
        gender: 'other',
        is_active: true,
      });
    }

    if (!user.is_active) {
      return sendJSON(res, { success: false, message: 'Account disabled' }, 403);
    }

    const token = makeToken();
    const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await UserToken.create({
      user_id: user._id,
      token,
      remember: true,
      ip: req.ip,
      user_agent: req.headers['user-agent'],
      expires_at: expires,
    });

    return sendJSON(res, {
      success: true,
      token,
      user: user.toPublic(),
    });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Google login failed' }, 500);
  }
}

module.exports = { login };
