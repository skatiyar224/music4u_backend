const mongoose = require('mongoose');

const blogSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, index: true },
    short_description: { type: String, default: '' },
    content: { type: String, default: '' },
    keywords: { type: String, default: '' },
    meta_description: { type: String, default: '' },
    image_path: { type: String, default: null },
    is_active: { type: Boolean, default: true },
    author: { type: String, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

module.exports = mongoose.model('Blog', blogSchema);
