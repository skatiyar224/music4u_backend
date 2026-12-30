require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');

const MusicCategory = require('../models/MusicCategory');
const MusicSubCategory = require('../models/MusicSubCategory');
const Genre = require('../models/Genre');
const Album = require('../models/Album');
const Song = require('../models/Song');
const YoutubeSong = require('../models/YoutubeSong');
const HomeSection = require('../models/HomeSection');
const Playlist = require('../models/Playlist');
const Blog = require('../models/Blog');
const UserLike = require('../models/UserLike');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const UserSubscription = require('../models/UserSubscription');
const AdCampaign = require('../models/AdCampaign');
const PlayTransition = require('../models/PlayTransition');
const ProcessingJob = require('../models/ProcessingJob');
const { UserRecentPlay, UserPlayProgress, UserYtRecentPlay, UserYtPlayProgress } = require('../models/UserPlay');

const seedUsers = require('./seedUsers');
const seedCatalog = require('./seedCatalog');
const seedSections = require('./seedSections');
const seedPlaylistsAndInteractions = require('./seedPlaylistsAndInteractions');
const seedBlogs = require('./seedBlogs');
const seedPlansAndAds = require('./seedPlansAndAds');
const { runPipelineJob } = require('../services/processingService');

async function main() {
  const isFresh = process.argv.includes('--fresh');
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const only = onlyArg ? onlyArg.split('=')[1] : null;

  await connectDB();
  console.log('🚀 Starting Music4U Enterprise Dual-Platform Seeder...');

  if (isFresh && !only) {
    console.log('🧹 --fresh flag detected: clearing demo collections...');
    await Promise.all([
      MusicCategory.deleteMany({}),
      MusicSubCategory.deleteMany({}),
      Genre.deleteMany({}),
      Album.deleteMany({}),
      Song.deleteMany({}),
      YoutubeSong.deleteMany({}),
      HomeSection.deleteMany({}),
      Playlist.deleteMany({}),
      Blog.deleteMany({}),
      UserLike.deleteMany({}),
      SubscriptionPlan.deleteMany({}),
      UserSubscription.deleteMany({}),
      AdCampaign.deleteMany({}),
      PlayTransition.deleteMany({}),
      ProcessingJob.deleteMany({}),
      UserRecentPlay.deleteMany({}),
      UserPlayProgress.deleteMany({}),
      UserYtRecentPlay.deleteMany({}),
      UserYtPlayProgress.deleteMany({}),
    ]);
  }

  if (only === 'users') {
    await seedUsers();
  } else if (only === 'sections') {
    await seedSections();
  } else if (only === 'blogs') {
    await seedBlogs();
  } else {
    const userMap = await seedUsers();
    const catalog = await seedCatalog();
    await seedSections();
    await seedPlaylistsAndInteractions({ userMap, ...catalog });
    await seedPlansAndAds(userMap);
    await seedBlogs();
    const pipe = await runPipelineJob('full_pipeline', 'seeder');
    console.log(`  ✔ Initial Processing Pipeline completed in ${pipe.job.duration_ms}ms (Markov edges + Engagement scores computed)`);
  }

  console.log('\n✅ Music4U Enterprise database seeding completed!');
  console.log('   Free Listener (sees Ads)  -> demo@music4u.in / password123');
  console.log('   Pro Listener (Ad-Free)    -> ananya@music4u.in / password123');
  console.log('   Head Admin (Full RBAC)    -> admin@gmail.com / password123 (or admin123)');
  console.log('   Content Manager           -> content@music4u.in / password123');
  console.log('   Ads & Revenue Manager     -> ads@music4u.in / password123');
  console.log('   Algorithm Engineer        -> algo@music4u.in / password123');
  console.log('   Editorial Manager         -> editor@music4u.in / password123');
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('❌ Seeder failed:', err);
  process.exit(1);
});
