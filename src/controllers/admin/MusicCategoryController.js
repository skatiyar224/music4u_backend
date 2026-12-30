const MusicCategory = require('../../models/MusicCategory');
const MusicSubCategory = require('../../models/MusicSubCategory');
const { sendJSON } = require('../../helpers/response');
const { asString, asBool, asId } = require('../../helpers/body');

async function listCategories(req, res) {
  try {
    const items = await MusicCategory.find().sort({ name: 1 }).lean();
    const data = items.map((c) => ({ ...c, id: c._id, is_active: c.is_active ? 1 : 0 }));
    return sendJSON(res, { success: true, data, categories: data });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function createCategory(req, res) {
  try {
    const body = req.body || {};
    const name = asString(body.name);
    if (!name) return sendJSON(res, { success: false, message: 'name required' }, 422);
    const c = await MusicCategory.create({
      name,
      is_active: asBool(body.is_active, true),
    });
    return sendJSON(res, {
      success: true,
      id: c._id,
      data: { ...c.toObject(), id: c._id, is_active: c.is_active ? 1 : 0 },
    });
  } catch (err) {
    return sendJSON(res, {
      success: false,
      message: err.code === 11000 ? 'Already exists' : 'Failed',
    }, 500);
  }
}

async function updateCategory(req, res) {
  try {
    const body = req.body || {};
    const id = asId(body.id || req.query.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    const c = await MusicCategory.findById(id);
    if (!c) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    if (body.name !== undefined) c.name = asString(body.name) || c.name;
    if (body.is_active !== undefined) c.is_active = asBool(body.is_active, c.is_active);
    await c.save();
    return sendJSON(res, {
      success: true,
      data: { ...c.toObject(), id: c._id, is_active: c.is_active ? 1 : 0 },
    });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function deleteCategory(req, res) {
  try {
    const id = asId(req.body?.id || req.query?.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    await MusicCategory.findByIdAndDelete(id);
    await MusicSubCategory.deleteMany({ category_id: id });
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function listSubCategories(req, res) {
  try {
    const categoryId = asId(req.query.category_id || req.query.categoryId);
    const filter = categoryId ? { category_id: categoryId } : {};
    const items = await MusicSubCategory.find(filter).sort({ name: 1 }).lean();
    const data = items.map((s) => ({ ...s, id: s._id, is_active: s.is_active ? 1 : 0 }));
    return sendJSON(res, { success: true, data, sub_categories: data });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function createSubCategory(req, res) {
  try {
    const body = req.body || {};
    const category_id = asId(body.category_id);
    const name = asString(body.name);
    if (!category_id || !name) {
      return sendJSON(res, { success: false, message: 'category_id and name required' }, 422);
    }
    const s = await MusicSubCategory.create({
      category_id,
      name,
      is_active: asBool(body.is_active, true),
    });
    return sendJSON(res, {
      success: true,
      id: s._id,
      data: { ...s.toObject(), id: s._id, is_active: s.is_active ? 1 : 0 },
    });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function updateSubCategory(req, res) {
  try {
    const body = req.body || {};
    const id = asId(body.id || req.query.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    const s = await MusicSubCategory.findById(id);
    if (!s) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    if (body.name !== undefined) s.name = asString(body.name) || s.name;
    if (body.category_id !== undefined) s.category_id = asId(body.category_id) || s.category_id;
    if (body.is_active !== undefined) s.is_active = asBool(body.is_active, s.is_active);
    await s.save();
    return sendJSON(res, {
      success: true,
      data: { ...s.toObject(), id: s._id, is_active: s.is_active ? 1 : 0 },
    });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function deleteSubCategory(req, res) {
  try {
    const id = asId(req.body?.id || req.query?.id);
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    await MusicSubCategory.findByIdAndDelete(id);
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

module.exports = {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  listSubCategories,
  createSubCategory,
  updateSubCategory,
  deleteSubCategory,
};
