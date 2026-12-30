# Music4U Backend – Node.js + MongoDB

Converted from the original PHP + MySQL backend.

## Features

- Same API surface using `?q=route.name` query parameter (drop-in compatible with existing frontend)
- JWT-style bearer tokens stored in MongoDB (`UserToken` collection)
- Auth: register / login / Google / me / logout / forgot & reset password
- Admin CRUD: Songs (with file upload), YouTube Songs, Albums, Genres, Categories/Sub-categories, Users, Blogs, Home Sections, Stats
- User: Recent plays, resume progress, Playlists (songs + YouTube videos)
- File uploads for song images, audio files, album covers, blog images
- CORS configured for local Vite frontend

## Requirements

- Node.js >= 18
- MongoDB >= 6 (local or Atlas)

## Quick Start

```bash
cd music4u-node-backend
cp .env.example .env
# edit .env – set MONGODB_URI and ADMIN_API_KEY

npm install
npm start
# or
npm run dev
```

Server runs on `http://localhost:3000` by default.

## API Examples

```bash
# Register
curl -X POST 'http://localhost:3000/?q=auth.register' \
  -H 'Content-Type: application/json' \
  -d '{"name":"Test","email":"test@example.com","password":"password123"}'

# Login
curl -X POST 'http://localhost:3000/?q=auth.login' \
  -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"password123"}'

# Me
curl 'http://localhost:3000/?q=auth.me' \
  -H 'Authorization: Bearer YOUR_TOKEN'

# List YouTube songs (admin)
curl 'http://localhost:3000/?q=admin.yt_songs.list' \
  -H 'X-Admin-Auth: Shiv@1234'

# Home sections (public)
curl 'http://localhost:3000/?q=music.home.sections'
```

## Environment Variables

| Variable | Description |
|----------|-------------|
| `PORT` | Server port (default 3000) |
| `MONGODB_URI` | MongoDB connection string |
| `APP_URL` | Frontend URL (CORS + password reset links) |
| `ADMIN_API_KEY` | Value expected in `X-Admin-Auth` header |
| `APP_ENV` | `local` / `production` |

## Project Structure

```
src/
  config/db.js
  models/          # Mongoose schemas
  controllers/     # admin / auth / user
  helpers/         # response, auth, upload
  routes/api.js    # ?q= dispatcher
  server.js
uploads/           # songs_img, music_files, album_img, blogs_img, ...
```

## Notes / Differences from PHP

- Primary keys are MongoDB ObjectIds (returned as `id` in responses for compatibility)
- Password hashing uses bcryptjs
- Tokens are random hex strings stored in `UserToken` collection (same concept as `tbl_user_tokens`)
- Admin auth is still permissive (matches original no-op) but also accepts `X-Admin-Auth`
- File paths remain relative (`uploads/...`) so existing frontend can keep using the same base URL pattern
- Large media files from the original PHP zip were intentionally omitted; re-upload media via the admin endpoints if needed

## Migration Tip

If you have existing MySQL data you can write a one-time script that reads rows and inserts into the corresponding Mongoose models. Schema mapping is straightforward (table names → collection names).
