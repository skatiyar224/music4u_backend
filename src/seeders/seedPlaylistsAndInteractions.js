const Playlist = require('../models/Playlist');
const UserLike = require('../models/UserLike');
const { UserRecentPlay, UserYtRecentPlay } = require('../models/UserPlay');
const playlistsData = require('./data/playlists.data');

async function seedPlaylistsAndInteractions({ userMap, songByName, videoByYtId }) {
  let plCount = 0;
  for (const p of playlistsData) {
    const user = userMap.get(p.userEmail.toLowerCase());
    if (!user) continue;

    const songs = (p.songNames || [])
      .map((n, i) => {
        const s = songByName.get(n);
        return s ? { song_id: s._id, position: i + 1 } : null;
      })
      .filter(Boolean);

    const yt_videos = (p.videoIds || [])
      .map((yt, i) => {
        const v = videoByYtId.get(yt);
        return v ? { yt_id: v._id, position: i + 1 } : null;
      })
      .filter(Boolean);

    await Playlist.findOneAndUpdate(
      { user_id: user._id, name: p.name },
      {
        $set: {
          description: p.description,
          platform: p.platform || 'audio',
          is_public: p.is_public !== false,
          songs,
          yt_videos,
        },
      },
      { upsert: true, new: true }
    );
    plCount++;
  }

  // Seed realistic recent plays & likes for demo user so recommendations shine immediately
  const demoUser = userMap.get('demo@music4u.in');
  if (demoUser) {
    const recentAudioNames = ['Afghan Jalebi (Ya Baba)', 'Midnight Rain Lo-Fi', 'Dil Ki Baatein (Acoustic)'];
    for (let i = 0; i < recentAudioNames.length; i++) {
      const s = songByName.get(recentAudioNames[i]);
      if (!s) continue;
      await UserRecentPlay.findOneAndUpdate(
        { user_id: demoUser._id, song_id: s._id },
        {
          $set: {
            last_played_at: new Date(Date.now() - i * 3600000),
            last_position_seconds: 95,
            play_count: 5 - i,
            completion_rate: 0.92,
            skip_count: 0,
          },
        },
        { upsert: true }
      );
      await UserLike.findOneAndUpdate(
        { user_id: demoUser._id, target_type: 'audio', target_id: s._id },
        { $setOnInsert: { user_id: demoUser._id, target_type: 'audio', target_id: s._id } },
        { upsert: true }
      );
    }

    const recentVideoIds = ['BddP6PYo2gs', 'cdiD-9MMpb0', 'M7lc1UVf-VE'];
    for (let i = 0; i < recentVideoIds.length; i++) {
      const v = videoByYtId.get(recentVideoIds[i]);
      if (!v) continue;
      await UserYtRecentPlay.findOneAndUpdate(
        { user_id: demoUser._id, yt_id: v._id },
        {
          $set: {
            last_played_at: new Date(Date.now() - i * 5400000),
            last_position_seconds: 120,
            play_count: 4 - i,
            completion_rate: 0.88,
            skip_count: 0,
          },
        },
        { upsert: true }
      );
      await UserLike.findOneAndUpdate(
        { user_id: demoUser._id, target_type: 'video', target_id: v._id },
        { $setOnInsert: { user_id: demoUser._id, target_type: 'video', target_id: v._id } },
        { upsert: true }
      );
    }
  }

  console.log(`  ✔ Playlists seeded: ${plCount} (+ demo user likes & play history)`);
}

module.exports = seedPlaylistsAndInteractions;
