const bcrypt = require('bcryptjs');
const User = require('../../models/User');
const { ROLES, PERMISSIONS, ADMIN_ROLE_KEYS, normalizeRole } = require('../../config/rbac');
const { sendJSON } = require('../../helpers/response');

async function listRoles(req, res) {
  const roles = Object.values(ROLES).filter((r) => r.key !== 'user');
  return sendJSON(res, { success: true, roles, permissions: PERMISSIONS });
}

async function listStaff(req, res) {
  try {
    const staff = await User.find({ role: { $in: ADMIN_ROLE_KEYS } }).sort({ created_at: -1 });
    const data = staff.map((u) => u.toPublic());
    return sendJSON(res, { success: true, staff: data, data, roles: Object.values(ROLES).filter((r) => r.key !== 'user') });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed to load admin team' }, 500);
  }
}

async function createStaff(req, res) {
  try {
    const body = req.body || {};
    const name = (body.name || '').trim();
    const email = (body.email || '').toLowerCase().trim();
    const password = body.password || '';
    const role = normalizeRole(body.role || 'editor');
    const department = (body.department || '').trim() || null;
    const permissions = Array.isArray(body.permissions) ? body.permissions : [];

    if (!name || !email || !password) {
      return sendJSON(res, { success: false, message: 'name, email, and password are required' }, 422);
    }
    if (password.length < 6) {
      return sendJSON(res, { success: false, message: 'Password must be at least 6 characters' }, 422);
    }
    if (!ADMIN_ROLE_KEYS.includes(role)) {
      return sendJSON(res, { success: false, message: 'Invalid admin role' }, 422);
    }

    const exists = await User.findOne({ email });
    if (exists) {
      return sendJSON(res, { success: false, message: 'Email already registered' }, 409);
    }

    const hash = await bcrypt.hash(password, 10);
    const created = await User.create({
      name,
      email,
      password_hash: hash,
      role,
      permissions,
      department,
      auth_provider: 'manual',
      is_active: body.is_active !== false,
      created_by: req.adminUser?._id || null,
      plan_slug: 'pro',
    });

    return sendJSON(res, { success: true, staff: created.toPublic(), data: created.toPublic() });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed to create staff member' }, 500);
  }
}

async function updateStaff(req, res) {
  try {
    const body = req.body || {};
    const id = body.id || req.query.id;
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);

    const user = await User.findById(id);
    if (!user) return sendJSON(res, { success: false, message: 'Staff member not found' }, 404);

    if (body.name !== undefined) user.name = String(body.name).trim() || user.name;
    if (body.role !== undefined && ADMIN_ROLE_KEYS.includes(body.role)) {
      user.role = normalizeRole(body.role);
    }
    if (body.department !== undefined) user.department = String(body.department).trim() || null;
    if (Array.isArray(body.permissions)) user.permissions = body.permissions;
    if (body.is_active !== undefined) user.is_active = Boolean(body.is_active);
    if (body.password && String(body.password).length >= 6) {
      user.password_hash = await bcrypt.hash(body.password, 10);
    }

    await user.save();
    return sendJSON(res, { success: true, staff: user.toPublic(), data: user.toPublic() });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Update failed' }, 500);
  }
}

async function deleteStaff(req, res) {
  try {
    const id = req.body?.id || req.query?.id;
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    if (req.adminUser && String(req.adminUser._id) === String(id)) {
      return sendJSON(res, { success: false, message: 'You cannot delete your own Head Admin account' }, 400);
    }
    await User.findByIdAndDelete(id);
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Delete failed' }, 500);
  }
}

module.exports = { listRoles, listStaff, createStaff, updateStaff, deleteStaff };
