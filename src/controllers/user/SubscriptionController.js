const crypto = require('crypto');
const SubscriptionPlan = require('../../models/SubscriptionPlan');
const UserSubscription = require('../../models/UserSubscription');
const User = require('../../models/User');
const { sendJSON } = require('../../helpers/response');
const { requireUserAuth, authUserFromToken } = require('../../helpers/auth');

const COUPONS = {
  MUSIC50: { type: 'percent', value: 50, label: '50% OFF Launch Offer' },
  WELCOME20: { type: 'percent', value: 20, label: '20% OFF Welcome Discount' },
  FLAT50: { type: 'flat', value: 50, label: '₹50 Instant Discount' },
};

async function listPlans(req, res) {
  try {
    const isAdmin = req.query.q === 'admin.plans.list';
    const filter = isAdmin ? {} : { is_active: true };
    const plans = await SubscriptionPlan.find(filter).sort({ sort_order: 1, monthly_price: 1 }).lean();
    const data = plans.map((p) => ({ ...p, id: String(p._id) }));
    return sendJSON(res, { success: true, plans: data, data });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to load plans' }, 500);
  }
}

async function getMySubscription(req, res) {
  try {
    const user = await authUserFromToken(req);
    if (!user) return sendJSON(res, { success: true, subscription: null, plan_slug: 'free', ad_free: false, history: [] });

    const [activeSub, history] = await Promise.all([
      UserSubscription.findOne({ user_id: user._id, status: 'active', expires_at: { $gt: new Date() } }).sort({ created_at: -1 }).lean(),
      UserSubscription.find({ user_id: user._id }).sort({ created_at: -1 }).limit(10).lean(),
    ]);

    return sendJSON(res, {
      success: true,
      plan_slug: user.isAdFree() ? user.plan_slug : 'free',
      ad_free: user.isAdFree(),
      subscription: activeSub ? { ...activeSub, id: String(activeSub._id) } : null,
      history: history.map((h) => ({ ...h, id: String(h._id) })),
      user: user.toPublic(),
    });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to load subscription' }, 500);
  }
}

async function validateCoupon(req, res) {
  const code = String(req.body?.coupon_code || req.query?.code || '').trim().toUpperCase();
  const c = COUPONS[code];
  if (!c) return sendJSON(res, { success: false, message: 'Invalid coupon code. Try MUSIC50 or WELCOME20' }, 404);
  return sendJSON(res, { success: true, code, ...c });
}

async function checkout(req, res) {
  try {
    const user = await requireUserAuth(req, res);
    if (!user) return;

    const body = req.body || {};
    const planSlug = String(body.plan_slug || '').toLowerCase().trim();
    const billingCycle = body.billing_cycle === 'yearly' ? 'yearly' : 'monthly';
    const paymentMethod = ['upi', 'card', 'netbanking', 'wallet'].includes(body.payment_method) ? body.payment_method : 'upi';
    const couponCode = String(body.coupon_code || '').trim().toUpperCase();

    const plan = await SubscriptionPlan.findOne({ slug: planSlug, is_active: true });
    if (!plan) return sendJSON(res, { success: false, message: 'Selected plan not found' }, 404);

    // Free downgrade
    if (plan.slug === 'free' || (plan.monthly_price === 0 && plan.yearly_price === 0)) {
      await UserSubscription.updateMany({ user_id: user._id, status: 'active' }, { $set: { status: 'cancelled' } });
      user.plan_slug = 'free';
      user.subscription_expires_at = null;
      await user.save();
      return sendJSON(res, {
        success: true,
        message: 'Switched to Free tier',
        user: user.toPublic(),
        subscription: null,
      });
    }

    const baseAmount = billingCycle === 'yearly' ? plan.yearly_price : plan.monthly_price;
    let discountAmount = 0;
    let appliedCoupon = null;

    if (couponCode && COUPONS[couponCode]) {
      const c = COUPONS[couponCode];
      appliedCoupon = couponCode;
      discountAmount = c.type === 'percent' ? Math.round((baseAmount * c.value) / 100) : Math.min(baseAmount, c.value);
    }

    const finalAmount = Math.max(0, baseAmount - discountAmount);
    const days = billingCycle === 'yearly' ? 365 : 30;
    const startsAt = new Date();
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const txId = `M4U-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    // Deactivate prior active subscriptions
    await UserSubscription.updateMany({ user_id: user._id, status: 'active' }, { $set: { status: 'cancelled' } });

    const sub = await UserSubscription.create({
      user_id: user._id,
      plan_id: plan._id,
      plan_slug: plan.slug,
      plan_name: plan.name,
      billing_cycle: billingCycle,
      amount_paid: finalAmount,
      discount_amount: discountAmount,
      coupon_code: appliedCoupon,
      currency: plan.currency || 'INR',
      payment_method: paymentMethod,
      transaction_id: txId,
      status: 'active',
      starts_at: startsAt,
      expires_at: expiresAt,
      auto_renew: true,
    });

    user.plan_slug = plan.slug;
    user.subscription_expires_at = expiresAt;
    await user.save();

    return sendJSON(res, {
      success: true,
      message: `Upgraded to ${plan.name} (${billingCycle})! Ads are now disabled.`,
      subscription: { ...sub.toObject(), id: String(sub._id) },
      user: user.toPublic(),
    });
  } catch (err) {
    console.error(err);
    return sendJSON(res, { success: false, message: 'Checkout failed' }, 500);
  }
}

async function cancelSubscription(req, res) {
  try {
    const user = await requireUserAuth(req, res);
    if (!user) return;
    await UserSubscription.updateMany({ user_id: user._id, status: 'active' }, { $set: { status: 'cancelled', auto_renew: false } });
    user.plan_slug = 'free';
    user.subscription_expires_at = null;
    await user.save();
    return sendJSON(res, { success: true, message: 'Subscription cancelled', user: user.toPublic() });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Cancel failed' }, 500);
  }
}

/* ===== ADMIN PLAN & SUBSCRIPTION MANAGEMENT ===== */
async function adminCreatePlan(req, res) {
  try {
    const b = req.body || {};
    if (!b.name || !b.slug) return sendJSON(res, { success: false, message: 'name and slug required' }, 422);
    const features = Array.isArray(b.features)
      ? b.features
      : String(b.features || '').split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean);

    const plan = await SubscriptionPlan.create({
      name: b.name.trim(),
      slug: b.slug.toLowerCase().trim(),
      tagline: b.tagline || '',
      monthly_price: Number(b.monthly_price) || 0,
      yearly_price: Number(b.yearly_price) || 0,
      currency: b.currency || 'INR',
      features,
      ad_free: Boolean(b.ad_free),
      audio_quality: b.audio_quality || 'high',
      max_skips_per_hour: Number(b.max_skips_per_hour ?? 0),
      offline_enabled: Boolean(b.offline_enabled),
      max_accounts: Number(b.max_accounts) || 1,
      is_popular: Boolean(b.is_popular),
      is_active: b.is_active !== false,
      sort_order: Number(b.sort_order) || 0,
    });
    return sendJSON(res, { success: true, plan: { ...plan.toObject(), id: String(plan._id) } });
  } catch (err) {
    return sendJSON(res, { success: false, message: err.code === 11000 ? 'Slug already exists' : 'Create failed' }, 500);
  }
}

async function adminUpdatePlan(req, res) {
  try {
    const b = req.body || {};
    const id = b.id || req.query.id;
    const plan = await SubscriptionPlan.findById(id);
    if (!plan) return sendJSON(res, { success: false, message: 'Plan not found' }, 404);

    ['name', 'tagline', 'currency', 'audio_quality', 'badge_color'].forEach((k) => {
      if (b[k] !== undefined) plan[k] = b[k];
    });
    ['monthly_price', 'yearly_price', 'max_skips_per_hour', 'max_accounts', 'sort_order'].forEach((k) => {
      if (b[k] !== undefined) plan[k] = Number(b[k]);
    });
    ['ad_free', 'offline_enabled', 'is_popular', 'is_active'].forEach((k) => {
      if (b[k] !== undefined) plan[k] = Boolean(b[k]);
    });
    if (b.features !== undefined) {
      plan.features = Array.isArray(b.features)
        ? b.features
        : String(b.features).split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean);
    }

    await plan.save();
    return sendJSON(res, { success: true, plan: { ...plan.toObject(), id: String(plan._id) } });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Update failed' }, 500);
  }
}

async function adminDeletePlan(req, res) {
  try {
    const id = req.body?.id || req.query?.id;
    await SubscriptionPlan.findByIdAndDelete(id);
    return sendJSON(res, { success: true });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Delete failed' }, 500);
  }
}

async function adminListSubscriptions(req, res) {
  try {
    const subs = await UserSubscription.find({}).populate('user_id', 'name email role plan_slug').sort({ created_at: -1 }).limit(100).lean();
    const totalRevenue = subs.filter((s) => s.status === 'active').reduce((acc, s) => acc + (s.amount_paid || 0), 0);
    const activeCount = subs.filter((s) => s.status === 'active' && new Date(s.expires_at) > new Date()).length;

    return sendJSON(res, {
      success: true,
      total_revenue: totalRevenue,
      active_subscribers: activeCount,
      subscriptions: subs.map((s) => ({
        ...s,
        id: String(s._id),
        user_name: s.user_id?.name || 'User',
        user_email: s.user_id?.email || '',
      })),
    });
  } catch (err) {
    return sendJSON(res, { success: false, message: 'Failed to load subscriptions' }, 500);
  }
}

module.exports = {
  listPlans,
  getMySubscription,
  validateCoupon,
  checkout,
  cancelSubscription,
  adminCreatePlan,
  adminUpdatePlan,
  adminDeletePlan,
  adminListSubscriptions,
};
