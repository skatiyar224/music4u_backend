/**
 * Extract 11-character YouTube Video ID from any URL format or raw ID.
 * Supports: watch?v=, youtu.be/, /embed/, /shorts/, /live/, /v/, raw ID.
 */
function extractYoutubeId(input) {
  if (!input) return null;
  const raw = String(input).trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;

  const patterns = [
    /youtu\.be\/([a-zA-Z0-9_-]{11})/i,
    /[?&]v=([a-zA-Z0-9_-]{11})/i,
    /\/embed\/([a-zA-Z0-9_-]{11})/i,
    /\/shorts\/([a-zA-Z0-9_-]{11})/i,
    /\/live\/([a-zA-Z0-9_-]{11})/i,
    /\/v\/([a-zA-Z0-9_-]{11})/i,
  ];

  for (const re of patterns) {
    const m = raw.match(re);
    if (m && m[1]) return m[1];
  }

  // Fallback for non-standard short IDs (>= 6 chars) if passed directly without URL
  if (/^[a-zA-Z0-9_-]{6,20}$/.test(raw)) return raw;
  return null;
}

function getYoutubeThumb(videoId, quality = 'hqdefault') {
  return videoId ? `https://img.youtube.com/vi/${videoId}/${quality}.jpg` : null;
}

module.exports = { extractYoutubeId, getYoutubeThumb };
