const { ObjectId } = require('mongodb');

function toUserFilter(userId) {
  if (ObjectId.isValid(userId)) {
    return { user: new ObjectId(userId) };
  }
  return { user: userId };
}

class MongoStore {
  constructor(db) {
    this.users = db.collection('users');
    this.balances = db.collection('balances');
    this.transactions = db.collection('transactions');
    this.holds = db.collection('billing_holds');
    this.ledger = db.collection('billing_ledger');
    this.codes = db.collection('billing_redeem_codes');
    this.orders = db.collection('billing_orders');
    this.imageTasks = db.collection('billing_image_tasks');
    this.imageModels = db.collection('billing_image_models');
    this.plans = db.collection('billing_plans');
    this.settings = db.collection('billing_settings');
    this.channels = db.collection('billing_channels');
    this.groups = db.collection('billing_groups');
    this.modelPricing = db.collection('billing_model_pricing');
    this.checkins = db.collection('billing_checkins');
    this.referrals = db.collection('billing_referrals');
  }

  async ensureIndexes() {
    await Promise.all([
      this.balances.createIndex({ user: 1 }, { unique: true }),
      this.holds.createIndex({ taskId: 1 }, { unique: true }),
      this.ledger.createIndex({ userId: 1, createdAt: -1 }),
      this.ledger.createIndex({ createdAt: -1 }),
      this.codes.createIndex({ code: 1 }, { unique: true }),
      this.orders.createIndex({ orderId: 1 }, { unique: true }),
      this.imageTasks.createIndex({ taskId: 1 }, { unique: true }),
      this.imageTasks.createIndex({ userId: 1, createdAt: -1 }),
      this.imageModels.createIndex({ id: 1 }, { unique: true }),
      this.plans.createIndex({ id: 1 }, { unique: true }),
      this.channels.createIndex({ id: 1 }, { unique: true }),
      this.groups.createIndex({ id: 1 }, { unique: true }),
      this.modelPricing.createIndex({ model: 1 }, { unique: true }),
      this.checkins.createIndex({ userId: 1, dateKey: 1 }, { unique: true }),
      this.referrals.createIndex({ userId: 1 }, { unique: true }),
      this.referrals.createIndex({ inviteCode: 1 }, { unique: true }),
    ]);
  }

  async getBalance(userId) {
    const doc = await this.balances.findOne(toUserFilter(userId));
    return doc ? doc.tokenCredits || 0 : 0;
  }

  async debitIfSufficient(userId, amount) {
    const filter = { ...toUserFilter(userId), tokenCredits: { $gte: amount } };
    const res = await this.balances.findOneAndUpdate(
      filter,
      { $inc: { tokenCredits: -amount } },
      { returnDocument: 'after' },
    );
    return res ? res.tokenCredits : null;
  }

  async credit(userId, amount) {
    const filter = toUserFilter(userId);
    const res = await this.balances.findOneAndUpdate(
      filter,
      {
        $inc: { tokenCredits: amount },
        $setOnInsert: { ...filter, autoRefillEnabled: false },
      },
      { upsert: true, returnDocument: 'after' },
    );
    return res.tokenCredits;
  }

  async findHold(taskId) {
    return this.holds.findOne({ taskId });
  }

  async createHold(doc) {
    await this.holds.insertOne(doc);
    return doc;
  }

  async transitionHold(taskId, fromStatus, toStatus) {
    return this.holds.findOneAndUpdate(
      { taskId, status: fromStatus },
      { $set: { status: toStatus, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
  }

  async appendLedger(entry) {
    await this.ledger.insertOne(entry);
    return entry;
  }

  async listLedger(userId, limit = 40) {
    return this.ledger.find({ userId }).sort({ createdAt: -1 }).limit(limit).toArray();
  }

  async listChatTransactions(userId, limit = 60, since = null) {
    const filter = toUserFilter(userId);
    if (since) {
      filter.createdAt = { $gte: since };
    }
    return this.transactions.find(filter).sort({ createdAt: -1 }).limit(limit).toArray();
  }

  async claimRedeemCode(code, userId) {
    return this.codes.findOneAndUpdate(
      { code, status: 'unused' },
      { $set: { status: 'used', usedBy: userId, usedAt: new Date() } },
      { returnDocument: 'after' },
    );
  }

  async insertRedeemCodes(docs) {
    if (!docs.length) return [];
    await this.codes.insertMany(docs, { ordered: false });
    return docs;
  }

  async createOrder(order) {
    await this.orders.insertOne(order);
    return order;
  }

  async findOrder(orderId) {
    return this.orders.findOne({ orderId });
  }

  async markOrderPaid(orderId, externalTxId) {
    return this.orders.findOneAndUpdate(
      { orderId, status: 'pending' },
      { $set: { status: 'paid', externalTxId, paidAt: new Date() } },
      { returnDocument: 'after' },
    );
  }

  async createImageTask(doc) {
    await this.imageTasks.insertOne(doc);
    return doc;
  }

  async updateImageTask(taskId, patch) {
    return this.imageTasks.findOneAndUpdate(
      { taskId },
      { $set: patch },
      { returnDocument: 'after' },
    );
  }

  async findImageTask(taskId, userId) {
    return this.imageTasks.findOne({ taskId, userId });
  }

  async listImageTasks(userId, limit = 24) {
    return this.imageTasks.find({ userId }).sort({ createdAt: -1 }).limit(limit).toArray();
  }

  async deleteImageTask(taskId, userId) {
    return this.imageTasks.findOneAndDelete({ taskId, userId });
  }

  async seedImageModels(defaults) {
    const count = await this.imageModels.countDocuments();
    if (count > 0) return;
    await this.imageModels.insertMany(
      defaults.map((m, idx) => ({ ...m, enabled: true, sortOrder: idx, updatedAt: new Date() })),
    );
  }

  async listImageModels({ activeOnly = false } = {}) {
    const filter = activeOnly ? { enabled: { $ne: false } } : {};
    return this.imageModels.find(filter).sort({ sortOrder: 1, id: 1 }).toArray();
  }

  async upsertImageModel(model) {
    const now = new Date();
    const setFields = {
      name: model.name,
      badge: model.badge || '通用',
      description: model.description || '',
      baseCredits: Number(model.baseCredits),
      upstreamModel: model.upstreamModel || '',
      upstreamUrl: model.upstreamUrl || '',
      enabled: model.enabled !== false,
      sortOrder: Number(model.sortOrder ?? 10),
      updatedAt: now,
    };
    if (model.apiKey) setFields.apiKey = model.apiKey;
    return this.imageModels.findOneAndUpdate(
      { id: model.id },
      {
        $set: setFields,
        $setOnInsert: { id: model.id, createdAt: now },
      },
      { upsert: true, returnDocument: 'after' },
    );
  }

  async deleteImageModel(id) {
    return this.imageModels.findOneAndDelete({ id });
  }

  async seedPlans(defaults) {
    const count = await this.plans.countDocuments();
    if (count > 0) return;
    await this.plans.insertMany(
      defaults.map((p, idx) => ({ ...p, enabled: true, sortOrder: idx, updatedAt: new Date() })),
    );
  }

  async listPlans({ activeOnly = false } = {}) {
    const filter = activeOnly ? { enabled: { $ne: false } } : {};
    return this.plans.find(filter).sort({ sortOrder: 1, priceCny: 1 }).toArray();
  }

  async upsertPlan(plan) {
    const now = new Date();
    return this.plans.findOneAndUpdate(
      { id: plan.id },
      {
        $set: {
          name: plan.name,
          priceCny: Number(plan.priceCny),
          credits: Number(plan.credits),
          description: plan.description || '',
          enabled: plan.enabled !== false,
          sortOrder: Number(plan.sortOrder ?? 10),
          updatedAt: now,
        },
        $setOnInsert: { id: plan.id, createdAt: now },
      },
      { upsert: true, returnDocument: 'after' },
    );
  }

  async deletePlan(id) {
    return this.plans.findOneAndDelete({ id });
  }

  async getSettings() {
    const doc = await this.settings.findOne({ _id: 'global' });
    return doc || { _id: 'global' };
  }

  async updateSettings(patch) {
    return this.settings.findOneAndUpdate(
      { _id: 'global' },
      { $set: { ...patch, updatedAt: new Date() } },
      { upsert: true, returnDocument: 'after' },
    );
  }

  async listRedeemCodes(limit = 100, status = '') {
    const filter = status ? { status } : {};
    return this.codes.find(filter).sort({ createdAt: -1 }).limit(limit).toArray();
  }

  async deleteRedeemCode(code) {
    return this.codes.findOneAndDelete({ code, status: 'unused' });
  }

  async listRecentOrders(limit = 100, status = '') {
    const filter = status ? { status } : {};
    return this.orders.find(filter).sort({ createdAt: -1 }).limit(limit).toArray();
  }

  async listUserOrders(userId, limit = 30) {
    return this.orders.find({ userId }).sort({ createdAt: -1 }).limit(limit).toArray();
  }

  async listAllLedger({ limit = 100, skip = 0, type = '', userId = '', query = '' } = {}) {
    const filter = {};
    if (type) filter.type = type;
    if (userId) filter.userId = userId;
    if (query) {
      filter.$or = [
        { userId: { $regex: query, $options: 'i' } },
        { note: { $regex: query, $options: 'i' } },
        { refId: { $regex: query, $options: 'i' } },
      ];
    }
    const [logs, total] = await Promise.all([
      this.ledger.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      this.ledger.countDocuments(filter),
    ]);
    const validUserIds = [
      ...new Set(logs.map((l) => String(l.userId || '')).filter((id) => ObjectId.isValid(id))),
    ].map((id) => new ObjectId(id));
    let userMap = new Map();
    if (validUserIds.length > 0 && this.users) {
      const userDocs = await this.users
        .find({ _id: { $in: validUserIds } }, { projection: { email: 1, name: 1, username: 1, group: 1 } })
        .toArray();
      userMap = new Map(userDocs.map((u) => [String(u._id), u]));
    }
    const enrichedLogs = logs.map((l) => {
      const u = userMap.get(String(l.userId || ''));
      return {
        ...l,
        userEmail: u?.email || '',
        userName: u?.name || u?.username || '',
        userGroup: u?.group || '',
      };
    });
    return { logs: enrichedLogs, total };
  }

  async listAllImageTasks({ limit = 60, status = '' } = {}) {
    const filter = status ? { status } : {};
    return this.imageTasks.find(filter).sort({ createdAt: -1 }).limit(limit).toArray();
  }

  async listUsers({ search = '', limit = 50, skip = 0 } = {}) {
    const filter = search
      ? {
          $or: [
            { email: { $regex: search, $options: 'i' } },
            { name: { $regex: search, $options: 'i' } },
            { username: { $regex: search, $options: 'i' } },
          ],
        }
      : {};
    const [users, total] = await Promise.all([
      this.users
        .find(filter, { projection: { password: 0, totpSecret: 0 } })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      this.users.countDocuments(filter),
    ]);
    const ids = users.map((u) => u._id);
    const balDocs = ids.length
      ? await this.balances.find({ user: { $in: ids } }).toArray()
      : [];
    const balMap = new Map(balDocs.map((b) => [String(b.user), b.tokenCredits || 0]));
    return {
      total,
      users: users.map((u) => ({
        id: String(u._id),
        email: u.email || '',
        name: u.name || u.username || '',
        role: u.role || 'USER',
        group: u.group || 'default',
        disabled: Boolean(u.disabled),
        tokenCredits: balMap.get(String(u._id)) ?? 0,
        createdAt: u.createdAt,
      })),
    };
  }

  async updateUserFlags(userId, patch) {
    if (!ObjectId.isValid(userId)) return null;
    return this.users.findOneAndUpdate(
      { _id: new ObjectId(userId) },
      { $set: patch },
      { returnDocument: 'after', projection: { password: 0 } },
    );
  }

  async isAdminUser(userId) {
    if (!ObjectId.isValid(userId)) return false;
    const user = await this.users.findOne(
      { _id: new ObjectId(userId) },
      { projection: { role: 1, disabled: 1 } },
    );
    return Boolean(user && user.role === 'ADMIN' && !user.disabled);
  }

  // --- Channels (NewAPI-style upstream pool) ---
  async listChannels({ activeOnly = false } = {}) {
    const filter = activeOnly ? { enabled: { $ne: false } } : {};
    return this.channels.find(filter).sort({ priority: -1, createdAt: -1 }).toArray();
  }

  async upsertChannel(ch) {
    const now = new Date();
    const setFields = {
      name: ch.name,
      type: ch.type || 'openai',
      baseUrl: ch.baseUrl,
      models: Array.isArray(ch.models) ? ch.models : [],
      modelMapping: ch.modelMapping && typeof ch.modelMapping === 'object' ? ch.modelMapping : {},
      priority: Number(ch.priority ?? 10),
      weight: Number(ch.weight ?? 100),
      enabled: ch.enabled !== false,
      note: ch.note || '',
      updatedAt: now,
    };
    if (ch.apiKey) setFields.apiKey = ch.apiKey;
    return this.channels.findOneAndUpdate(
      { id: ch.id },
      {
        $set: setFields,
        $setOnInsert: { id: ch.id, createdAt: now, lastLatencyMs: null, lastTestOk: null },
      },
      { upsert: true, returnDocument: 'after' },
    );
  }

  async updateChannelTest(id, { ok, latencyMs, error = '' }) {
    return this.channels.findOneAndUpdate(
      { id },
      { $set: { lastTestOk: ok, lastLatencyMs: latencyMs, lastTestError: error, lastTestedAt: new Date() } },
      { returnDocument: 'after' },
    );
  }

  async deleteChannel(id) {
    return this.channels.findOneAndDelete({ id });
  }

  // --- User Groups ---
  async seedGroups(defaults) {
    const count = await this.groups.countDocuments();
    if (count > 0) return;
    await this.groups.insertMany(defaults.map((g) => ({ ...g, updatedAt: new Date() })));
  }

  async listGroups() {
    return this.groups.find({}).sort({ discount: 1 }).toArray();
  }

  async upsertGroup(g) {
    return this.groups.findOneAndUpdate(
      { id: g.id },
      {
        $set: {
          name: g.name,
          discount: Number(g.discount ?? 1),
          dailyFreeCredits: Number(g.dailyFreeCredits ?? 0),
          maxConcurrency: Number(g.maxConcurrency ?? 3),
          updatedAt: new Date(),
        },
        $setOnInsert: { id: g.id, createdAt: new Date() },
      },
      { upsert: true, returnDocument: 'after' },
    );
  }

  // --- Model Pricing ---
  async listModelPricing() {
    return this.modelPricing.find({}).sort({ model: 1 }).toArray();
  }

  async upsertModelPricing(p) {
    return this.modelPricing.findOneAndUpdate(
      { model: p.model },
      {
        $set: {
          inputMultiplier: Number(p.inputMultiplier ?? 1),
          outputMultiplier: Number(p.outputMultiplier ?? 1),
          fixedCredits: Number(p.fixedCredits ?? 0),
          enabled: p.enabled !== false,
          updatedAt: new Date(),
        },
        $setOnInsert: { model: p.model, createdAt: new Date() },
      },
      { upsert: true, returnDocument: 'after' },
    );
  }

  async deleteModelPricing(model) {
    return this.modelPricing.findOneAndDelete({ model });
  }

  async getUserGroup(userId) {
    if (!ObjectId.isValid(userId)) {
      return { id: 'default', name: '普通用户', discount: 1.0, dailyFreeCredits: 0 };
    }
    const user = await this.users.findOne({ _id: new ObjectId(userId) }, { projection: { group: 1 } });
    const groupId = user?.group || 'default';
    const group = await this.groups.findOne({ id: groupId });
    return group || { id: 'default', name: '普通用户', discount: 1.0, dailyFreeCredits: 0 };
  }

  async tryDailyCheckin(userId, dateKey, credits) {
    try {
      await this.checkins.insertOne({ userId, dateKey, credits, createdAt: new Date() });
      return true;
    } catch (err) {
      if (err && err.code === 11000) return false;
      throw err;
    }
  }

  async getOrCreateReferral(userId) {
    const existing = await this.referrals.findOne({ userId });
    if (existing) return existing;
    const code = `INV-${String(userId).slice(-6).toUpperCase()}`;
    const doc = { userId, inviteCode: code, invitedBy: null, invitedCount: 0, earnedCredits: 0, createdAt: new Date() };
    try {
      await this.referrals.insertOne(doc);
      return doc;
    } catch {
      return this.referrals.findOne({ userId });
    }
  }

  async claimReferral(userId, inviteCode, bonusCredits = 500) {
    const inviter = await this.referrals.findOne({ inviteCode });
    if (!inviter || inviter.userId === userId) return null;
    await this.getOrCreateReferral(userId);
    const updated = await this.referrals.findOneAndUpdate(
      { userId, invitedBy: null },
      { $set: { invitedBy: inviter.userId, claimedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!updated) return null;
    await this.referrals.updateOne(
      { userId: inviter.userId },
      { $inc: { invitedCount: 1, earnedCredits: bonusCredits } },
    );
    return { inviterId: inviter.userId, bonusCredits };
  }

  async getDashboardStats() {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [
      totalUsers,
      totalImageTasks,
      completedImageTasks,
      paidOrders,
      recentLedger,
      recentChatTx,
    ] = await Promise.all([
      this.users.countDocuments(),
      this.imageTasks.countDocuments(),
      this.imageTasks.countDocuments({ status: 'completed' }),
      this.orders.find({ status: 'paid' }).toArray(),
      this.ledger.find({ createdAt: { $gte: sevenDaysAgo } }).toArray(),
      this.transactions.find({ createdAt: { $gte: sevenDaysAgo } }).toArray(),
    ]);

    const totalRevenueCny = paidOrders.reduce((sum, o) => sum + Number(o.amountCny || 0), 0);

    // Build 7-day daily buckets
    const days = [];
    const dayMap = new Map();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const entry = { date: key, chatSpent: 0, imageSpent: 0, credited: 0 };
      days.push(entry);
      dayMap.set(key, entry);
    }

    const toKey = (dt) => {
      const d = new Date(dt);
      return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    let todaySpent = 0;
    for (const item of recentLedger) {
      const b = dayMap.get(toKey(item.createdAt));
      const delta = Number(item.delta || 0);
      if (b) {
        if (['redeem', 'purchase', 'grant'].includes(item.type) && delta > 0) b.credited += delta;
        if (item.type === 'hold' && delta < 0) b.imageSpent += Math.abs(delta);
        if ((item.type === 'settle' || item.type === 'refund') && delta > 0) {
          b.imageSpent = Math.max(0, b.imageSpent - delta);
        }
      }
      if (new Date(item.createdAt) >= startOfDay && delta < 0) {
        todaySpent += Math.abs(delta);
      }
    }

    const modelTotals = new Map();
    for (const tx of recentChatTx) {
      const val = Math.round(Number(tx.tokenValue || 0));
      if (val >= 0) continue;
      const spent = Math.abs(val);
      const b = dayMap.get(toKey(tx.createdAt));
      if (b) b.chatSpent += spent;
      if (new Date(tx.createdAt) >= startOfDay) todaySpent += spent;
      const m = tx.model || 'unknown';
      modelTotals.set(m, (modelTotals.get(m) || 0) + spent);
    }

    const topModels = Array.from(modelTotals.entries())
      .map(([model, spent]) => ({ model, spent }))
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 6);

    return {
      totalUsers,
      totalImageTasks,
      completedImageTasks,
      paidOrdersCount: paidOrders.length,
      totalRevenueCny,
      todaySpent,
      daily: days,
      topModels,
    };
  }
}

module.exports = { MongoStore };
