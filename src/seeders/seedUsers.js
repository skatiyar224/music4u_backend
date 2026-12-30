const bcrypt = require('bcryptjs');
const User = require('../models/User');
const usersData = require('./data/users.data');

async function seedUsers() {
  const userMap = new Map();
  for (const u of usersData) {
    const hash = await bcrypt.hash(u.password, 10);
    const doc = await User.findOneAndUpdate(
      { email: u.email.toLowerCase() },
      {
        $set: {
          name: u.name,
          role: u.role || 'user',
          department: u.department || null,
          plan_slug: u.plan_slug || 'free',
          is_active: u.is_active !== false,
        },
        $setOnInsert: {
          email: u.email.toLowerCase(),
          phone: u.phone || null,
          gender: u.gender || '',
          password_hash: hash,
          auth_provider: 'manual',
        },
      },
      { upsert: true, new: true }
    );
    userMap.set(u.email.toLowerCase(), doc);
  }
  console.log(`  ✔ Users & RBAC Staff seeded: ${userMap.size}`);
  return userMap;
}

module.exports = seedUsers;
