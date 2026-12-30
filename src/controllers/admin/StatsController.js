const User = require('../../models/User');
const Song = require('../../models/Song');
const YoutubeSong = require('../../models/YoutubeSong');
const Album = require('../../models/Album');
const Genre = require('../../models/Genre');
const Playlist = require('../../models/Playlist');
const Blog = require('../../models/Blog');
const { sendJSON } = require('../../helpers/response');

async function dashboard(req, res) {
  try {
    const [users, songs, ytSongs, albums, genres, playlists, blogs] = await Promise.all([
      User.countDocuments(),
      Song.countDocuments(),
      YoutubeSong.countDocuments(),
      Album.countDocuments(),
      Genre.countDocuments(),
      Playlist.countDocuments(),
      Blog.countDocuments(),
    ]);

    return sendJSON(res, {
      success: true,
      total_users: users,
      total_playlists: playlists,
      total_tracks: songs + ytSongs,
      total_audio: songs,
      total_videos: ytSongs,
      data: {
        users,
        songs,
        yt_songs: ytSongs,
        albums,
        genres,
        playlists,
        blogs,
      },
    });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Failed' }, 500);
  }
}

module.exports = { dashboard };
