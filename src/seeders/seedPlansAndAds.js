const SubscriptionPlan = require('../models/SubscriptionPlan');
const UserSubscription = require('../models/UserSubscription');
const AdCampaign = require('../models/AdCampaign');
const User = require('../models/User');
const plansData = require('./data/plans.data');
const adsData = require('./data/ads.data');

async function seedPlansAndAds(userMap) {
  const planMap = new Map();
  for (const p of plansData) {
    const doc = await SubscriptionPlan.findOneAndUpdate(
      { slug: p.slug },
      { $set: p },
      { upsert: true, new: true }
    );
    planMap.set(p.slug, doc);
  }

  // Seed active demo subscriptions for Ananya (Pro) & Kabir (Plus) so Admin Revenue Dashboard has live data
  const demoSubs = [
    { email: 'ananya@music4u.in', slug: 'pro', cycle: 'yearly', amount: 2390, tx: 'M4U-DEMO-PRO-001', method: 'upi' },
    { email: 'kabir@music4u.in', slug: 'plus', cycle: 'monthly', amount: 149, tx: 'M4U-DEMO-PLUS-002', method: 'card' },
  ];

  for (const ds of demoSubs) {
    const u = userMap.get(ds.email);
    const plan = planMap.get(ds.slug);
    if (!u || !plan) continue;
    const expiresAt = new Date(Date.now() + (ds.cycle === 'yearly' ? 365 : 30) * 86400000);
    await UserSubscription.findOneAndUpdate(
      { transaction_id: ds.tx },
      {
        $setOnInsert: {
          user_id: u._id,
          plan_id: plan._id,
          plan_slug: plan.slug,
          plan_name: plan.name,
          billing_cycle: ds.cycle,
          amount_paid: ds.amount,
          currency: 'INR',
          payment_method: ds.method,
          transaction_id: ds.tx,
          status: 'active',
          starts_at: new Date(),
          expires_at: expiresAt,
        },
      },
      { upsert: true }
    );
    await User.findByIdAndUpdate(u._id, { $set: { plan_slug: plan.slug, subscription_expires_at: expiresAt } });
  }

  // Seed Audio & Video Ad Campaigns
  let adCount = 0;
  for (const ad of adsData) {
    await AdCampaign.findOneAndUpdate(
      { title: ad.title, media_type: ad.media_type },
      { $set: ad },
      { upsert: true, new: true }
    );
    adCount++;
  }

  console.log(`  ✔ Plans seeded: ${planMap.size}, Demo Paid Subscribers: ${demoSubs.length}, Ad Campaigns seeded: ${adCount}`);
}

module.exports = seedPlansAndAds;
