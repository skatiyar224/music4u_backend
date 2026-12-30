const mongoose = require('mongoose');

const musicSubCategorySchema = new mongoose.Schema(
  {
    category_id: { type: mongoose.Schema.Types.ObjectId, ref: 'MusicCategory', required: true, index: true },
    name: { type: String, required: true, trim: true },
    is_active: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);

module.exports = mongoose.model('MusicSubCategory', musicSubCategorySchema);
