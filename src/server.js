require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const multer = require('multer');
const connectDB = require('./config/db');
const apiRouter = require('./routes/api');
const errorHandler = require('./middleware/errorHandler');

const app = express();
const PORT = process.env.PORT || 3000;

const allowed = [
  process.env.APP_URL || 'http://localhost:5173',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
];

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowed.includes(origin) || process.env.APP_ENV === 'local') {
        return cb(null, true);
      }
      return cb(null, allowed[0]);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Admin-Auth'],
  })
);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Parse field-only multipart/form-data without consuming file upload routes
const formDataParser = multer().none();
const FILE_UPLOAD_ROUTES = new Set([
  'admin.song.create',
  'admin.song.update',
  'admin.album.create',
  'admin.album.update',
  'admin.blog.create',
  'admin.blog.update',
  'admin.ad.create',
  'admin.ad.update',
]);

app.use((req, res, next) => {
  const ct = req.headers['content-type'] || '';
  if (ct.includes('multipart/form-data')) {
    const q = req.query?.q || '';
    if (FILE_UPLOAD_ROUTES.has(q)) return next();
    return formDataParser(req, res, next);
  }
  next();
});

app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

app.get('/health', (req, res) => res.json({ ok: true, service: 'music4u-dual-platform-node' }));

app.use('/', apiRouter);
app.use(errorHandler);

connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`Music4U Dual-Platform Node backend running on http://localhost:${PORT}`);
  });
});
