const crypto = require('crypto');
const UserToken = require('../models/UserToken');
const { sendJSON } = require('./response');
const { hasPermission, isAdminUser } = require('../config/rbac');

function makeToken(len = 32) {
  return crypto.randomBytes(len).toString('hex');
}

function readBearerToken(req) {
  const hdr = req.headers.authorization || req.headers.Authorization;
  if (!hdr) return null;
  if (hdr.toLowerCase().startsWith('bearer ')) return hdr.slice(7).trim();
  return null;
}

async function authUserFromToken(req) {
  if (req._authUser !== undefined) return req._authUser;
  const token = readBearerToken(req);
  if (!token) {
    req._authUser = null;
    return null;
  }

  const tok = await UserToken.findOne({
    token,
    $or: [{ expires_at: null }, { expires_at: { $gt: new Date() } }],
  }).populate('user_id');

  if (!tok || !tok.user_id || !tok.user_id.is_active) {
    req._authUser = null;
    return null;
  }
  req._authUser = tok.user_id;
  return tok.user_id;
}

async function requireUserAuth(req, res) {
  const u = await authUserFromToken(req);
  if (!u) {
    sendJSON(res, { success: false, message: 'Unauthorized' }, 401);
    return null;
  }
  return u;
}

/**
 * RBAC-enforced Admin guard:
 * - If Bearer token is present and belongs to an admin staff user: enforces `requiredPermission`.
 * - If `strict` is true (e.g. Head Admin team management), strictly requires a valid admin Bearer token with that permission.
 * - For public/legacy catalog routes where strict=false, allows `X-Admin-Auth` key fallback.
 */
async function requireAdminAuth(req, res, requiredPermission = null, { strict = false } = {}) {
  const user = await authUserFromToken(req);

  if (user && isAdminUser(user)) {
    if (requiredPermission && !hasPermission(user, requiredPermission)) {
      sendJSON(res, {
        success: false,
        message: `Forbidden: Your role (${user.role}) does not have permission '${requiredPermission}'`,
      }, 403);
      return null;
    }
    req.adminUser = user;
    return user;
  }

  if (strict) {
    sendJSON(res, { success: false, message: 'Admin authentication required for this action' }, 401);
    return null;
  }

  // Fallback for legacy/public read compatibility using X-Admin-Auth header
  const key = req.headers['x-admin-auth'] || req.headers['X-Admin-Auth'];
  if (!process.env.ADMIN_API_KEY || key === process.env.ADMIN_API_KEY) {
    return { role: 'super_admin', permissions: ['*'] };
  }

  sendJSON(res, { success: false, message: 'Unauthorized admin request' }, 401);
  return null;
}

module.exports = {
  makeToken,
  readBearerToken,
  authUserFromToken,
  requireUserAuth,
  requireAdminAuth,
};
