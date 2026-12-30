const path = require('path');
const Blog = require('../../models/Blog');
const { sendJSON } = require('../../helpers/response');
const { publicPath } = require('../../helpers/upload');
const { asBool, asString } = require('../../helpers/body');

function slugify(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

function serialize(b) {
  const o = b.toObject ? b.toObject() : { ...b };
  const imgFile = o.image_path ? path.basename(o.image_path) : null;
  return {
    ...o,
    id: String(o._id),
    featured_image: imgFile,
    is_active: o.is_active ? 1 : 0,
  };
}

function extractUploadedBlogFile(req) {
  if (req.file) return req.file;
  if (req.files?.featured_image?.[0]) return req.files.featured_image[0];
  if (req.files?.image?.[0]) return req.files.image[0];
  return null;
}

async function list(req, res) {
  try {
    const isAdmin = req.query.q === 'admin.blogs.list' || !!req.query.admin;
    const filter = isAdmin ? {} : { is_active: true };
    const items = await Blog.find(filter).sort({ _id: -1 }).lean();
    const data = items.map(serialize);
    return sendJSON(res, { success: true, data, blogs: data });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function getBySlug(req, res) {
  try {
    const slug = asString(req.query.slug || req.body?.slug);
    if (!slug) return sendJSON(res, { success: false, message: 'slug required' }, 422);
    const blog = await Blog.findOne({ slug, is_active: true }).lean();
    if (!blog) return sendJSON(res, { success: false, message: 'Not found' }, 404);
    const data = serialize(blog);
    return sendJSON(res, { success: true, blog: data, data });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

async function create(req, res) {
  try {
    const body = req.body || {};
    const title = asString(body.title);
    if (!title) return sendJSON(res, { success: false, message: 'title required' }, 422);

    const file = extractUploadedBlogFile(req);
    const image_path = file ? publicPath('blogs_img', file.filename) : null;
    const slug = asString(body.slug) || slugify(title);

    const blog = await Blog.create({
      title,
      slug,
      short_description: asString(body.short_description) || '',
      content: body.content || '',
      keywords: asString(body.keywords) || '',
      meta_description: asString(body.meta_description) || '',
      image_path,
      is_active: asBool(body.is_active, true),
      author: asString(body.author) || 'Music4U Editorial',
    });

    const data = serialize(blog);
    return sendJSON(res, { success: true, id: String(blog._id), blog: data, data });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: err.code === 11000 ? 'Slug exists' : 'Create failed' }, 500);
  }
}

async function update(req, res) {
  try {
    const id = req.body?.id || req.query?.id;
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    const blog = await Blog.findById(id);
    if (!blog) return sendJSON(res, { success: false, message: 'Not found' }, 404);

    if (req.body.title !== undefined) blog.title = asString(req.body.title) || blog.title;
    if (req.body.slug !== undefined) blog.slug = asString(req.body.slug) || blog.slug;
    if (req.body.short_description !== undefined) blog.short_description = asString(req.body.short_description);
    if (req.body.content !== undefined) blog.content = req.body.content;
    if (req.body.keywords !== undefined) blog.keywords = asString(req.body.keywords);
    if (req.body.meta_description !== undefined) blog.meta_description = asString(req.body.meta_description);
    if (req.body.is_active !== undefined) blog.is_active = asBool(req.body.is_active, blog.is_active);
    if (req.body.author !== undefined) blog.author = asString(req.body.author);

    const file = extractUploadedBlogFile(req);
    if (file) blog.image_path = publicPath('blogs_img', file.filename);

    await blog.save();
    const data = serialize(blog);
    return sendJSON(res, { success: true, blog: data, data });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Update failed' }, 500);
  }
}

async function remove(req, res) {
  try {
    const id = req.body?.id || req.query?.id;
    if (!id) return sendJSON(res, { success: false, message: 'id required' }, 422);
    await Blog.findByIdAndDelete(id);
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Delete failed' }, 500);
  }
}

module.exports = { list, getBySlug, create, update, remove };
