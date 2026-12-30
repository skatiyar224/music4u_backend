const multer = require('multer');
const path = require('path');
const fs = require('fs');

const UPLOAD_ROOT = path.join(__dirname, '../../uploads');

const dirs = {
  songs_img: path.join(UPLOAD_ROOT, 'songs_img'),
  album_img: path.join(UPLOAD_ROOT, 'album_img'),
  playlist_img: path.join(UPLOAD_ROOT, 'playlist_img'),
  profile_img: path.join(UPLOAD_ROOT, 'profile_img'),
  music_files: path.join(UPLOAD_ROOT, 'music_files'),
  blogs_img: path.join(UPLOAD_ROOT, 'blogs_img'),
  ads_audio: path.join(UPLOAD_ROOT, 'ads_audio'),
  ads_video: path.join(UPLOAD_ROOT, 'ads_video'),
  ads_img: path.join(UPLOAD_ROOT, 'ads_img'),
};

Object.values(dirs).forEach((d) => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

function makeStorage(subdir, prefix) {
  return multer.diskStorage({
    destination: (req, file, cb) => cb(null, dirs[subdir]),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const base = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_\-]/g, '_');
      cb(null, `${prefix}${base}_${Date.now()}${ext}`);
    },
  });
}

const imageFilter = (req, file, cb) => {
  cb(null, /\.(jpe?g|png|gif|webp|jfif|avif)$/i.test(file.originalname));
};

const uploadSongFiles = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      if (file.fieldname === 'file') cb(null, dirs.music_files);
      else cb(null, dirs.songs_img);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const base = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_\-]/g, '_');
      const prefix = file.fieldname === 'file' ? 'song_' : 'song_img_';
      cb(null, `${prefix}${base}_${Date.now()}${ext}`);
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024 },
}).fields([
  { name: 'image', maxCount: 1 },
  { name: 'file', maxCount: 1 },
]);

const uploadAdFiles = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      if (file.fieldname === 'audio_file') cb(null, dirs.ads_audio);
      else if (file.fieldname === 'video_file') cb(null, dirs.ads_video);
      else cb(null, dirs.ads_img);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const base = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_\-]/g, '_');
      const prefix = file.fieldname === 'audio_file' ? 'ad_audio_' : file.fieldname === 'video_file' ? 'ad_video_' : 'ad_img_';
      cb(null, `${prefix}${base}_${Date.now()}${ext}`);
    },
  }),
  limits: { fileSize: 80 * 1024 * 1024 },
}).fields([
  { name: 'audio_file', maxCount: 1 },
  { name: 'video_file', maxCount: 1 },
  { name: 'banner_image', maxCount: 1 },
]);

const uploadAlbumImage = multer({
  storage: makeStorage('album_img', 'album_img_'),
  fileFilter: imageFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
}).single('image');

const uploadBlogImage = multer({
  storage: makeStorage('blogs_img', 'blog_'),
  fileFilter: imageFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
}).fields([
  { name: 'image', maxCount: 1 },
  { name: 'featured_image', maxCount: 1 },
]);

function publicPath(subdir, filename) {
  return `uploads/${subdir}/${filename}`;
}

module.exports = {
  uploadSongFiles,
  uploadAdFiles,
  uploadAlbumImage,
  uploadBlogImage,
  publicPath,
  dirs,
  UPLOAD_ROOT,
};
