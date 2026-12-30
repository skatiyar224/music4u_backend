const MusicCategory = require('../models/MusicCategory');
const MusicSubCategory = require('../models/MusicSubCategory');
const Genre = require('../models/Genre');
const Album = require('../models/Album');
const Song = require('../models/Song');
const YoutubeSong = require('../models/YoutubeSong');
const AlgorithmConfig = require('../models/AlgorithmConfig');
const { DEFAULT_CONFIG } = require('../models/AlgorithmConfig');

const categoriesData = require('./data/categories.data');
const genresData = require('./data/genres.data');
const albumsData = require('./data/albums.data');
const songsData = require('./data/songs.data');
const videosData = require('./data/videos.data');

async function repairTextIndexes() {
  for (const Model of [Song, YoutubeSong]) {
    try {
      const indexes = await Model.collection.indexes();
      for (const idx of indexes) {
        if (idx.weights && idx.language_override !== 'text_search_language') {
          await Model.collection.dropIndex(idx.name);
        }
      }
    } catch (e) {
      if (e.code !== 26 && e.codeName !== 'NamespaceNotFound') throw e;
    }
    await Model.syncIndexes();
  }
}

async function seedCatalog() {
  // 0. Ensure text indexes don't conflict with `language: "Hindi"`
  await repairTextIndexes();

  // 0b. Ensure default AlgorithmConfig exists
  await AlgorithmConfig.findOneAndUpdate(
    { key: 'default' },
    { $setOnInsert: DEFAULT_CONFIG },
    { upsert: true, new: true }
  );

  // 1. Categories & SubCategories
  const catMap = new Map();
  const subMap = new Map();
  for (const c of categoriesData) {
    const cat = await MusicCategory.findOneAndUpdate(
      { name: c.name },
      { $setOnInsert: { name: c.name, is_active: true } },
      { upsert: true, new: true }
    );
    catMap.set(c.name, cat._id);

    for (const subName of c.subCategories || []) {
      const sub = await MusicSubCategory.findOneAndUpdate(
        { category_id: cat._id, name: subName },
        { $setOnInsert: { category_id: cat._id, name: subName, is_active: true } },
        { upsert: true, new: true }
      );
      subMap.set(`${c.name}::${subName}`, sub._id);
    }
  }

  // 2. Genres
  const genreMap = new Map();
  for (const g of genresData) {
    const doc = await Genre.findOneAndUpdate(
      { name: g.name },
      {
        $set: {
          slug: g.slug,
          description: g.description,
          color1: g.color1,
          color2: g.color2,
          is_active: true,
        },
      },
      { upsert: true, new: true }
    );
    genreMap.set(g.slug, doc);
  }

  // 3. Audio Songs
  const songByName = new Map();
  const genreSongBuckets = new Map();
  for (const s of songsData) {
    const genreDoc = genreMap.get(s.genreSlug) || null;
    const doc = await Song.findOneAndUpdate(
      { name: s.name, artist: s.artist },
      {
        $set: {
          name: s.name,
          artist: s.artist,
          description: s.description,
          duration_seconds: s.duration_seconds,
          image_path: s.image_path,
          file_path: s.file_path,
          category_id: catMap.get(s.category) || null,
          sub_category_id: subMap.get(`${s.category}::${s.subCategory}`) || null,
          genre_id: genreDoc?._id || null,
          year: s.year,
          language: s.language,
          origin: s.origin,
          country: s.country,
          mood: s.mood,
          bpm: s.bpm ?? 110,
          energy: s.energy ?? 0.65,
          valence: s.valence ?? 0.6,
          acousticness: s.acousticness ?? 0.3,
          tags: s.tags || [],
          keywords: s.keywords,
          type: 'audio',
          play_count: s.play_count || 100,
          like_count: s.like_count || 20,
          avg_completion: s.avg_completion || 0.85,
          is_active: true,
        },
      },
      { upsert: true, new: true }
    );
    songByName.set(s.name, doc);
    if (s.genreSlug) {
      if (!genreSongBuckets.has(s.genreSlug)) genreSongBuckets.set(s.genreSlug, []);
      genreSongBuckets.get(s.genreSlug).push(doc._id);
    }
  }

  // 4. YouTube Videos
  const videoByYtId = new Map();
  const genreVideoBuckets = new Map();
  for (const v of videosData) {
    const doc = await YoutubeSong.findOneAndUpdate(
      { youtube_video_id: v.youtube_video_id },
      {
        $set: {
          name: v.name,
          artist: v.artist,
          channel_name: v.channel_name || v.artist,
          description: v.description,
          youtube_video_id: v.youtube_video_id,
          thumb_url: `https://img.youtube.com/vi/${v.youtube_video_id}/hqdefault.jpg`,
          video_type: v.video_type || 'music_video',
          duration_seconds: v.duration_seconds,
          category_id: catMap.get(v.category) || null,
          sub_category_id: subMap.get(`${v.category}::${v.subCategory}`) || null,
          year: v.year,
          language: v.language,
          origin: v.origin,
          country: v.country,
          mood: v.mood,
          tags: v.tags || [],
          keywords: v.keywords,
          type: v.video_type || 'music_video',
          play_count: v.play_count || 200,
          like_count: v.like_count || 50,
          avg_completion: v.avg_completion || 0.8,
          is_active: true,
          is_available: true,
        },
      },
      { upsert: true, new: true }
    );
    videoByYtId.set(v.youtube_video_id, doc);
    if (v.genreSlug) {
      if (!genreVideoBuckets.has(v.genreSlug)) genreVideoBuckets.set(v.genreSlug, []);
      genreVideoBuckets.get(v.genreSlug).push(doc._id);
    }
  }

  // Attach songs & videos to Genres
  for (const [slug, doc] of genreMap.entries()) {
    doc.song_ids = genreSongBuckets.get(slug) || [];
    doc.yt_video_ids = genreVideoBuckets.get(slug) || [];
    await doc.save();
  }

  // 5. Albums
  const albums = [];
  for (const a of albumsData) {
    const songIds = (a.songNames || []).map((n) => songByName.get(n)?._id).filter(Boolean);
    const ytIds = (a.videoIds || []).map((yt) => videoByYtId.get(yt)?._id).filter(Boolean);
    const doc = await Album.findOneAndUpdate(
      { name: a.name },
      {
        $set: {
          name: a.name,
          slug: a.slug,
          description: a.description,
          image_path: a.image_path,
          platform: a.platform || 'audio',
          song_ids: songIds,
          yt_video_ids: ytIds,
          is_active: true,
        },
      },
      { upsert: true, new: true }
    );
    albums.push(doc);
  }

  console.log(`  ✔ Categories: ${catMap.size}, SubCategories: ${subMap.size}, Genres: ${genreMap.size}`);
  console.log(`  ✔ Audio Songs: ${songByName.size}, YouTube Videos: ${videoByYtId.size}, Albums: ${albums.length}`);
  return { catMap, subMap, genreMap, songByName, videoByYtId, albums };
}

module.exports = seedCatalog;
