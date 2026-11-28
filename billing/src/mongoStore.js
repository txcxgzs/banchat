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
    this.emailVerifications = db.collection('email_verifications');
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
    this.coupons = db.collection('billing_coupons');
    this.conversations = db.collection('conversations');
    this.messages = db.collection('messages');
    this.deletedConversations = db.collection('billing_deleted_conversations');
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
      this.coupons.createIndex({ code: 1 }, { unique: true }),
      this.deletedConversations.createIndex({ conversationId: 1 }, { unique: true }),
      this.deletedConversations.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.deletedConversations.createIndex({ user: 1, deletedAt: -1 }),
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
    const now = new Date();
    return this.codes.findOneAndUpdate(
      {
        code,
        status: 'unused',
        $or: [{ expiresAt: null }, { expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }],
      },
      { $set: { status: 'used', usedBy: userId, usedAt: now } },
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

  async findUserOrder(orderId, userId) {
    return this.orders.findOne({ orderId, userId });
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
      channelId: model.channelId || '',
      dialect: model.dialect === 'venice' ? 'venice' : model.dialect === 'openai' ? 'openai' : '',
      extraParams:
        model.extraParams && typeof model.extraParams === 'object' && !Array.isArray(model.extraParams)
          ? model.extraParams
          : {},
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
          type: plan.type === 'subscription' ? 'subscription' : 'credits',
          priceCny: Number(plan.priceCny),
          originalPriceCny: plan.originalPriceCny ? Number(plan.originalPriceCny) : null,
          credits: Number(plan.credits),
          grantGroup: String(plan.grantGroup || '').trim(),
          durationDays: Math.max(0, Number(plan.durationDays || 0)),
          badge: String(plan.badge || '').trim(),
          features: Array.isArray(plan.features)
            ? plan.features.map((s) => String(s).trim()).filter(Boolean)
            : [],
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

  async listRedeemCodes({ limit = 30, skip = 0, status = '', batch = '', query = '' } = {}) {
    const clauses = [];
    if (status) clauses.push({ status });
    if (batch) clauses.push({ batch });
    if (query) {
      clauses.push({
        $or: [
          { code: { $regex: query, $options: 'i' } },
          { batch: { $regex: query, $options: 'i' } },
          { usedBy: { $regex: query, $options: 'i' } },
        ],
      });
    }
    const filter = clauses.length ? { $and: clauses } : {};
    const [codes, total, batches] = await Promise.all([
      this.codes.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      this.codes.countDocuments(filter),
      this.codes.distinct('batch', { batch: { $nin: ['', null] } }),
    ]);
    return { codes, total, batches };
  }

  async deleteRedeemCode(code) {
    return this.codes.findOneAndDelete({ code, status: 'unused' });
  }

  async listRecentOrders({ limit = 30, skip = 0, status = '', query = '' } = {}) {
    const clauses = [];
    if (status) clauses.push({ status });
    if (query) {
      const matchedUsers = this.users
        ? await this.users
            .find(
              {
                $or: [
                  { email: { $regex: query, $options: 'i' } },
                  { name: { $regex: query, $options: 'i' } },
                ],
              },
              { projection: { _id: 1 } },
            )
            .limit(50)
            .toArray()
        : [];
      const matchedIds = matchedUsers.map((u) => String(u._id));
      const orList = [
        { orderId: { $regex: query, $options: 'i' } },
        { userId: { $regex: query, $options: 'i' } },
        { planId: { $regex: query, $options: 'i' } },
      ];
      if (matchedIds.length > 0) {
        orList.push({ userId: { $in: matchedIds } });
      }
      clauses.push({ $or: orList });
    }
    const filter = clauses.length ? { $and: clauses } : {};
    const [orders, total] = await Promise.all([
      this.orders.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
      this.orders.countDocuments(filter),
    ]);
    const validUserIds = [
      ...new Set(orders.map((o) => String(o.userId || '')).filter((id) => ObjectId.isValid(id))),
    ].map((id) => new ObjectId(id));
    let userMap = new Map();
    if (validUserIds.length > 0 && this.users) {
      const userDocs = await this.users
        .find({ _id: { $in: validUserIds } }, { projection: { email: 1, name: 1, username: 1 } })
        .toArray();
      userMap = new Map(userDocs.map((u) => [String(u._id), u]));
    }
    const enriched = orders.map((o) => {
      const u = userMap.get(String(o.userId || ''));
      return {
        ...o,
        userEmail: u?.email || '',
        userName: u?.name || u?.username || '',
      };
    });
    return { orders: enriched, total };
  }

  async cancelOrder(orderId) {
    return this.orders.findOneAndUpdate(
      { orderId, status: 'pending' },
      { $set: { status: 'cancelled', cancelledAt: new Date() } },
      { returnDocument: 'after' },
    );
  }

  async listUserOrders(userId, limit = 30) {
    return this.orders.find({ userId }).sort({ createdAt: -1 }).limit(limit).toArray();
  }

  async listAllLedger({ limit = 30, skip = 0, type = '', userId = '', query = '', source = 'all' } = {}) {
    const enrichUserMap = async (ids) => {
      const validIds = [...new Set(ids.map((id) => String(id || '')).filter((id) => ObjectId.isValid(id)))].map(
        (id) => new ObjectId(id),
      );
      if (!validIds.length || !this.users) return new Map();
      const userDocs = await this.users
        .find({ _id: { $in: validIds } }, { projection: { email: 1, name: 1, username: 1, group: 1 } })
        .toArray();
      return new Map(userDocs.map((u) => [String(u._id), u]));
    };

    const effectiveSource = type === 'chat' ? 'chat' : source;

    if (effectiveSource === 'billing') {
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
      const userMap = await enrichUserMap(logs.map((l) => l.userId));
      const enrichedLogs = logs.map((l) => {
        const u = userMap.get(String(l.userId || ''));
        return {
          ...l,
          source: 'billing',
          userEmail: u?.email || '',
          userName: u?.name || u?.username || '',
          userGroup: u?.group || '',
        };
      });
      return { logs: enrichedLogs, total };
    }

    if (effectiveSource === 'chat') {
      const filter = { tokenValue: { $ne: 0 } };
      if (userId) Object.assign(filter, toUserFilter(userId));
      if (query) {
        filter.$or = [
          { model: { $regex: query, $options: 'i' } },
          { conversationId: { $regex: query, $options: 'i' } },
          { context: { $regex: query, $options: 'i' } },
        ];
      }
      const [txs, total] = await Promise.all([
        this.transactions.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
        this.transactions.countDocuments(filter),
      ]);
      const userMap = await enrichUserMap(txs.map((t) => t.user));
      const logs = txs.map((tx) => {
        const uid = String(tx.user || '');
        const u = userMap.get(uid);
        const tokens = Math.abs(Number(tx.rawAmount || 0));
        const isPrompt = tx.tokenType === 'prompt';
        const isCompletion = tx.tokenType === 'completion';
        const phase = isPrompt ? '输入' : isCompletion ? '输出' : tx.context || '系统';
        const note = [tx.model || '对话', phase, tokens > 0 && (isPrompt || isCompletion) ? `${tokens} tokens` : '']
          .filter(Boolean)
          .join(' · ');
        return {
          source: 'chat',
          type: tx.tokenType === 'credits' ? 'grant' : 'chat',
          userId: uid,
          userEmail: u?.email || '',
          userName: u?.name || u?.username || '',
          userGroup: u?.group || '',
          model: tx.model || null,
          tokens: isPrompt || isCompletion ? tokens : null,
          delta: Math.round(Number(tx.tokenValue || 0)),
          balanceAfter: null,
          note,
          refId: tx.conversationId || '',
          createdAt: tx.createdAt,
        };
      });
      return { logs, total };
    }

    // Combined ('all')
    const fetchCap = Math.min(500, skip + limit + 50);
    const billingFilter = {};
    if (type) billingFilter.type = type;
    if (userId) billingFilter.userId = userId;
    if (query) {
      billingFilter.$or = [
        { userId: { $regex: query, $options: 'i' } },
        { note: { $regex: query, $options: 'i' } },
        { refId: { $regex: query, $options: 'i' } },
      ];
    }

    const includeChat = !type || type === 'grant';
    const chatFilter = { tokenValue: { $ne: 0 } };
    if (type === 'grant') chatFilter.tokenType = 'credits';
    if (userId) Object.assign(chatFilter, toUserFilter(userId));
    if (query) {
      chatFilter.$or = [
        { model: { $regex: query, $options: 'i' } },
        { conversationId: { $regex: query, $options: 'i' } },
        { context: { $regex: query, $options: 'i' } },
      ];
    }

    const [billingDocs, billingTotal, chatDocs, chatTotal] = await Promise.all([
      this.ledger.find(billingFilter).sort({ createdAt: -1 }).limit(fetchCap).toArray(),
      this.ledger.countDocuments(billingFilter),
      includeChat ? this.transactions.find(chatFilter).sort({ createdAt: -1 }).limit(fetchCap).toArray() : Promise.resolve([]),
      includeChat ? this.transactions.countDocuments(chatFilter) : Promise.resolve(0),
    ]);

    const normalizedBilling = billingDocs.map((l) => ({
      ...l,
      source: 'billing',
      model: null,
      tokens: null,
    }));
    const normalizedChat = chatDocs.map((tx) => {
      const tokens = Math.abs(Number(tx.rawAmount || 0));
      const isPrompt = tx.tokenType === 'prompt';
      const isCompletion = tx.tokenType === 'completion';
      const phase = isPrompt ? '输入' : isCompletion ? '输出' : tx.context || '系统';
      const note = [tx.model || '对话', phase, tokens > 0 && (isPrompt || isCompletion) ? `${tokens} tokens` : '']
        .filter(Boolean)
        .join(' · ');
      return {
        source: 'chat',
        type: tx.tokenType === 'credits' ? 'grant' : 'chat',
        userId: String(tx.user || ''),
        model: tx.model || null,
        tokens: isPrompt || isCompletion ? tokens : null,
        delta: Math.round(Number(tx.tokenValue || 0)),
        balanceAfter: null,
        note,
        refId: tx.conversationId || '',
        createdAt: tx.createdAt,
      };
    });

    const merged = [...normalizedBilling, ...normalizedChat].sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
    );
    const paged = merged.slice(skip, skip + limit);
    const userMap = await enrichUserMap(paged.map((l) => l.userId));
    const logs = paged.map((l) => {
      const u = userMap.get(String(l.userId || ''));
      return {
        ...l,
        userEmail: u?.email || '',
        userName: u?.name || u?.username || '',
        userGroup: u?.group || '',
      };
    });
    return { logs, total: billingTotal + chatTotal };
  }

  async listAllImageTasks({ limit = 60, status = '' } = {}) {
    const filter = status ? { status } : {};
    return this.imageTasks.find(filter).sort({ createdAt: -1 }).limit(limit).toArray();
  }

  async listUsers({ search = '', group = '', status = '', sort = 'createdAt', limit = 30, skip = 0 } = {}) {
    const clauses = [];
    if (search) {
      clauses.push({
        $or: [
          { email: { $regex: search, $options: 'i' } },
          { name: { $regex: search, $options: 'i' } },
          { username: { $regex: search, $options: 'i' } },
        ],
      });
    }
    if (group) {
      if (group === 'default') {
        clauses.push({ $or: [{ group: 'default' }, { group: null }, { group: '' }, { group: { $exists: false } }] });
      } else {
        clauses.push({ group });
      }
    }
    if (status === 'disabled') {
      clauses.push({ disabled: true });
    } else if (status === 'active') {
      clauses.push({ disabled: { $ne: true } });
    }
    const filter = clauses.length ? { $and: clauses } : {};
    const total = await this.users.countDocuments(filter);

    let users;
    let balMap;
    if (sort === 'credits') {
      const allMatched = await this.users
        .find(filter, { projection: { password: 0, totpSecret: 0 } })
        .toArray();
      const allIds = allMatched.map((u) => u._id);
      const balDocs = allIds.length ? await this.balances.find({ user: { $in: allIds } }).toArray() : [];
      balMap = new Map(balDocs.map((b) => [String(b.user), b.tokenCredits || 0]));
      allMatched.sort((a, b) => (balMap.get(String(b._id)) ?? 0) - (balMap.get(String(a._id)) ?? 0));
      users = allMatched.slice(skip, skip + limit);
    } else {
      users = await this.users
        .find(filter, { projection: { password: 0, totpSecret: 0 } })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray();
      const ids = users.map((u) => u._id);
      const balDocs = ids.length ? await this.balances.find({ user: { $in: ids } }).toArray() : [];
      balMap = new Map(balDocs.map((b) => [String(b.user), b.tokenCredits || 0]));
    }

    return {
      total,
      users: users.map((u) => ({
        id: String(u._id),
        email: u.email || '',
        name: u.name || u.username || '',
        role: u.role || 'USER',
        group: u.group || 'default',
        groupExpiresAt: u.groupExpiresAt || null,
        disabled: Boolean(u.disabled),
        tokenCredits: balMap.get(String(u._id)) ?? 0,
        createdAt: u.createdAt,
      })),
    };
  }

  async isUserDisabled(userId) {
    if (!ObjectId.isValid(userId)) return false;
    const user = await this.users.findOne(
      { _id: new ObjectId(userId) },
      { projection: { disabled: 1 } },
    );
    return Boolean(user && user.disabled);
  }

  async setUserGroupWithExpiry(userId, groupId, durationDays = 0) {
    if (!ObjectId.isValid(userId)) return null;
    const oid = new ObjectId(userId);
    const existing = await this.users.findOne(
      { _id: oid },
      { projection: { group: 1, groupExpiresAt: 1 } },
    );
    if (!existing) return null;
    let groupExpiresAt = null;
    const days = Number(durationDays || 0);
    if (days > 0) {
      const now = new Date();
      const base =
        existing.group === groupId && existing.groupExpiresAt && new Date(existing.groupExpiresAt) > now
          ? new Date(existing.groupExpiresAt)
          : now;
      groupExpiresAt = new Date(base.getTime() + days * 86400000);
    }
    return this.users.findOneAndUpdate(
      { _id: oid },
      { $set: { group: groupId, groupExpiresAt } },
      { returnDocument: 'after', projection: { password: 0 } },
    );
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
    // Explicit re-enable clears the circuit-breaker state: toggling a channel
    // back on via the admin UI is always an operator decision.
    const setFields = {
      name: ch.name,
      type: ch.type || 'openai',
      dialect: ch.dialect === 'venice' ? 'venice' : 'openai',
      baseUrl: ch.baseUrl,
      models: Array.isArray(ch.models) ? ch.models : [],
      modelMapping: ch.modelMapping && typeof ch.modelMapping === 'object' ? ch.modelMapping : {},
      extraParams:
        ch.extraParams && typeof ch.extraParams === 'object' && !Array.isArray(ch.extraParams)
          ? ch.extraParams
          : {},
      priority: Number(ch.priority ?? 10),
      weight: Number(ch.weight ?? 100),
      enabled: ch.enabled !== false,
      note: ch.note || '',
      updatedAt: now,
    };
    if (ch.enabled === true) {
      setFields.autoDisabled = false;
      setFields.consecutiveFailures = 0;
    }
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
    const setFields = {
      lastTestOk: ok,
      lastLatencyMs: latencyMs,
      lastTestError: error,
      lastTestedAt: new Date(),
    };
    if (ok) {
      // A passing probe (manual speed test or the recovery loop) heals the
      // channel: reset the failure streak and bring back auto-disabled ones.
      setFields.consecutiveFailures = 0;
      const doc = await this.channels.findOne({ id }, { projection: { autoDisabled: 1, enabled: 1 } });
      if (doc && doc.autoDisabled === true && doc.enabled === false) {
        setFields.enabled = true;
        setFields.autoDisabled = false;
      }
    }
    return this.channels.findOneAndUpdate(
      { id },
      { $set: setFields },
      { returnDocument: 'after' },
    );
  }

  async incrementChannelStats(channelId, { ok = true } = {}) {
    if (ok) {
      return this.channels.updateOne(
        { id: channelId },
        {
          $inc: { requestCount: 1 },
          $set: { consecutiveFailures: 0, lastUsedAt: new Date() },
        },
      );
    }
    // Circuit breaker: after N consecutive failures an enabled channel trips
    // itself off (autoDisabled) so traffic stops hitting a dead upstream while
    // the recovery loop probes it back to life.
    const FAILURE_THRESHOLD = 5;
    const doc = await this.channels.findOne(
      { id: channelId, enabled: { $ne: false }, autoDisabled: { $ne: true } },
      { projection: { consecutiveFailures: 1 } },
    );
    if (!doc) {
      return null;
    }
    const failures = Number(doc.consecutiveFailures || 0) + 1;
    const set = { consecutiveFailures: failures, lastFailedAt: new Date() };
    if (failures >= FAILURE_THRESHOLD) {
      set.enabled = false;
      set.autoDisabled = true;
      set.autoDisabledAt = new Date();
    }
    return this.channels.updateOne(
      { id: channelId },
      {
        $inc: { requestCount: 1, errorCount: 1 },
        $set: set,
      },
    );
  }

  async listAutoDisabledChannels() {
    return this.channels.find({ autoDisabled: true, enabled: false }).toArray();
  }

  async reEnableChannel(id) {
    return this.channels.updateOne(
      { id },
      {
        $set: {
          enabled: true,
          autoDisabled: false,
          consecutiveFailures: 0,
          recoveredAt: new Date(),
        },
      },
    );
  }

  async countActiveImageTasks(userId) {
    return this.imageTasks.countDocuments({ userId, status: 'processing' });
  }

  async deleteChannel(id) {
    return this.channels.findOneAndDelete({ id });
  }

  // --- Registration email verification codes ---
  async findLastEmailCode(email) {
    return this.emailVerifications
      .find({ email })
      .sort({ createdAt: -1 })
      .limit(1)
      .toArray()
      .then((docs) => docs[0] || null);
  }

  async createEmailCode(doc) {
    await this.emailVerifications.insertOne(doc);
    return doc;
  }

  /** Single-consume: the first request that matches an unconsumed, unexpired,
   *  under-attempt-limit code wins; everyone else loses the code. */
  async consumeEmailCode({ email, codeHash, maxAttempts }) {
    const now = new Date();
    return this.emailVerifications.findOneAndUpdate(
      {
        email,
        codeHash,
        consumedAt: null,
        expiresAt: { $gt: now },
        attempts: { $lt: maxAttempts },
      },
      { $set: { consumedAt: now } },
      { returnDocument: 'after' },
    );
  }

  async bumpEmailCodeAttempts(email, codeHash) {
    return this.emailVerifications.updateOne(
      { email, codeHash, consumedAt: null, expiresAt: { $gt: new Date() } },
      { $inc: { attempts: 1 } },
    );
  }

  async deleteEmailCodesFor(email) {
    return this.emailVerifications.deleteMany({ email });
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
          storageQuotaMb: Math.max(0, Number(g.storageQuotaMb ?? 50)),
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

  /** The per-message billing record LibreChat's balance system wrote for one reply. */
  async findMessageTransaction(userId, messageId) {
    if (!messageId) return null;
    return this.transactions.findOne(
      { ...toUserFilter(userId), messageId, context: 'message' },
      { sort: { createdAt: -1 } },
    );
  }

  async upsertModelPricing(p) {
    return this.modelPricing.findOneAndUpdate(
      { model: p.model },
      {
        $set: {
          inputMultiplier: Number(p.inputMultiplier ?? 1),
          outputMultiplier: Number(p.outputMultiplier ?? 1),
          fixedCredits: Number(p.fixedCredits ?? 0),
          costPer1kInput: Number(p.costPer1kInput ?? 0),
          costPer1kOutput: Number(p.costPer1kOutput ?? 0),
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
    const fallback = {
      id: 'default',
      name: '普通用户',
      discount: 1.0,
      dailyFreeCredits: 0,
      maxConcurrency: 3,
      storageQuotaMb: 50,
    };
    if (!ObjectId.isValid(userId)) {
      return fallback;
    }
    const oid = new ObjectId(userId);
    const user = await this.users.findOne({ _id: oid }, { projection: { group: 1, groupExpiresAt: 1 } });
    let groupId = user?.group || 'default';
    let expiresAt = user?.groupExpiresAt || null;
    if (groupId !== 'default' && expiresAt && new Date(expiresAt) < new Date()) {
      await this.users.updateOne({ _id: oid }, { $set: { group: 'default', groupExpiresAt: null } });
      groupId = 'default';
      expiresAt = null;
    }
    const group = await this.groups.findOne({ id: groupId });
    const resolved = group || (await this.groups.findOne({ id: 'default' })) || fallback;
    return { ...resolved, expiresAt };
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

  async addReferralEarnings(inviterId, credits) {
    if (!inviterId || credits <= 0) return;
    await this.referrals.updateOne(
      { userId: inviterId },
      { $inc: { earnedCredits: credits } },
    );
  }

  // --- Coupons ---
  async listCoupons() {
    return this.coupons.find({}).sort({ createdAt: -1 }).toArray();
  }

  async upsertCoupon(c) {
    const now = new Date();
    const code = String(c.code || '').trim().toUpperCase();
    return this.coupons.findOneAndUpdate(
      { code },
      {
        $set: {
          code,
          discountType: c.discountType === 'fixed' ? 'fixed' : 'percent',
          discountValue: Number(c.discountValue ?? 0),
          minAmountCny: Math.max(0, Number(c.minAmountCny ?? 0)),
          maxUses: Math.max(0, Number(c.maxUses ?? 0)),
          expiresAt: c.expiresAt ? new Date(c.expiresAt) : null,
          enabled: c.enabled !== false,
          note: String(c.note || '').trim(),
          updatedAt: now,
        },
        $setOnInsert: { usedCount: 0, createdAt: now },
      },
      { upsert: true, returnDocument: 'after' },
    );
  }

  async deleteCoupon(code) {
    return this.coupons.findOneAndDelete({ code: String(code || '').trim().toUpperCase() });
  }

  async findValidCoupon(code, amountCny) {
    const norm = String(code || '').trim().toUpperCase();
    if (!norm) return null;
    const c = await this.coupons.findOne({ code: norm });
    if (!c || c.enabled === false) return null;
    if (c.expiresAt && new Date(c.expiresAt) <= new Date()) return null;
    if (c.maxUses > 0 && (c.usedCount || 0) >= c.maxUses) return null;
    if (Number(amountCny) < Number(c.minAmountCny || 0)) return null;
    return c;
  }

  async incrementCouponUse(code) {
    const norm = String(code || '').trim().toUpperCase();
    return this.coupons.findOneAndUpdate(
      {
        code: norm,
        enabled: { $ne: false },
        $or: [
          { maxUses: 0 },
          { maxUses: { $exists: false } },
          { $expr: { $lt: [{ $ifNull: ['$usedCount', 0] }, '$maxUses'] } },
        ],
      },
      { $inc: { usedCount: 1 } },
      { returnDocument: 'after' },
    );
  }

  async getUserStorageUsageBytes(userId) {
    const agg = await this.imageTasks
      .aggregate([
        { $match: { userId, status: 'completed', storageMode: { $ne: 'local' } } },
        { $group: { _id: null, usedBytes: { $sum: { $ifNull: ['$totalBytes', 0] } }, cloudCount: { $sum: 1 } } },
      ])
      .toArray();
    return {
      usedBytes: Number(agg[0]?.usedBytes || 0),
      cloudCount: Number(agg[0]?.cloudCount || 0),
    };
  }

  async listAdminConversations({ search = '', userId = '', scope = 'all', limit = 25, skip = 0 } = {}) {
    const clauses = [];
    if (userId) clauses.push({ user: userId });
    if (search) {
      const matchedUsers = this.users
        ? await this.users
            .find(
              {
                $or: [
                  { email: { $regex: search, $options: 'i' } },
                  { name: { $regex: search, $options: 'i' } },
                ],
              },
              { projection: { _id: 1 } },
            )
            .limit(50)
            .toArray()
        : [];
      const matchedIds = matchedUsers.map((u) => String(u._id));
      const orList = [
        { title: { $regex: search, $options: 'i' } },
        { model: { $regex: search, $options: 'i' } },
        { conversationId: { $regex: search, $options: 'i' } },
      ];
      if (matchedIds.length > 0) orList.push({ user: { $in: matchedIds } });
      clauses.push({ $or: orList });
    }
    const filter = clauses.length ? { $and: clauses } : {};
    const fetchCap = Math.min(500, skip + limit + 50);

    const [activeDocs, activeTotal, deletedDocs, deletedTotal] = await Promise.all([
      scope === 'deleted'
        ? Promise.resolve([])
        : this.conversations
            .find(filter)
            .sort({ updatedAt: -1 })
            .skip(scope === 'active' ? skip : 0)
            .limit(scope === 'active' ? limit : fetchCap)
            .toArray(),
      scope === 'deleted' ? Promise.resolve(0) : this.conversations.countDocuments(filter),
      scope === 'active'
        ? Promise.resolve([])
        : this.deletedConversations
            .find(filter, { projection: { messages: 0 } })
            .sort({ deletedAt: -1 })
            .skip(scope === 'deleted' ? skip : 0)
            .limit(scope === 'deleted' ? limit : fetchCap)
            .toArray(),
      scope === 'active' ? Promise.resolve(0) : this.deletedConversations.countDocuments(filter),
    ]);

    let pageDocs;
    let total;
    if (scope === 'active') {
      pageDocs = activeDocs;
      total = activeTotal;
    } else if (scope === 'deleted') {
      pageDocs = deletedDocs;
      total = deletedTotal;
    } else {
      const merged = [...activeDocs, ...deletedDocs].sort(
        (a, b) =>
          new Date(b.deletedAt || b.updatedAt || b.createdAt || 0).getTime() -
          new Date(a.deletedAt || a.updatedAt || a.createdAt || 0).getTime(),
      );
      pageDocs = merged.slice(skip, skip + limit);
      total = activeTotal + deletedTotal;
    }

    const validUserIds = [
      ...new Set(pageDocs.map((c) => String(c.user || '')).filter((id) => ObjectId.isValid(id))),
    ].map((id) => new ObjectId(id));
    let userMap = new Map();
    if (validUserIds.length > 0 && this.users) {
      const userDocs = await this.users
        .find({ _id: { $in: validUserIds } }, { projection: { email: 1, name: 1, username: 1 } })
        .toArray();
      userMap = new Map(userDocs.map((u) => [String(u._id), u]));
    }

    return {
      total,
      conversations: pageDocs.map((c) => {
        const u = userMap.get(String(c.user || ''));
        return {
          conversationId: c.conversationId,
          title: c.title || '新对话',
          userId: String(c.user || ''),
          userEmail: u?.email || '',
          userName: u?.name || u?.username || '',
          model: c.model || '',
          endpoint: c.endpoint || '',
          messageCount:
            typeof c.messageCount === 'number'
              ? c.messageCount
              : Array.isArray(c.messages)
                ? c.messages.length
                : 0,
          deletedByUser: Boolean(c.deletedByUser),
          deletedAt: c.deletedAt || null,
          expiresAt: c.expiresAt || null,
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
        };
      }),
    };
  }

  async getConversationMessages(conversationId, userId = null) {
    const filter = userId ? { conversationId, user: userId } : { conversationId };
    const activeMsgs = await this.messages
      .find(filter, {
        projection: {
          messageId: 1,
          conversationId: 1,
          sender: 1,
          text: 1,
          isCreatedByUser: 1,
          model: 1,
          endpoint: 1,
          tokenCount: 1,
          createdAt: 1,
        },
      })
      .sort({ createdAt: 1 })
      .limit(500)
      .toArray();
    if (activeMsgs.length > 0 || userId) {
      return activeMsgs;
    }
    const deletedDoc = await this.deletedConversations.findOne({ conversationId });
    return Array.isArray(deletedDoc?.messages) ? deletedDoc.messages : [];
  }

  async deleteAdminConversation(conversationId) {
    const [res, delRes] = await Promise.all([
      this.conversations.findOneAndDelete({ conversationId }),
      this.deletedConversations.findOneAndDelete({ conversationId }),
    ]);
    await this.messages.deleteMany({ conversationId });
    return res || delRes;
  }

  async exportUserConversations(userId, limit = 100) {
    const convos = await this.conversations
      .find({ user: userId })
      .sort({ updatedAt: -1 })
      .limit(limit)
      .toArray();
    if (!convos.length) return [];
    const ids = convos.map((c) => c.conversationId);
    const msgs = await this.messages
      .find(
        { conversationId: { $in: ids }, user: userId },
        {
          projection: {
            messageId: 1,
            conversationId: 1,
            sender: 1,
            text: 1,
            isCreatedByUser: 1,
            model: 1,
            tokenCount: 1,
            createdAt: 1,
          },
        },
      )
      .sort({ createdAt: 1 })
      .toArray();
    const byConvo = new Map();
    for (const m of msgs) {
      if (!byConvo.has(m.conversationId)) byConvo.set(m.conversationId, []);
      byConvo.get(m.conversationId).push({
        messageId: m.messageId,
        sender: m.sender || '',
        text: m.text || '',
        isCreatedByUser: Boolean(m.isCreatedByUser),
        model: m.model || null,
        tokenCount: m.tokenCount ?? null,
        createdAt: m.createdAt,
      });
    }
    return convos.map((c) => ({
      conversationId: c.conversationId,
      title: c.title || '新对话',
      model: c.model || '',
      endpoint: c.endpoint || '',
      updatedAt: c.updatedAt || c.createdAt,
      messages: byConvo.get(c.conversationId) || [],
    }));
  }

  async getDashboardStats({ days: requestedDays = 7 } = {}) {
    const rangeDays = Math.min(Math.max(Number(requestedDays) || 7, 1), 90);
    const now = new Date();
    const rangeStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (rangeDays - 1));
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [
      totalUsers,
      newUsersDocs,
      totalImageTasks,
      completedImageTasks,
      failedImageTasks,
      paidRevenueAgg,
      payingUsersDistinct,
      pendingOrdersCount,
      rangePaidOrders,
      recentLedger,
      recentChatTx,
      channels,
    ] = await Promise.all([
      this.users.countDocuments(),
      this.users.find({ createdAt: { $gte: rangeStart } }, { projection: { createdAt: 1 } }).toArray(),
      this.imageTasks.countDocuments(),
      this.imageTasks.countDocuments({ status: 'completed' }),
      this.imageTasks.countDocuments({ status: 'failed' }),
      this.orders
        .aggregate([
          { $match: { status: 'paid' } },
          { $group: { _id: null, total: { $sum: '$amountCny' }, count: { $sum: 1 } } },
        ])
        .toArray(),
      this.orders.distinct('userId', { status: 'paid' }),
      this.orders.countDocuments({ status: 'pending' }),
      this.orders.find({ status: 'paid', createdAt: { $gte: rangeStart } }).toArray(),
      this.ledger.find({ createdAt: { $gte: rangeStart } }).toArray(),
      this.transactions.find({ createdAt: { $gte: rangeStart } }).toArray(),
      this.channels.find({}, { projection: { enabled: 1, lastTestOk: 1 } }).toArray(),
    ]);

    const totalRevenueCny = Number(paidRevenueAgg[0]?.total || 0);
    const paidOrdersCount = Number(paidRevenueAgg[0]?.count || 0);
    const payingUsersCount = payingUsersDistinct.length;
    const conversionRate = totalUsers > 0 ? Math.round((payingUsersCount / totalUsers) * 1000) / 10 : 0;
    const arpu = payingUsersCount > 0 ? Math.round((totalRevenueCny / payingUsersCount) * 100) / 100 : 0;

    const days = [];
    const dayMap = new Map();
    const pad2 = (n) => String(n).padStart(2, '0');
    const toIsoKey = (dt) => {
      const d = new Date(dt);
      return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    };

    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const isoDate = toIsoKey(d);
      const date = `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      const entry = {
        date,
        isoDate,
        revenueCny: 0,
        newUsers: 0,
        chatSpent: 0,
        imageSpent: 0,
        credited: 0,
      };
      days.push(entry);
      dayMap.set(isoDate, entry);
    }

    for (const u of newUsersDocs) {
      const b = dayMap.get(toIsoKey(u.createdAt));
      if (b) b.newUsers += 1;
    }

    let rangeRevenueCny = 0;
    let todayRevenueCny = 0;
    for (const o of rangePaidOrders) {
      const amt = Number(o.amountCny || 0);
      rangeRevenueCny += amt;
      const dt = o.paidAt || o.createdAt;
      if (dt && new Date(dt) >= startOfDay) todayRevenueCny += amt;
      const b = dt ? dayMap.get(toIsoKey(dt)) : null;
      if (b) b.revenueCny = Math.round((b.revenueCny + amt) * 100) / 100;
    }

    let todaySpent = 0;
    let rangeSpent = 0;
    const activeUserSet = new Set();
    const userTotals = new Map();

    for (const item of recentLedger) {
      const b = dayMap.get(toIsoKey(item.createdAt));
      const delta = Number(item.delta || 0);
      const uid = String(item.userId || '');
      if (b) {
        if (['redeem', 'purchase', 'grant'].includes(item.type) && delta > 0) b.credited += delta;
        if (item.type === 'hold' && delta < 0) b.imageSpent += Math.abs(delta);
        if ((item.type === 'settle' || item.type === 'refund') && delta > 0) {
          b.imageSpent = Math.max(0, b.imageSpent - delta);
        }
      }
      if (delta < 0) {
        const spent = Math.abs(delta);
        rangeSpent += spent;
        if (new Date(item.createdAt) >= startOfDay) todaySpent += spent;
        if (uid) {
          activeUserSet.add(uid);
          userTotals.set(uid, (userTotals.get(uid) || 0) + spent);
        }
      } else if ((item.type === 'settle' || item.type === 'refund') && delta > 0) {
        rangeSpent = Math.max(0, rangeSpent - delta);
        if (new Date(item.createdAt) >= startOfDay) todaySpent = Math.max(0, todaySpent - delta);
        if (uid) userTotals.set(uid, Math.max(0, (userTotals.get(uid) || 0) - delta));
      }
    }

    const modelTotals = new Map();
    for (const tx of recentChatTx) {
      const val = Math.round(Number(tx.tokenValue || 0));
      if (val >= 0) continue;
      const spent = Math.abs(val);
      rangeSpent += spent;
      const b = dayMap.get(toIsoKey(tx.createdAt));
      if (b) b.chatSpent += spent;
      if (new Date(tx.createdAt) >= startOfDay) todaySpent += spent;
      const uid = String(tx.user || '');
      if (uid) {
        activeUserSet.add(uid);
        userTotals.set(uid, (userTotals.get(uid) || 0) + spent);
      }
      const m = tx.model || 'unknown';
      const prev = modelTotals.get(m) || { spent: 0, calls: 0 };
      prev.spent += spent;
      if (tx.tokenType === 'completion' || !tx.tokenType) prev.calls += 1;
      modelTotals.set(m, prev);
    }

    const topModels = Array.from(modelTotals.entries())
      .map(([model, info]) => ({ model, spent: info.spent, calls: info.calls }))
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 8);

    const topUserEntries = Array.from(userTotals.entries())
      .map(([userId, spent]) => ({ userId, spent }))
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 6);

    const validTopIds = topUserEntries
      .map((e) => e.userId)
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));
    let topUserMap = new Map();
    if (validTopIds.length > 0 && this.users) {
      const uDocs = await this.users
        .find({ _id: { $in: validTopIds } }, { projection: { email: 1, name: 1, username: 1, group: 1 } })
        .toArray();
      topUserMap = new Map(uDocs.map((u) => [String(u._id), u]));
    }
    const topUsers = topUserEntries.map((e) => {
      const u = topUserMap.get(e.userId);
      return {
        userId: e.userId,
        email: u?.email || '',
        name: u?.name || u?.username || '',
        group: u?.group || 'default',
        spent: e.spent,
      };
    });

    const channelSummary = {
      total: channels.length,
      enabled: channels.filter((c) => c.enabled !== false).length,
      healthy: channels.filter((c) => c.enabled !== false && c.lastTestOk === true).length,
      unhealthy: channels.filter((c) => c.enabled !== false && c.lastTestOk === false).length,
    };

    return {
      rangeDays,
      totalUsers,
      newUsersInRange: newUsersDocs.length,
      activeUsersInRange: activeUserSet.size,
      payingUsersCount,
      conversionRate,
      totalImageTasks,
      completedImageTasks,
      failedImageTasks,
      paidOrdersCount,
      pendingOrdersCount,
      totalRevenueCny: Math.round(totalRevenueCny * 100) / 100,
      rangeRevenueCny: Math.round(rangeRevenueCny * 100) / 100,
      todayRevenueCny: Math.round(todayRevenueCny * 100) / 100,
      arpu,
      todaySpent,
      rangeSpent,
      daily: days,
      topModels,
      topUsers,
      channelSummary,
    };
  }
}

module.exports = { MongoStore };
