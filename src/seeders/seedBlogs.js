const Blog = require('../models/Blog');
const blogsData = require('./data/blogs.data');

async function seedBlogs() {
  for (const b of blogsData) {
    await Blog.findOneAndUpdate(
      { slug: b.slug },
      { $set: b },
      { upsert: true, new: true }
    );
  }
  console.log(`  ✔ Blogs seeded: ${blogsData.length}`);
}

module.exports = seedBlogs;
