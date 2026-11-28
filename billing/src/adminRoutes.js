const crypto = require('crypto');
const { BillingError, fulfillOrder, refundHold, mergeUnifiedLedger } = require('./ledger');

function maskSecret(val) {
  const s = String(val || '');
  if (!s) return '';
  if (s.length <= 8) return '***';
  return `${s.slice(0, 4)}***${s.slice(-4)}`;
}

function sanitizeChannel(c) {
  if (!c) return c;
  return {
    ...c,
    apiKey: undefined,
    hasApiKey: Boolean(c.apiKey),
    apiKeyMasked: c.apiKey ? `${c.apiKey.slice(0, 6)}***${c.apiKey.slice(-4)}` : '',
  };
}

function sanitizeSettings(s = {}) {
  return {
    ...s,
    epayKey: undefined,
    hasEpayKey: Boolean(s.epayKey),
    epayKeyMasked: maskSecret(s.epayKey),
    imageUpstreamKey: undefined,
    hasImageUpstreamKey: Boolean(s.imageUpstreamKey),
    imageUpstreamKeyMasked: maskSecret(s.imageUpstreamKey),
  };
}

function registerAdminRoutes(app, { store, requireAdmin, asyncHandler }) {
  app.get('/billing/admin', (_req, res) => {
    res.redirect('/admin');
  });

  app.get(
    '/billing/admin/dashboard',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const days = Math.min(Math.max(Number(req.query.days || 7), 1), 90);
      const stats = await store.getDashboardStats({ days });
      res.json(stats);
    }),
  );

  // --- Users ---
  app.get(
    '/billing/admin/users',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const search = String(req.query.search || '').trim();
      const group = String(req.query.group || '').trim();
      const status = String(req.query.status || '').trim();
      const sort = String(req.query.sort || 'createdAt').trim();
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(Math.max(Number(req.query.limit || 25), 1), 100);
      const skip = req.query.skip !== undefined ? Math.max(Number(req.query.skip || 0), 0) : (page - 1) * limit;
      const data = await store.listUsers({ search, group, status, sort, limit, skip });
      res.json({
        ...data,
        page,
        totalPages: Math.max(1, Math.ceil((data.total || 0) / limit)),
      });
    }),
  );

  app.post(
    '/billing/admin/users/:userId/credits',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const delta = Number(req.body?.delta);
      const note = String(req.body?.note || '管理员调账').trim();
      if (!Number.isInteger(delta) || delta === 0) {
        throw new BillingError('INVALID_AMOUNT', '调账积分必须为非零整数');
      }
      let balanceAfter;
      if (delta > 0) {
        balanceAfter = await store.credit(req.params.userId, delta);
      } else {
        balanceAfter = await store.debitIfSufficient(req.params.userId, Math.abs(delta));
        if (balanceAfter === null) {
          throw new BillingError('INSUFFICIENT_BALANCE', '用户当前余额不足以扣减该金额', 400);
        }
      }
      await store.appendLedger({
        userId: req.params.userId,
        type: delta > 0 ? 'grant' : 'consume',
        delta,
        balanceAfter,
        refType: 'admin_adjust',
        refId: `adm_${Date.now()}`,
        note,
        createdAt: new Date(),
      });
      res.json({ balanceAfter });
    }),
  );

  app.patch(
    '/billing/admin/users/:userId',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const patch = {};
      if (typeof req.body?.disabled === 'boolean') patch.disabled = req.body.disabled;
      if (req.body?.role === 'USER' || req.body?.role === 'ADMIN') patch.role = req.body.role;
      if (typeof req.body?.group === 'string' && req.body.group.trim()) patch.group = req.body.group.trim();
      const updated = await store.updateUserFlags(req.params.userId, patch);
      if (!updated) {
        return res.status(404).json({ error: 'NOT_FOUND', message: '用户不存在' });
      }
      res.json({ user: updated });
    }),
  );

  app.get(
    '/billing/admin/users/:userId/ledger',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const [billingLedger, chatTransactions] = await Promise.all([
        store.listLedger(req.params.userId, 50),
        store.listChatTransactions(req.params.userId, 50),
      ]);
      const ledger = mergeUnifiedLedger({ billingLedger, chatTransactions, filter: 'all', limit: 60 });
      res.json({ ledger });
    }),
  );

  // --- Channels (NewAPI-style upstream pool & batch import) ---
  app.get(
    '/billing/admin/channels',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const channels = await store.listChannels({ activeOnly: false });
      res.json({
        channels: channels.map(sanitizeChannel),
      });
    }),
  );

  app.post(
    '/billing/admin/channels',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const name = String(req.body?.name || '').trim();
      const baseUrl = String(req.body?.baseUrl || '').trim().replace(/\/+$/, '');
      if (!name || !baseUrl) {
        throw new BillingError('INVALID_INPUT', '渠道名称和 BaseURL 不能为空');
      }
      const id = String(req.body?.id || '').trim() || `ch_${crypto.randomBytes(4).toString('hex')}`;
      const models = Array.isArray(req.body?.models)
        ? req.body.models
        : String(req.body?.models || '')
            .split(/[,\n]/)
            .map((s) => s.trim())
            .filter(Boolean);
      const rawMap = req.body?.modelMapping;
      let modelMapping = {};
      if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
        modelMapping = rawMap;
      } else if (typeof rawMap === 'string' && rawMap.trim()) {
        const trimmed = rawMap.trim();
        if (trimmed.startsWith('{')) {
          try {
            modelMapping = JSON.parse(trimmed);
          } catch {
            throw new BillingError('INVALID_INPUT', '模型重定向 JSON 格式错误');
          }
        } else {
          for (const entry of trimmed.split(/[,\n]/)) {
            const [pub, real] = entry.split('=').map((s) => s.trim());
            if (pub && real) modelMapping[pub] = real;
          }
        }
      }
      const saved = await store.upsertChannel({
        id,
        name,
        type: String(req.body?.type || 'openai').trim(),
        baseUrl,
        apiKey: String(req.body?.apiKey || '').trim(),
        models,
        modelMapping,
        priority: Number(req.body?.priority ?? 10),
        weight: Number(req.body?.weight ?? 100),
        enabled: req.body?.enabled !== false,
        note: String(req.body?.note || '').trim(),
      });
      res.json({
        channel: sanitizeChannel(saved),
      });
    }),
  );

  app.post(
    '/billing/admin/channels/batch',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const items = Array.isArray(req.body?.channels) ? req.body.channels : [];
      if (!items.length) {
        throw new BillingError('INVALID_INPUT', '请提供要导入的渠道列表');
      }
      const saved = [];
      for (const item of items.slice(0, 50)) {
        const name = String(item.name || '').trim();
        const baseUrl = String(item.baseUrl || '').trim().replace(/\/+$/, '');
        if (!name || !baseUrl) continue;
        const models = Array.isArray(item.models)
          ? item.models
          : String(item.models || '').split(',').map((s) => s.trim()).filter(Boolean);
        const doc = await store.upsertChannel({
          id: item.id || `ch_${crypto.randomBytes(4).toString('hex')}`,
          name,
          type: item.type || 'openai',
          baseUrl,
          apiKey: String(item.apiKey || '').trim(),
          models,
          priority: Number(item.priority ?? 10),
          weight: Number(item.weight ?? 100),
          enabled: item.enabled !== false,
        });
        saved.push(sanitizeChannel(doc));
      }
      res.status(201).json({ imported: saved.length, channels: saved });
    }),
  );

  app.post(
    '/billing/admin/channels/:id/test',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const channels = await store.listChannels({ activeOnly: false });
      const ch = channels.find((c) => c.id === req.params.id);
      if (!ch) {
        return res.status(404).json({ error: 'NOT_FOUND', message: '渠道不存在' });
      }
      const start = Date.now();
      try {
        const target = ch.baseUrl.endsWith('/models') ? ch.baseUrl : `${ch.baseUrl}/models`;
        const resp = await fetch(target, {
          headers: ch.apiKey ? { Authorization: `Bearer ${ch.apiKey}` } : {},
          signal: AbortSignal.timeout(8000),
        });
        const latencyMs = Date.now() - start;
        const ok = resp.ok;
        await store.updateChannelTest(ch.id, {
          ok,
          latencyMs,
          error: ok ? '' : `HTTP ${resp.status}`,
        });
        res.json({ ok, latencyMs, status: resp.status });
      } catch (err) {
        const latencyMs = Date.now() - start;
        await store.updateChannelTest(ch.id, { ok: false, latencyMs, error: err.message });
        res.json({ ok: false, latencyMs, error: err.message });
      }
    }),
  );

  app.delete(
    '/billing/admin/channels/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const deleted = await store.deleteChannel(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: 'NOT_FOUND', message: '渠道不存在' });
      }
      res.json({ ok: true });
    }),
  );

  // --- Groups & Model Pricing ---
  app.get(
    '/billing/admin/groups',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      res.json({ groups: await store.listGroups() });
    }),
  );

  app.post(
    '/billing/admin/groups',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const id = String(req.body?.id || '').trim();
      const name = String(req.body?.name || '').trim();
      if (!id || !name) throw new BillingError('INVALID_INPUT', '分组 ID 和名称不能为空');
      const saved = await store.upsertGroup(req.body);
      res.json({ group: saved });
    }),
  );

  app.get(
    '/billing/admin/pricing',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      res.json({ pricing: await store.listModelPricing() });
    }),
  );

  app.post(
    '/billing/admin/pricing',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const model = String(req.body?.model || '').trim();
      if (!model) throw new BillingError('INVALID_INPUT', '模型名称不能为空');
      const saved = await store.upsertModelPricing({ ...req.body, model });
      res.json({ pricing: saved });
    }),
  );

  app.delete(
    '/billing/admin/pricing/:model',
    requireAdmin,
    asyncHandler(async (req, res) => {
      await store.deleteModelPricing(req.params.model);
      res.json({ ok: true });
    }),
  );

  // --- Image Models ---
  app.get(
    '/billing/admin/image-models',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const models = await store.listImageModels({ activeOnly: false });
      res.json({
        models: models.map((m) => ({
          ...m,
          apiKey: undefined,
          hasApiKey: Boolean(m.apiKey),
        })),
      });
    }),
  );

  app.post(
    '/billing/admin/image-models',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const id = String(req.body?.id || '').trim();
      const name = String(req.body?.name || '').trim();
      const baseCredits = Number(req.body?.baseCredits);
      if (!id || !name) {
        throw new BillingError('INVALID_INPUT', '模型 ID 和名称不能为空');
      }
      if (!Number.isInteger(baseCredits) || baseCredits <= 0) {
        throw new BillingError('INVALID_AMOUNT', '单张积分必须为正整数');
      }
      const saved = await store.upsertImageModel({
        id,
        name,
        badge: String(req.body?.badge || '通用').trim(),
        description: String(req.body?.description || '').trim(),
        baseCredits,
        upstreamModel: String(req.body?.upstreamModel || '').trim(),
        upstreamUrl: String(req.body?.upstreamUrl || '').trim(),
        apiKey: String(req.body?.apiKey || '').trim(),
        enabled: req.body?.enabled !== false,
        sortOrder: Number(req.body?.sortOrder ?? 10),
      });
      res.json({
        model: {
          ...saved,
          apiKey: undefined,
          hasApiKey: Boolean(saved?.apiKey),
        },
      });
    }),
  );

  app.delete(
    '/billing/admin/image-models/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const deleted = await store.deleteImageModel(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: 'NOT_FOUND', message: '模型不存在' });
      }
      res.json({ ok: true });
    }),
  );

  // --- Plans ---
  app.get(
    '/billing/admin/plans',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const plans = await store.listPlans({ activeOnly: false });
      res.json({ plans });
    }),
  );

  app.post(
    '/billing/admin/plans',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const id = String(req.body?.id || '').trim();
      const name = String(req.body?.name || '').trim();
      const priceCny = Number(req.body?.priceCny);
      const credits = Number(req.body?.credits);
      if (!id || !name) {
        throw new BillingError('INVALID_INPUT', '套餐 ID 和名称不能为空');
      }
      if (!Number.isFinite(priceCny) || priceCny <= 0 || !Number.isInteger(credits) || credits <= 0) {
        throw new BillingError('INVALID_AMOUNT', '价格和积分必须大于 0');
      }
      const features = Array.isArray(req.body?.features)
        ? req.body.features
        : String(req.body?.features || '')
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean);
      const saved = await store.upsertPlan({
        id,
        name,
        type: req.body?.type === 'subscription' ? 'subscription' : 'credits',
        priceCny,
        originalPriceCny: req.body?.originalPriceCny ? Number(req.body.originalPriceCny) : null,
        credits,
        grantGroup: String(req.body?.grantGroup || '').trim(),
        durationDays: Math.max(0, Number(req.body?.durationDays || 0)),
        badge: String(req.body?.badge || '').trim(),
        features,
        description: String(req.body?.description || '').trim(),
        enabled: req.body?.enabled !== false,
        sortOrder: Number(req.body?.sortOrder ?? 10),
      });
      res.json({ plan: saved });
    }),
  );

  app.delete(
    '/billing/admin/plans/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const deleted = await store.deletePlan(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: 'NOT_FOUND', message: '套餐不存在' });
      }
      res.json({ ok: true });
    }),
  );

  // --- Coupons ---
  app.get(
    '/billing/admin/coupons',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      res.json({ coupons: await store.listCoupons() });
    }),
  );

  app.post(
    '/billing/admin/coupons',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const code = String(req.body?.code || '').trim().toUpperCase();
      const discountValue = Number(req.body?.discountValue);
      if (!code) {
        throw new BillingError('INVALID_INPUT', '优惠码不能为空');
      }
      if (!Number.isFinite(discountValue) || discountValue <= 0) {
        throw new BillingError('INVALID_AMOUNT', '优惠额度必须大于 0');
      }
      const coupon = await store.upsertCoupon({ ...req.body, code, discountValue });
      res.json({ coupon });
    }),
  );

  app.delete(
    '/billing/admin/coupons/:code',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const deleted = await store.deleteCoupon(req.params.code);
      if (!deleted) {
        return res.status(404).json({ error: 'NOT_FOUND', message: '优惠券不存在' });
      }
      res.json({ ok: true });
    }),
  );

  // --- Logs & Image Tasks ---
  app.get(
    '/billing/admin/logs',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const type = String(req.query.type || '').trim();
      const userId = String(req.query.userId || '').trim();
      const query = String(req.query.q || '').trim();
      const source = ['all', 'billing', 'chat'].includes(req.query.source) ? req.query.source : 'all';
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(Math.max(1, Number(req.query.limit || 25)), 100);
      const skip = (page - 1) * limit;
      const { logs, total } = await store.listAllLedger({ limit, skip, type, userId, query, source });
      res.json({ logs, total, page, totalPages: Math.max(1, Math.ceil(total / limit)) });
    }),
  );

  app.get(
    '/billing/admin/image-tasks',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const status = String(req.query.status || '').trim();
      const tasks = await store.listAllImageTasks({ limit: 60, status });
      res.json({ tasks });
    }),
  );

  app.post(
    '/billing/admin/image-tasks/:taskId/refund',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const result = await refundHold(store, {
        taskId: req.params.taskId,
        reason: '管理员手动退款',
      });
      await store.updateImageTask(req.params.taskId, {
        status: 'failed',
        error: '管理员手动退款',
        updatedAt: new Date(),
      });
      res.json(result);
    }),
  );

  // --- Redeem Codes ---
  app.get(
    '/billing/admin/codes',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const status = String(req.query.status || '').trim();
      const batch = String(req.query.batch || '').trim();
      const query = String(req.query.q || '').trim();
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(Math.max(1, Number(req.query.limit || 25)), 100);
      const skip = (page - 1) * limit;
      const { codes, total, batches } = await store.listRedeemCodes({ limit, skip, status, batch, query });
      res.json({
        codes,
        total,
        batches,
        page,
        totalPages: Math.max(1, Math.ceil((total || 0) / limit)),
      });
    }),
  );

  app.delete(
    '/billing/admin/codes/:code',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const deleted = await store.deleteRedeemCode(req.params.code);
      if (!deleted) {
        return res.status(404).json({ error: 'NOT_FOUND', message: '仅支持作废未使用的卡密' });
      }
      res.json({ ok: true });
    }),
  );

  // --- Orders ---
  app.get(
    '/billing/admin/orders',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const status = String(req.query.status || '').trim();
      const query = String(req.query.q || '').trim();
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(Math.max(1, Number(req.query.limit || 25)), 100);
      const skip = (page - 1) * limit;
      const { orders, total } = await store.listRecentOrders({ limit, skip, status, query });
      res.json({
        orders,
        total,
        page,
        totalPages: Math.max(1, Math.ceil((total || 0) / limit)),
      });
    }),
  );

  app.post(
    '/billing/admin/orders/:orderId/fulfill',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const result = await fulfillOrder(store, {
        orderId: req.params.orderId,
        externalTxId: `manual_${Date.now()}`,
      });
      res.json(result);
    }),
  );

  app.post(
    '/billing/admin/orders/:orderId/cancel',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const cancelled = await store.cancelOrder(req.params.orderId);
      if (!cancelled) {
        return res.status(404).json({ error: 'NOT_FOUND', message: '仅支持关闭待支付订单' });
      }
      res.json({ order: cancelled });
    }),
  );

  // --- Settings ---
  app.get(
    '/billing/admin/settings',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const settings = await store.getSettings();
      res.json({ settings: sanitizeSettings(settings) });
    }),
  );

  app.put(
    '/billing/admin/settings',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const patch = {};
      if (typeof req.body?.announcement === 'string') patch.announcement = req.body.announcement;
      if (typeof req.body?.siteName === 'string') patch.siteName = req.body.siteName.trim();
      if (typeof req.body?.imageUpstreamUrl === 'string') patch.imageUpstreamUrl = req.body.imageUpstreamUrl.trim();
      if (typeof req.body?.imageUpstreamKey === 'string' && req.body.imageUpstreamKey.trim()) {
        patch.imageUpstreamKey = req.body.imageUpstreamKey.trim();
      }
      if (typeof req.body?.epayUrl === 'string') patch.epayUrl = req.body.epayUrl.trim();
      if (typeof req.body?.epayPid === 'string') patch.epayPid = req.body.epayPid.trim();
      if (typeof req.body?.epayKey === 'string' && req.body.epayKey.trim()) {
        patch.epayKey = req.body.epayKey.trim();
      }
      if (typeof req.body?.allowRegistration === 'boolean') patch.allowRegistration = req.body.allowRegistration;
      if (typeof req.body?.requireInviteCode === 'boolean') patch.requireInviteCode = req.body.requireInviteCode;
      if (req.body?.newUserCredits !== undefined) patch.newUserCredits = Math.max(0, Number(req.body.newUserCredits) || 0);
      if (req.body?.referralBonusCredits !== undefined) {
        patch.referralBonusCredits = Math.max(0, Number(req.body.referralBonusCredits) || 0);
      }
      if (req.body?.referralCommissionRate !== undefined) {
        patch.referralCommissionRate = Math.min(0.5, Math.max(0, Number(req.body.referralCommissionRate) || 0));
      }
      if (Array.isArray(req.body?.blockedTerms)) {
        patch.blockedTerms = req.body.blockedTerms.map((t) => String(t).trim()).filter(Boolean);
      }
      if (Array.isArray(req.body?.landingPrompts)) {
        patch.landingPrompts = req.body.landingPrompts.map((t) => String(t).trim()).filter(Boolean).slice(0, 8);
      }
      if (Array.isArray(req.body?.imageTemplates)) {
        patch.imageTemplates = req.body.imageTemplates
          .filter((t) => t && t.label && t.prompt)
          .map((t) => ({ label: String(t.label).trim(), prompt: String(t.prompt).trim() }))
          .slice(0, 12);
      }
      const settings = await store.updateSettings(patch);
      res.json({ settings: sanitizeSettings(settings) });
    }),
  );

  // --- Conversations Audit ---
  app.get(
    '/billing/admin/conversations',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const search = String(req.query.search || '').trim();
      const userId = String(req.query.userId || '').trim();
      const scope = ['all', 'active', 'deleted'].includes(req.query.scope) ? req.query.scope : 'all';
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(Math.max(1, Number(req.query.limit || 25)), 100);
      const skip = (page - 1) * limit;
      const { conversations, total } = await store.listAdminConversations({ search, userId, scope, limit, skip });
      res.json({
        conversations,
        total,
        page,
        totalPages: Math.max(1, Math.ceil((total || 0) / limit)),
      });
    }),
  );

  app.get(
    '/billing/admin/conversations/:conversationId/messages',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const messages = await store.getConversationMessages(req.params.conversationId);
      res.json({ messages });
    }),
  );

  app.delete(
    '/billing/admin/conversations/:conversationId',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const deleted = await store.deleteAdminConversation(req.params.conversationId);
      if (!deleted) {
        return res.status(404).json({ error: 'NOT_FOUND', message: '会话不存在' });
      }
      res.json({ ok: true });
    }),
  );
}

module.exports = { registerAdminRoutes };
