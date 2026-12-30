const bcrypt = require('bcryptjs');
const User = require('../../models/User');
const UserToken = require('../../models/UserToken');
const PasswordReset = require('../../models/PasswordReset');
const { sendJSON } = require('../../helpers/response');
const { makeToken, authUserFromToken, readBearerToken } = require('../../helpers/auth');
const { isAdminUser } = require('../../config/rbac');

async function register(req, res) {
  try {
    const body = req.body || {};
    const name = (body.name || '').trim();
    const email = (body.email || '').toLowerCase().trim();
    const password = body.password || '';
    const phone = body.phone || null;
    const gender = body.gender || '';

    if (!name || !email || !password) {
      return sendJSON(res, { success: false, message: 'Name, email and password required' }, 422);
    }
    if (password.length < 8) {
      return sendJSON(res, { success: false, message: 'Password must be at least 8 characters' }, 422);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendJSON(res, { success: false, message: 'Invalid email' }, 422);
    }

    const exists = await User.findOne({ email });
    if (exists) {
      return sendJSON(res, { success: false, message: 'Email already registered' }, 409);
    }

    const hash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name,
      email,
      phone,
      gender,
      password_hash: hash,
      auth_provider: 'manual',
      is_active: true,
    });

    const token = makeToken();
    const expires = body.remember
      ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      : new Date(Date.now() + 24 * 60 * 60 * 1000);

    await UserToken.create({
      user_id: user._id,
      token,
      remember: !!body.remember,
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
    return sendJSON(res, { success: false, message: 'Registration failed' }, 500);
  }
}

async function login(req, res) {
  try {
    const body = req.body || {};
    const email = (body.email || '').toLowerCase().trim();
    const password = body.password || '';

    if (!email || !password) {
      return sendJSON(res, { success: false, message: 'Email and password required' }, 422);
    }

    const user = await User.findOne({ email });
    if (!user || !user.is_active) {
      return sendJSON(res, { success: false, message: 'Invalid credentials' }, 401);
    }
    if (!user.password_hash) {
      return sendJSON(res, { success: false, message: 'Please login with Google or set a password' }, 401);
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      return sendJSON(res, { success: false, message: 'Invalid credentials' }, 401);
    }

    const token = makeToken();
    const expires = body.remember
      ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      : new Date(Date.now() + 24 * 60 * 60 * 1000);

    await UserToken.create({
      user_id: user._id,
      token,
      remember: !!body.remember,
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
    return sendJSON(res, { success: false, message: 'Login failed' }, 500);
  }
}

async function me(req, res) {
  const user = await authUserFromToken(req);
  if (!user) return sendJSON(res, { success: false, message: 'Unauthorized' }, 401);
  return sendJSON(res, { success: true, user: user.toPublic() });
}

async function logout(req, res) {
  const token = readBearerToken(req);
  if (token) {
    await UserToken.deleteOne({ token });
  }
  return sendJSON(res, { success: true });
}

async function checkAvailability(req, res) {
  const body = req.body || {};
  const email = (body.email || '').toLowerCase().trim();
  if (!email) return sendJSON(res, { success: false, message: 'Email required' }, 422);
  const exists = await User.findOne({ email });
  return sendJSON(res, { success: true, available: !exists });
}

async function setPassword(req, res) {
  try {
    const user = await authUserFromToken(req);
    if (!user) return sendJSON(res, { success: false, message: 'Unauthorized' }, 401);

    const body = req.body || {};
    const password = body.password || '';
    if (password.length < 8) {
      return sendJSON(res, { success: false, message: 'Password must be at least 8 characters long' }, 422);
    }

    user.password_hash = await bcrypt.hash(password, 10);
    await user.save();
    return sendJSON(res, { success: true });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function forgotPassword(req, res) {
  const body = req.body || {};
  const email = (body.email || '').toLowerCase().trim();
  const generic = {
    success: true,
    message: 'If this email is registered, a reset link has been sent.',
  };

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return sendJSON(res, generic);
  }

  const user = await User.findOne({ email });
  if (!user || (user.auth_provider === 'google' && !user.password_hash)) {
    return sendJSON(res, generic);
  }

  const token = makeToken();
  const expires = new Date(Date.now() + 30 * 60 * 1000);

  await PasswordReset.create({
    user_id: user._id,
    token,
    expires_at: expires,
  });

  // In production integrate a real mailer. For now log the link.
  const resetLink = `${process.env.APP_URL || 'http://localhost:5173'}/reset-password?token=${token}`;
  console.log('[Password Reset]', email, resetLink);

  return sendJSON(res, generic);
}

async function resetPassword(req, res) {
  try {
    const body = req.body || {};
    const token = body.token || '';
    const password = body.password || '';

    if (password.length < 8) {
      return sendJSON(res, { success: false, message: 'Password too short' }, 422);
    }

    const row = await PasswordReset.findOne({
      token,
      used: false,
      expires_at: { $gt: new Date() },
    });
    if (!row) {
      return sendJSON(res, { success: false, message: 'Invalid or expired link' }, 400);
    }

    const user = await User.findById(row.user_id);
    if (!user) {
      return sendJSON(res, { success: false, message: 'User not found' }, 400);
    }

    user.password_hash = await bcrypt.hash(password, 10);
    await user.save();
    row.used = true;
    await row.save();

    return sendJSON(res, { success: true });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Reset failed' }, 500);
  }
}


async function adminLogin(req, res) {
  try {
    const body = req.body || {};
    const email = (body.email || '').toLowerCase().trim();
    const password = body.password || '';

    if (!email || !password) {
      return sendJSON(res, { success: false, message: 'Email and password required' }, 422);
    }

    const user = await User.findOne({ email });
    if (!user || !user.is_active) {
      return sendJSON(res, { success: false, message: 'Invalid admin credentials' }, 401);
    }
    if (!isAdminUser(user)) {
      return sendJSON(res, { success: false, message: 'Access denied: this account does not have admin privileges' }, 403);
    }

    let ok = false;
    if (user.password_hash) {
      ok = await bcrypt.compare(password, user.password_hash);
    }
    // Convenience compatibility for default legacy password admin123 on head admin
    if (!ok && email === 'admin@gmail.com' && password === 'admin123') {
      ok = true;
    }

    if (!ok) {
      return sendJSON(res, { success: false, message: 'Invalid admin credentials' }, 401);
    }

    const token = makeToken();
    const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await UserToken.create({
      user_id: user._id,
      token,
      remember: true,
      ip: req.ip,
      user_agent: req.headers['user-agent'],
      expires_at: expires,
    });

    const pub = user.toPublic();
    return sendJSON(res, {
      success: true,
      token,
      user: pub,
      permissions: pub.permissions,
    });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Admin login failed' }, 500);
  }
}

module.exports = {
  adminLogin,
  register,
  login,
  me,
  logout,
  checkAvailability,
  setPassword,
  forgotPassword,
  resetPassword,
};
