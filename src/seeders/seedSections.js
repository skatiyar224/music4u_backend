const HomeSection = require('../models/HomeSection');
const sectionsData = require('./data/homeSections.data');

async function seedSections() {
  for (const sec of sectionsData) {
    await HomeSection.findOneAndUpdate(
      { slug: sec.slug },
      {
        $set: {
          title: sec.title,
          slug: sec.slug,
          subtitle: sec.subtitle || '',
          icon: sec.icon || (sec.platform === 'audio' ? 'music' : 'youtube'),
          platform: sec.platform,
          content_source: sec.content_source,
          match_mode: sec.match_mode || 'all',
          sort_mode: sec.sort_mode || 'smart',
          sort_order: sec.sort_order || 0,
          item_limit: sec.item_limit || 12,
          rules: sec.rules || [],
          is_active: true,
        },
      },
      { upsert: true, new: true }
    );
  }
  console.log(`  ✔ Home Sections seeded (Audio & Video isolated): ${sectionsData.length}`);
}

module.exports = seedSections;
