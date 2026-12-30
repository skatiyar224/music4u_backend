const bcrypt = require('bcryptjs');
const User = require('../../models/User');
const { sendJSON } = require('../../helpers/response');

async function list(req, res) {
  try {
    const users = await User.find().sort({ _id: -1 }).lean();
    const data = users.map((u) => ({
        id: u._id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        gender: u.gender,
        auth_provider: u.auth_provider,
        is_active: u.is_active,
        role: u.role,
        created_at: u.created_at,
      }));
    return sendJSON(res, { success: true, data, users: data });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function create(req, res) {
  try {
    const body = req.body || {};
    if (!body.name || !body.email) {
      return sendJSON(res, { success: false, message: 'name and email required' }, 422);
    }
    const exists = await User.findOne({ email: body.email.toLowerCase() });
    if (exists) return sendJSON(res, { success: false, message: 'Email exists' }, 409);

    let hash = null;
    if (body.password) hash = await bcrypt.hash(body.password, 10);

    const user = await User.create({
      name: body.name,
      email: body.email.toLowerCase(),
      phone: body.phone || null,
      gender: body.gender || '',
      password_hash: hash,
      auth_provider: 'manual',
      is_active: body.is_active !== undefined ? !!body.is_active : true,
      role: body.role || 'user',
    });

    return sendJSON(res, { success: true, id: user._id, data: user.toPublic() });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Create failed' }, 500);
  }
}

async function update(req, res) {
  try {
    const id = req.body.id || req.query.id;
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    const user = await User.findById(id);
    if (!user) return sendJSON(res, { success: false, message: 'Not found' }, 404);

    if (req.body.name !== undefined) user.name = req.body.name;
    if (req.body.phone !== undefined) user.phone = req.body.phone;
    if (req.body.gender !== undefined) user.gender = req.body.gender;
    if (req.body.is_active !== undefined) user.is_active = !!req.body.is_active;
    if (req.body.role !== undefined) user.role = req.body.role;
    if (req.body.password) user.password_hash = await bcrypt.hash(req.body.password, 10);

    await user.save();
    return sendJSON(res, { success: true, data: user.toPublic() });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Update failed' }, 500);
  }
}

async function remove(req, res) {
  try {
    const id = req.body.id || req.query.id;
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    await User.findByIdAndDelete(id);
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Delete failed' }, 500);
  }
}

module.exports = { list, create, update, remove };
