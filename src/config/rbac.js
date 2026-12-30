const PERMISSIONS = {
  VIEW_DASHBOARD: 'view_dashboard',
  MANAGE_CONTENT: 'manage_content',       // Songs, YT Videos, Albums, Genres, Categories, Playlists, Bulk Import
  MANAGE_SECTIONS: 'manage_sections',     // Home Sections & Rules
  MANAGE_ALGORITHMS: 'manage_algorithms', // Algorithm Studio, Simulator, A/B Compare, Background Processing Jobs
  MANAGE_ADS: 'manage_ads',               // Upload & Manage Audio/Video Ads & Ad Frequency
  MANAGE_PLANS: 'manage_plans',           // Subscription Packages, Pricing & Revenue
  MANAGE_BLOGS: 'manage_blogs',           // Blog Master
  MANAGE_USERS: 'manage_users',           // Listener Users List
  MANAGE_TEAM: 'manage_team',             // Head Admin ONLY: Add/Edit/Delete Admin Staff & Assign Roles
};

const ALL_PERMISSIONS = Object.values(PERMISSIONS);

const ROLES = {
  super_admin: {
    key: 'super_admin',
    label: 'Head Admin (Super Admin)',
    description: 'Full unrestricted control over platform, algorithms, ads, revenue, and admin team.',
    color: 'rose',
    permissions: ['*', ...ALL_PERMISSIONS],
  },
  content_manager: {
    key: 'content_manager',
    label: 'Content Manager',
    description: 'Manages Audio Songs, YouTube Videos, Albums, Genres, Categories, Playlists & Bulk Import.',
    color: 'sky',
    permissions: [
      PERMISSIONS.VIEW_DASHBOARD,
      PERMISSIONS.MANAGE_CONTENT,
      PERMISSIONS.MANAGE_SECTIONS,
    ],
  },
  ad_manager: {
    key: 'ad_manager',
    label: 'Ads & Monetization Manager',
    description: 'Uploads & manages Audio/Video Ad Campaigns, Ad Frequency, Subscription Packages & Revenue.',
    color: 'amber',
    permissions: [
      PERMISSIONS.VIEW_DASHBOARD,
      PERMISSIONS.MANAGE_ADS,
      PERMISSIONS.MANAGE_PLANS,
    ],
  },
  algorithm_engineer: {
    key: 'algorithm_engineer',
    label: 'Algorithm Engineer',
    description: 'Tunes Recommendation Algorithms, A/B Simulators, Rule Engine Sections & Background Processing.',
    color: 'emerald',
    permissions: [
      PERMISSIONS.VIEW_DASHBOARD,
      PERMISSIONS.MANAGE_ALGORITHMS,
      PERMISSIONS.MANAGE_SECTIONS,
    ],
  },
  editor: {
    key: 'editor',
    label: 'Editorial & Community Manager',
    description: 'Manages Blogs, Curated Sections, and views Listener Directory & Analytics.',
    color: 'purple',
    permissions: [
      PERMISSIONS.VIEW_DASHBOARD,
      PERMISSIONS.MANAGE_BLOGS,
      PERMISSIONS.MANAGE_SECTIONS,
      PERMISSIONS.MANAGE_USERS,
    ],
  },
  user: {
    key: 'user',
    label: 'Listener',
    description: 'Standard platform user (no admin console access).',
    color: 'slate',
    permissions: [],
  },
};

const ADMIN_ROLE_KEYS = ['super_admin', 'admin', 'content_manager', 'ad_manager', 'algorithm_engineer', 'editor'];

function normalizeRole(role) {
  if (role === 'admin') return 'super_admin';
  return ROLES[role] ? role : 'user';
}

function getEffectivePermissions(user) {
  if (!user) return [];
  const roleKey = normalizeRole(user.role);
  const roleDef = ROLES[roleKey] || ROLES.user;
  const set = new Set(roleDef.permissions || []);
  if (Array.isArray(user.permissions)) {
    user.permissions.forEach((p) => p && set.add(p));
  }
  return Array.from(set);
}

function hasPermission(user, perm) {
  if (!user) return false;
  const perms = getEffectivePermissions(user);
  return perms.includes('*') || perms.includes(perm);
}

function isAdminUser(user) {
  return Boolean(user && ADMIN_ROLE_KEYS.includes(user.role));
}

module.exports = {
  PERMISSIONS,
  ALL_PERMISSIONS,
  ROLES,
  ADMIN_ROLE_KEYS,
  normalizeRole,
  getEffectivePermissions,
  hasPermission,
  isAdminUser,
};
