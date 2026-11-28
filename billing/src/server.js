const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { MongoClient } = require('mongodb');
const { MongoStore } = require('./mongoStore');
const { recoverStaleImageTasks, cleanupExpiredStagingFiles } = require('./imageService');
const { buildEpaySubmitUrl, verifyEpaySign } = require('./epay');
const { registerImageRoutes } = require('./imageRoutes');
const { registerAdminRoutes } = require('./adminRoutes');
const { registerGatewayRoutes } = require('./gatewayRoutes');
const {
  CODE_TTL_MS,
  RESEND_COOLDOWN_MS,
  MAX_ATTEMPTS,
  normalizeEmail,
  isValidEmail,
  isEmailDomainAllowed,
  generateEmailCode,
  hashEmailCode,
} = require('./emailCodes');
const { getTransporter, buildVerificationMail } = require('./mailer');
const {
  BillingError,
  holdCredits,
  settleHold,
  refundHold,
  redeemCode,
  fulfillOrder,
  mergeUnifiedLedger,
  paginateUnifiedLedger,
  computeUsageSummary,
} = require('./ledger');

const PORT = Number(process.env.BILLING_PORT || 4000);
const MONGO_URI = process.env.MONGO_URI || 'mongodb://mongodb:27017/LibreChat';
const JWT_SECRET = process.env.JWT_SECRET || '';
const ADMIN_KEY = process.env.BILLING_ADMIN_KEY || '';
const WEBHOOK_SECRET = process.env.BILLING_WEBHOOK_SECRET || '';

const DEFAULT_LANDING_PROMPTS = [
  '帮我写一篇吸引眼球的种草文案，主题是极简桌面好物',
  '把下面这段报错日志分析一下，给出排查步骤和修复代码',
  '把我的工作内容整理成条理清晰、突出重点的周报',
  '帮我润色一段英文商务邮件，要求礼貌且专业',
];

const DEFAULT_IMAGE_TEMPLATES = [
  { label: '电商白底图', prompt: '极简高端护肤品玻璃瓶，纯白影棚背景，柔和商业布光，高清质感，8k' },
  { label: '小红书封面', prompt: '治愈系桌面美学，拿铁咖啡与笔记本，温暖午后阳光，胶片色调' },
  { label: '二次元头像', prompt: '精致日系二次元少女半身像，樱花飘落，通透光影，新海诚画风' },
  { label: '3D 科技图标', prompt: '磨砂玻璃质感 3D 立体图标，渐变蓝紫色光效，深色干净背景，Octane 渲染' },
];

const DEFAULT_PLANS = [
  { id: 'pack_small', name: '体验包', priceCny: 9.9, credits: 10000, description: '约 100 次轻量对话或 20 张生图' },
  { id: 'pack_pro', name: '进阶包', priceCny: 29.9, credits: 35000, description: '赠送 16% 积分，适合日常高频使用' },
  { id: 'pack_max', name: '专业包', priceCny: 99, credits: 130000, description: '赠送 30% 积分，支持高清生图工作流' },
];

function createRequireUser(store) {
  return async (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token || !JWT_SECRET) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: '请先登录' });
    }
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      req.userId = String(payload.id || payload.userId || payload.sub || '');
      if (!req.userId) {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: '无效的用户凭证' });
      }
      if (typeof store.isUserDisabled === 'function' && (await store.isUserDisabled(req.userId))) {
        return res.status(403).json({ error: 'USER_DISABLED', message: '账号已被封禁，请联系管理员' });
      }
      return next();
    } catch (err) {
      if (err?.name === 'JsonWebTokenError' || err?.name === 'TokenExpiredError') {
        return res.status(401).json({ error: 'UNAUTHORIZED', message: '登录已过期，请重新登录' });
      }
      return next(err);
    }
  };
}

function createRequireAdmin(store) {
  return async (req, res, next) => {
    const auth = req.headers.authorization || '';
    const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    const key = req.headers['x-admin-key'] || bearer;
    if (ADMIN_KEY && key === ADMIN_KEY) {
      return next();
    }
    if (bearer && JWT_SECRET) {
      try {
        const payload = jwt.verify(bearer, JWT_SECRET);
        const userId = String(payload.id || payload.userId || payload.sub || '');
        if (userId && (await store.isAdminUser(userId))) {
          req.userId = userId;
          return next();
        }
      } catch {
        /* fall through to 403 */
      }
    }
    return res.status(403).json({ error: 'FORBIDDEN', message: '需要管理员权限' });
  };
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function createRateLimiter(maxPerMin = 20) {
  const hits = new Map();
  return (req, res, next) => {
    const key = req.userId || req.ip || 'anon';
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((ts) => now - ts < 60_000);
    if (recent.length >= maxPerMin) {
      return res.status(429).json({ error: 'RATE_LIMITED', message: '操作过于频繁，请稍后再试' });
    }
    recent.push(now);
    hits.set(key, recent);
    return next();
  };
}

async function main() {
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  const db = client.db();
  const DEFAULT_GROUPS = [
    { id: 'default', name: '普通用户', discount: 1.0, dailyFreeCredits: 0, maxConcurrency: 3, storageQuotaMb: 50 },
    { id: 'vip', name: 'VIP 会员', discount: 0.8, dailyFreeCredits: 500, maxConcurrency: 6, storageQuotaMb: 500 },
    { id: 'svip', name: 'SVIP 尊享', discount: 0.6, dailyFreeCredits: 2000, maxConcurrency: 12, storageQuotaMb: 2048 },
  ];

  const store = new MongoStore(db);
  await store.ensureIndexes();
  await Promise.all([
    store.seedPlans(DEFAULT_PLANS),
    store.seedGroups(DEFAULT_GROUPS),
  ]);
  await recoverStaleImageTasks(store);
  cleanupExpiredStagingFiles();
  setInterval(() => cleanupExpiredStagingFiles(), 10 * 60 * 1000).unref();
  const requireAdmin = createRequireAdmin(store);
  const requireUser = createRequireUser(store);

  const app = express();
  app.use(express.json({ limit: '15mb' }));

  const rateLimit = createRateLimiter(30);

  app.get('/billing/health', (_req, res) => {
    res.json({ ok: true, service: 'banchat-billing' });
  });

  // Channel recovery loop: auto-disabled (tripped) channels get probed once a
  // minute; a passing /models probe heals the channel (updateChannelTest clears
  // the breaker and re-enables). Operator-disabled channels are never touched.
  const RECOVERY_INTERVAL_MS = 60_000;
  const recoverTimer = setInterval(async () => {
    try {
      const disabled = await store.listAutoDisabledChannels();
      for (const ch of disabled) {
        try {
          const base = String(ch.baseUrl || '').replace(/\/+$/, '');
          if (!base) continue;
          const probeUrl = base.endsWith('/models') ? base : `${base}/models`;
          const resp = await fetch(probeUrl, {
            headers: ch.apiKey ? { Authorization: `Bearer ${ch.apiKey}` } : {},
            signal: AbortSignal.timeout(6000),
          });
          const latencyMs = Date.now();
          if (resp.ok) {
            await store.updateChannelTest(ch.id, { ok: true, latencyMs, error: '' });
            console.log(`[channel-recovery] Channel "${ch.name}" (${ch.id}) recovered and re-enabled`);
          }
        } catch (err) {
          // Still down — stay tripped until the next probe cycle.
          await store
            .updateChannelTest(ch.id, { ok: false, latencyMs: 0, error: err.message || 'probe failed' })
            .catch(() => {});
        }
      }
    } catch (err) {
      console.error('[channel-recovery] scan failed:', err?.message || err);
    }
  }, RECOVERY_INTERVAL_MS);
  if (typeof recoverTimer.unref === 'function') {
    recoverTimer.unref();
  }

  app.get(
    '/billing/public-config',
    asyncHandler(async (_req, res) => {
      const s = await store.getSettings();
      res.json({
        siteName: s.siteName || 'Banchat',
        announcement: s.announcement || '',
        allowRegistration: Boolean(s.allowRegistration),
        requireInviteCode: s.requireInviteCode !== false,
        requireEmailCode: Boolean(s.requireEmailCode),
        landingPrompts: Array.isArray(s.landingPrompts) && s.landingPrompts.length ? s.landingPrompts : DEFAULT_LANDING_PROMPTS,
        imageTemplates: Array.isArray(s.imageTemplates) && s.imageTemplates.length ? s.imageTemplates : DEFAULT_IMAGE_TEMPLATES,
      });
    }),
  );

  // Registration email verification codes. Public (pre-auth) but heavily
  // rate-limited; the domain whitelist and SMTP config live in admin settings.
  app.post(
    '/billing/auth/email-code',
    rateLimit,
    asyncHandler(async (req, res) => {
      const email = normalizeEmail(req.body?.email);
      if (!isValidEmail(email)) {
        throw new BillingError('INVALID_EMAIL', '请输入有效的邮箱地址');
      }
      const settings = await store.getSettings();
      const domains = Array.isArray(settings.allowedEmailDomains) ? settings.allowedEmailDomains : [];
      if (domains.length > 0 && !isEmailDomainAllowed(email, domains)) {
        throw new BillingError('EMAIL_DOMAIN_NOT_ALLOWED', '该邮箱后缀不在允许注册的范围内');
      }
      const transporter = getTransporter(settings, nodemailer);
      if (!transporter) {
        throw new BillingError('MAIL_NOT_CONFIGURED', '邮件服务未配置，请联系管理员或使用邀请码注册', 503);
      }

      const last = await store.findLastEmailCode(email);
      if (last && Date.now() - new Date(last.createdAt).getTime() < RESEND_COOLDOWN_MS) {
        const waitMs = RESEND_COOLDOWN_MS - (Date.now() - new Date(last.createdAt).getTime());
        throw new BillingError('CODE_COOLDOWN', `发送太频繁，请 ${Math.ceil(waitMs / 1000)} 秒后重试`, 429);
      }

      const code = generateEmailCode();
      const now = new Date();
      await store.createEmailCode({
        email,
        codeHash: hashEmailCode(code, email),
        attempts: 0,
        consumedAt: null,
        expiresAt: new Date(now.getTime() + CODE_TTL_MS),
        createdAt: now,
      });

      const mail = buildVerificationMail({
        smtpFrom: settings.smtp?.from || settings.smtp?.user,
        siteName: settings.siteName,
        email,
        code,
      });
      try {
        await transporter.sendMail(mail);
      } catch (err) {
        console.error('[email-code] send failed:', err?.message || err);
        throw new BillingError('MAIL_SEND_FAILED', '验证码邮件发送失败，请稍后重试', 502);
      }

      res.json({ ok: true, sentTo: email, cooldownMs: RESEND_COOLDOWN_MS, maxAttempts: MAX_ATTEMPTS });
    }),
  );

  // Public model catalog & unit prices: what the wallet pricing tab renders.
  // Only display metadata and credit multipliers — never upstream keys.
  app.get(
    '/billing/pricing',
    asyncHandler(async (_req, res) => {
      const [chatPricing, imageModels, s] = await Promise.all([
        store.listModelPricing(),
        store.listImageModels({ activeOnly: true }),
        store.getSettings(),
      ]);
      res.json({
        chatModels: chatPricing.map((p) => ({
          model: p.model,
          inputMultiplier: Number(p.inputMultiplier ?? 1),
          outputMultiplier: Number(p.outputMultiplier ?? 1),
          fixedCredits: Number(p.fixedCredits ?? 0),
        })),
        imageModels: imageModels.map((m) => ({
          id: m.id,
          name: m.name,
          badge: m.badge,
          description: m.description,
          baseCredits: Number(m.baseCredits || 0),
        })),
        // Membership gating catalog: consumers (e.g. the wallet) can mark which
        // models need an upgraded group.
        premiumModels:
          s.premiumModels && typeof s.premiumModels === 'object' && !Array.isArray(s.premiumModels)
            ? s.premiumModels
            : {},
      });
    }),
  );

  // Per-message credit cost: backed by the transaction LibreChat's balance
  // system records with the reply's messageId.
  app.get(
    '/billing/usage/message/:messageId',
    requireUser,
    asyncHandler(async (req, res) => {
      const tx = await store.findMessageTransaction(req.userId, String(req.params.messageId || ''));
      if (!tx) {
        return res.json({ found: false });
      }
      return res.json({
        found: true,
        model: tx.model || '',
        promptTokens: Number(tx.promptTokens || 0),
        completionTokens: Number(tx.completionTokens || 0),
        tokenCredits: Number(tx.tokenCredits || 0),
      });
    }),
  );

  app.post(
    '/billing/checkin',
    requireUser,
    rateLimit,
    asyncHandler(async (req, res) => {
      const now = new Date();
      const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const group = await store.getUserGroup(req.userId);
      const credits = Math.max(200, Number(group?.dailyFreeCredits || 0));
      const ok = await store.tryDailyCheckin(req.userId, dateKey, credits);
      if (!ok) {
        throw new BillingError('ALREADY_CHECKED_IN', '今天已经签到过了，明天再来吧', 409);
      }
      const balanceAfter = await store.credit(req.userId, credits);
      await store.appendLedger({
        userId: req.userId,
        type: 'grant',
        delta: credits,
        balanceAfter,
        refType: 'checkin',
        refId: dateKey,
        note: `每日签到奖励 (${dateKey})`,
        createdAt: now,
      });
      res.json({ credits, balanceAfter, dateKey });
    }),
  );

  app.get(
    '/billing/referral',
    requireUser,
    asyncHandler(async (req, res) => {
      const [referral, settings] = await Promise.all([
        store.getOrCreateReferral(req.userId),
        store.getSettings(),
      ]);
      res.json({
        referral,
        bonusCredits: Math.max(0, Number(settings?.referralBonusCredits ?? 500)),
        commissionRate: Math.min(0.5, Math.max(0, Number(settings?.referralCommissionRate || 0))),
      });
    }),
  );

  app.post(
    '/billing/referral/claim',
    requireUser,
    rateLimit,
    asyncHandler(async (req, res) => {
      const code = String(req.body?.inviteCode || '').trim().toUpperCase();
      if (!code) {
        throw new BillingError('INVALID_CODE', '请输入有效的邀请码');
      }
      const settings = await store.getSettings();
      const bonusCredits = Math.max(0, Number(settings?.referralBonusCredits ?? 500));
      const claimed = await store.claimReferral(req.userId, code, bonusCredits);
      if (!claimed) {
        throw new BillingError('CLAIM_FAILED', '邀请码无效、不能邀请自己，或已绑定过邀请人', 400);
      }
      const [inviterBal, myBal] = await Promise.all([
        store.credit(claimed.inviterId, claimed.bonusCredits),
        store.credit(req.userId, claimed.bonusCredits),
      ]);
      const now = new Date();
      await Promise.all([
        store.appendLedger({
          userId: claimed.inviterId,
          type: 'grant',
          delta: claimed.bonusCredits,
          balanceAfter: inviterBal,
          refType: 'referral',
          refId: req.userId,
          note: '好友注册邀请奖励',
          createdAt: now,
        }),
        store.appendLedger({
          userId: req.userId,
          type: 'grant',
          delta: claimed.bonusCredits,
          balanceAfter: myBal,
          refType: 'referral',
          refId: code,
          note: `绑定邀请码 ${code} 奖励`,
          createdAt: now,
        }),
      ]);
      res.json({ bonusCredits: claimed.bonusCredits, balanceAfter: myBal });
    }),
  );

  registerImageRoutes(app, { store, requireUser, asyncHandler });
  registerAdminRoutes(app, { store, requireAdmin, asyncHandler });
  registerGatewayRoutes(app, { store, requireAdmin, asyncHandler });

  app.get(
    '/billing/plans',
    asyncHandler(async (_req, res) => {
      const dbPlans = await store.listPlans({ activeOnly: true });
      res.json({ plans: dbPlans.length ? dbPlans : DEFAULT_PLANS });
    }),
  );

  app.get(
    '/billing/balance',
    requireUser,
    asyncHandler(async (req, res) => {
      const filter = ['all', 'chat', 'billing', 'image', 'topup'].includes(req.query.filter) ? req.query.filter : 'all';
      const limit = Math.min(Math.max(Number(req.query.limit || 40), 1), 100);
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const [tokenCredits, billingLedger, chatTransactions, group] = await Promise.all([
        store.getBalance(req.userId),
        store.listLedger(req.userId, 200),
        store.listChatTransactions(req.userId, 200, startOfMonth),
        store.getUserGroup(req.userId),
      ]);
      const summary = computeUsageSummary({ billingLedger, chatTransactions, now });
      const ledger = mergeUnifiedLedger({ billingLedger, chatTransactions, filter, limit });
      res.json({ tokenCredits, group, summary, ledger });
    }),
  );

  app.get(
    '/billing/usage',
    requireUser,
    asyncHandler(async (req, res) => {
      const filter = ['all', 'chat', 'billing', 'image', 'topup'].includes(req.query.filter) ? req.query.filter : 'all';
      const query = String(req.query.q || '').trim();
      const page = Math.max(1, Number(req.query.page || 1));
      const pageSize = Math.min(Math.max(1, Number(req.query.pageSize || 20)), 100);
      const [billingLedger, chatTransactions] = await Promise.all([
        store.listLedger(req.userId, 500),
        store.listChatTransactions(req.userId, 500),
      ]);
      const result = paginateUnifiedLedger({
        billingLedger,
        chatTransactions,
        filter,
        query,
        page,
        pageSize,
      });
      res.json(result);
    }),
  );

  app.get(
    '/billing/storage',
    requireUser,
    asyncHandler(async (req, res) => {
      const [group, usage] = await Promise.all([
        store.getUserGroup(req.userId),
        store.getUserStorageUsageBytes(req.userId),
      ]);
      const quotaMb = Math.max(0, Number(group?.storageQuotaMb ?? 50));
      res.json({
        usedBytes: usage.usedBytes,
        cloudCount: usage.cloudCount,
        quotaMb,
        quotaBytes: quotaMb * 1024 * 1024,
      });
    }),
  );

  app.get(
    '/billing/user/conversations-export',
    requireUser,
    asyncHandler(async (req, res) => {
      const limit = Math.min(Math.max(Number(req.query.limit || 100), 1), 200);
      const conversations = await store.exportUserConversations(req.userId, limit);
      res.json({ conversations });
    }),
  );

  app.get(
    '/billing/orders',
    requireUser,
    asyncHandler(async (req, res) => {
      const orders = await store.listUserOrders(req.userId, 50);
      res.json({ orders });
    }),
  );

  app.get(
    '/billing/orders/:orderId',
    requireUser,
    asyncHandler(async (req, res) => {
      const order = await store.findUserOrder(req.params.orderId, req.userId);
      if (!order) {
        return res.status(404).json({ error: 'ORDER_NOT_FOUND', message: '订单不存在' });
      }
      return res.json({ order });
    }),
  );

  function computeDiscountedAmount(originalAmountCny, coupon) {
    if (coupon.discountType === 'fixed') {
      return Math.max(0.01, Math.round((originalAmountCny - coupon.discountValue) * 100) / 100);
    }
    const pct = Math.min(99, Math.max(0, Number(coupon.discountValue || 0)));
    return Math.max(0.01, Math.round(originalAmountCny * (1 - pct / 100) * 100) / 100);
  }

  app.post(
    '/billing/coupons/preview',
    requireUser,
    rateLimit,
    asyncHandler(async (req, res) => {
      const dbPlans = await store.listPlans({ activeOnly: true });
      const activePlans = dbPlans.length ? dbPlans : DEFAULT_PLANS;
      const plan = activePlans.find((p) => p.id === req.body?.planId);
      if (!plan) {
        throw new BillingError('INVALID_PLAN', '套餐不存在');
      }
      const rawCoupon = String(req.body?.code || '').trim().toUpperCase();
      if (!rawCoupon) {
        throw new BillingError('INVALID_COUPON', '请输入优惠码');
      }
      const originalAmountCny = Number(plan.priceCny);
      const coupon = await store.findValidCoupon(rawCoupon, originalAmountCny);
      if (!coupon) {
        throw new BillingError('INVALID_COUPON', '优惠券无效、已过期或不满足最低消费条件', 400);
      }
      const finalAmountCny = computeDiscountedAmount(originalAmountCny, coupon);
      res.json({
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        minAmountCny: Number(coupon.minAmountCny || 0),
        originalAmountCny,
        finalAmountCny,
        savedCny: Math.round((originalAmountCny - finalAmountCny) * 100) / 100,
      });
    }),
  );

  app.post(
    '/billing/redeem',
    requireUser,
    asyncHandler(async (req, res) => {
      const result = await redeemCode(store, {
        userId: req.userId,
        code: req.body?.code,
      });
      res.json(result);
    }),
  );

  app.post(
    '/billing/orders',
    requireUser,
    rateLimit,
    asyncHandler(async (req, res) => {
      const dbPlans = await store.listPlans({ activeOnly: true });
      const activePlans = dbPlans.length ? dbPlans : DEFAULT_PLANS;
      const plan = activePlans.find((p) => p.id === req.body?.planId);
      if (!plan) {
        throw new BillingError('INVALID_PLAN', '套餐不存在');
      }
      const originalAmountCny = Number(plan.priceCny);
      let amountCny = originalAmountCny;
      let appliedCoupon = '';
      const rawCoupon = String(req.body?.couponCode || '').trim().toUpperCase();
      if (rawCoupon) {
        const coupon = await store.findValidCoupon(rawCoupon, originalAmountCny);
        if (!coupon) {
          throw new BillingError('INVALID_COUPON', '优惠券无效、已过期或不满足最低消费条件', 400);
        }
        const incremented = await store.incrementCouponUse(coupon.code);
        if (!incremented) {
          throw new BillingError('INVALID_COUPON', '优惠券名额已用完', 400);
        }
        amountCny = computeDiscountedAmount(originalAmountCny, coupon);
        appliedCoupon = coupon.code;
      }

      const orderId = `ord_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const channel = req.body?.channel === 'wxpay' ? 'wxpay' : 'alipay';
      const order = await store.createOrder({
        orderId,
        userId: req.userId,
        planId: plan.id,
        originalAmountCny,
        amountCny,
        couponCode: appliedCoupon,
        credits: plan.credits,
        grantGroup: plan.grantGroup || '',
        durationDays: Number(plan.durationDays || 0),
        channel,
        status: 'pending',
        createdAt: new Date(),
      });
      const settings = await store.getSettings();
      const baseOrigin = process.env.DOMAIN_SERVER || `${req.protocol}://${req.get('host')}`;
      const payUrl = buildEpaySubmitUrl({
        epayUrl: settings.epayUrl,
        pid: settings.epayPid,
        key: settings.epayKey,
        orderId,
        amountCny,
        name: `Banchat-${plan.name}`,
        type: channel,
        notifyUrl: `${baseOrigin}/billing/epay/notify`,
        returnUrl: `${baseOrigin}/wallet`,
      });
      res.status(201).json({ order, payUrl });
    }),
  );

  app.all(
    '/billing/epay/notify',
    asyncHandler(async (req, res) => {
      const params = Object.keys(req.query || {}).length ? req.query : req.body || {};
      const settings = await store.getSettings();
      if (!verifyEpaySign(params, settings.epayKey)) {
        return res.status(403).send('fail');
      }
      if (params.trade_status !== 'TRADE_SUCCESS') {
        return res.send('success');
      }
      const order = await store.findOrder(params.out_trade_no);
      if (!order) {
        return res.status(404).send('order_not_found');
      }
      if (Math.abs(Number(params.money) - Number(order.amountCny)) >= 0.01) {
        return res.status(400).send('amount_mismatch');
      }
      await fulfillOrder(store, {
        orderId: params.out_trade_no,
        externalTxId: params.trade_no || '',
      });
      return res.send('success');
    }),
  );

  app.post(
    '/billing/webhook/payment',
    asyncHandler(async (req, res) => {
      const signature = req.headers['x-webhook-signature'] || '';
      if (!WEBHOOK_SECRET || signature !== WEBHOOK_SECRET) {
        return res.status(403).json({ error: 'FORBIDDEN', message: 'Invalid webhook signature' });
      }
      const result = await fulfillOrder(store, {
        orderId: req.body?.orderId,
        externalTxId: req.body?.externalTxId || '',
      });
      res.json(result);
    }),
  );

  app.post(
    '/billing/image/hold',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const hold = await holdCredits(store, req.body || {});
      res.json(hold);
    }),
  );

  app.post(
    '/billing/image/settle',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const result = await settleHold(store, req.body || {});
      res.json(result);
    }),
  );

  app.post(
    '/billing/image/refund',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const result = await refundHold(store, req.body || {});
      res.json(result);
    }),
  );

  app.post(
    '/billing/admin/codes',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const count = Math.min(Math.max(Number(req.body?.count || 1), 1), 100);
      const credits = Number(req.body?.credits || 10000);
      if (!Number.isInteger(credits) || credits <= 0) {
        throw new BillingError('INVALID_AMOUNT', 'credits must be a positive integer');
      }
      const prefix = String(req.body?.prefix || 'BC').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const batch = String(req.body?.batch || '').trim();
      let expiresAt = null;
      if (req.body?.expiresAt) {
        const d = new Date(req.body.expiresAt);
        if (!Number.isNaN(d.getTime())) expiresAt = d;
      }
      const docs = Array.from({ length: count }, () => ({
        code: `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        credits,
        batch,
        expiresAt,
        status: 'unused',
        createdAt: new Date(),
      }));
      await store.insertRedeemCodes(docs);
      res.status(201).json({ codes: docs.map((d) => d.code), credits });
    }),
  );

  app.use((err, _req, res, _next) => {
    if (err instanceof BillingError) {
      return res.status(err.status).json({ error: err.code, message: err.message });
    }
    console.error('[billing]', err);
    return res.status(500).json({ error: 'INTERNAL_ERROR', message: '服务内部错误' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`banchat-billing listening on :${PORT}`);
  });
}

main().catch((err) => {
  console.error('Failed to start banchat-billing:', err);
  process.exit(1);
});
