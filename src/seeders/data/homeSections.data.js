module.exports = [
  // AUDIO PLATFORM SECTIONS (5)
  {
    title: 'Bollywood & Hindi Anthems',
    slug: 'audio-bollywood-anthems',
    subtitle: 'Smart-ranked Hindi party, Sufi & indie romantic hits',
    icon: 'music', platform: 'audio', content_source: 'audio',
    match_mode: 'all', sort_mode: 'smart', sort_order: 1, item_limit: 12,
    rules: [{ field: 'language', operator: 'IN', value: 'Hindi,Punjabi', weight: 1.5 }],
  },
  {
    title: 'Late Night Lo-Fi & Deep Focus',
    slug: 'audio-lofi-focus',
    subtitle: 'Chill beats, cafe jazz & ambient instrumentals for flow',
    icon: 'sparkles', platform: 'audio', content_source: 'audio',
    match_mode: 'any', sort_mode: 'smart', sort_order: 2, item_limit: 12,
    rules: [
      { field: 'mood', operator: 'IN', value: 'chill,calm', weight: 1.4 },
      { field: 'tags', operator: 'IN', value: 'lofi,focus,sleep', weight: 1.2 },
    ],
  },
  {
    title: 'High-Energy Workout & Phonk',
    slug: 'audio-workout-phonk',
    subtitle: 'Heavy 808 bass & high-BPM tracks (>= 125 BPM)',
    icon: 'flame', platform: 'audio', content_source: 'audio',
    match_mode: 'any', sort_mode: 'trending', sort_order: 3, item_limit: 12,
    rules: [
      { field: 'mood', operator: 'IN', value: 'workout,energetic,party', weight: 1.5 },
      { field: 'bpm', operator: '>=', value: '125', weight: 1.2 },
    ],
  },
  {
    title: 'Acoustic & Romantic Unplugged',
    slug: 'audio-acoustic-romantic',
    subtitle: 'High acousticness melodies & soft evening ballads',
    icon: 'heart', platform: 'audio', content_source: 'audio',
    match_mode: 'any', sort_mode: 'smart', sort_order: 4, item_limit: 12,
    rules: [
      { field: 'mood', operator: '=', value: 'romantic', weight: 1.4 },
      { field: 'acousticness', operator: '>=', value: '0.7', weight: 1.3 },
    ],
  },
  {
    title: 'Trending Audio Right Now',
    slug: 'audio-trending-now',
    subtitle: 'Top-velocity tracks ranked by plays, likes & completion',
    icon: 'star', platform: 'audio', content_source: 'audio',
    match_mode: 'all', sort_mode: 'trending', sort_order: 5, item_limit: 12,
    rules: [],
  },

  // VIDEO PLATFORM SECTIONS (5)
  {
    title: 'Official Music Videos & Live Sessions',
    slug: 'video-music-live',
    subtitle: 'Watch HD music videos, Coke Studio & live studio sets',
    icon: 'youtube', platform: 'video', content_source: 'youtube',
    match_mode: 'all', sort_mode: 'smart', sort_order: 1, item_limit: 12,
    rules: [{ field: 'video_type', operator: 'IN', value: 'music_video,live_session', weight: 1.5 }],
  },
  {
    title: 'Top Podcasts & Deep Conversations',
    slug: 'video-podcasts',
    subtitle: 'Tech, AI, startups, neuroscience & creator interviews',
    icon: 'mic', platform: 'video', content_source: 'youtube',
    match_mode: 'all', sort_mode: 'smart', sort_order: 2, item_limit: 12,
    rules: [{ field: 'video_type', operator: '=', value: 'podcast', weight: 1.5 }],
  },
  {
    title: 'Storytelling & Immersive Tales',
    slug: 'video-storytelling',
    subtitle: 'Mystery, history, audio dramas & late-night Hindi stories',
    icon: 'book', platform: 'video', content_source: 'youtube',
    match_mode: 'all', sort_mode: 'smart', sort_order: 3, item_limit: 12,
    rules: [{ field: 'video_type', operator: '=', value: 'storytelling', weight: 1.5 }],
  },
  {
    title: 'Documentaries, Science & Explainers',
    slug: 'video-docs-edu',
    subtitle: 'Mini-documentaries, music science & tech deep dives',
    icon: 'sparkles', platform: 'video', content_source: 'youtube',
    match_mode: 'all', sort_mode: 'trending', sort_order: 4, item_limit: 12,
    rules: [{ field: 'video_type', operator: 'IN', value: 'documentary,educational', weight: 1.3 }],
  },
  {
    title: 'Comedy & Ambient Unwind',
    slug: 'video-comedy-ambient',
    subtitle: 'Stand-up sets and relaxing 4K ambient visual walks',
    icon: 'star', platform: 'video', content_source: 'youtube',
    match_mode: 'all', sort_mode: 'smart', sort_order: 5, item_limit: 12,
    rules: [{ field: 'video_type', operator: 'IN', value: 'comedy,other', weight: 1.2 }],
  },
];
