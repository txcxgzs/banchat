const mongoose = require('mongoose');
const { logger } = require('@librechat/data-schemas');

const CACHE_TTL_MS = 10_000;
let settingsCache = { at: 0, value: null };
let pricingCache = { at: 0, map: new Map() };
let groupsCache = { at: 0, map: new Map() };

function getDb() {
  return mongoose.connection && mongoose.connection.readyState === 1 ? mongoose.connection.db : null;
}

async function getBillingSettings() {
  const now = Date.now();
  if (now - settingsCache.at < CACHE_TTL_MS && settingsCache.value !== null) {
    return settingsCache.value;
  }
  const db = getDb();
  if (!db) return null;
  try {
    const doc = await db.collection('billing_settings').findOne({ _id: 'global' });
    settingsCache = { at: now, value: doc || {} };
    return settingsCache.value;
  } catch (err) {
    logger.warn('[BanchatBillingBridge] Failed to load billing_settings', err);
    return null;
  }
}

async function getModelPricing(model) {
  if (!model) return null;
  const now = Date.now();
  if (now - pricingCache.at >= CACHE_TTL_MS) {
    const db = getDb();
    if (!db) return null;
    try {
      const docs = await db.collection('billing_model_pricing').find({ enabled: { $ne: false } }).toArray();
      pricingCache = {
        at: now,
        map: new Map(docs.map((d) => [d.model, d])),
      };
    } catch (err) {
      logger.warn('[BanchatBillingBridge] Failed to load billing_model_pricing', err);
      return null;
    }
  }
  return pricingCache.map.get(model) || null;
}

async function getGroupsMap() {
  const now = Date.now();
  if (now - groupsCache.at < CACHE_TTL_MS && groupsCache.map.size > 0) {
    return groupsCache.map;
  }
  const db = getDb();
  if (!db) return new Map();
  try {
    const docs = await db.collection('billing_groups').find({}).toArray();
    groupsCache = {
      at: now,
      map: new Map(docs.map((g) => [g.id, g])),
    };
    return groupsCache.map;
  } catch (err) {
    logger.warn('[BanchatBillingBridge] Failed to load billing_groups', err);
    return new Map();
  }
}

async function getEffectiveUserDiscount(userId) {
  const db = getDb();
  if (!db || !userId) return 1.0;
  try {
    const { ObjectId } = mongoose.Types;
    const idFilter = ObjectId.isValid(String(userId))
      ? { _id: new ObjectId(String(userId)) }
      : { _id: String(userId) };
    const user = await db
      .collection('users')
      .findOne(idFilter, { projection: { group: 1, groupExpiresAt: 1 } });
    let groupId = user?.group || 'default';
    if (groupId !== 'default' && user?.groupExpiresAt && new Date(user.groupExpiresAt) < new Date()) {
      await db
        .collection('users')
        .updateOne(idFilter, { $set: { group: 'default', groupExpiresAt: null } })
        .catch(() => {});
      groupId = 'default';
    }
    const groupsMap = await getGroupsMap();
    const grp = groupsMap.get(groupId);
    const discount = Number(grp?.discount ?? 1.0);
    return Number.isFinite(discount) && discount > 0 && discount <= 1 ? discount : 1.0;
  } catch (err) {
    logger.warn('[BanchatBillingBridge] Failed to resolve user discount', err);
    return 1.0;
  }
}

async function validateInviteCode(code) {
  const norm = String(code || '').trim().toUpperCase();
  if (!norm) return null;
  const db = getDb();
  if (!db) return null;
  try {
    return await db.collection('billing_referrals').findOne({ inviteCode: norm });
  } catch (err) {
    logger.warn('[BanchatBillingBridge] Failed to validate inviteCode', err);
    return null;
  }
}

async function claimInviteOnRegister(newUserId, inviteCode) {
  const norm = String(inviteCode || '').trim().toUpperCase();
  const db = getDb();
  if (!db || !norm || !newUserId) return null;
  try {
    const referrals = db.collection('billing_referrals');
    const balances = db.collection('balances');
    const ledger = db.collection('billing_ledger');

    const inviter = await referrals.findOne({ inviteCode: norm });
    if (!inviter || inviter.userId === String(newUserId)) return null;

    const myCode = `INV-${String(newUserId).slice(-6).toUpperCase()}`;
    await referrals.updateOne(
      { userId: String(newUserId) },
      {
        $setOnInsert: {
          userId: String(newUserId),
          inviteCode: myCode,
          invitedBy: null,
          invitedCount: 0,
          earnedCredits: 0,
          createdAt: new Date(),
        },
      },
      { upsert: true },
    );

    const updated = await referrals.findOneAndUpdate(
      { userId: String(newUserId), invitedBy: null },
      { $set: { invitedBy: inviter.userId, claimedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!updated) return null;

    const settings = await getBillingSettings();
    const bonus = Math.max(0, Number(settings?.referralBonusCredits ?? 500));
    if (bonus <= 0) return { inviterId: inviter.userId, bonusCredits: 0 };

    await referrals.updateOne(
      { userId: inviter.userId },
      { $inc: { invitedCount: 1, earnedCredits: bonus } },
    );

    const creditUser = async (uid) => {
      const { ObjectId } = mongoose.Types;
      const filter = ObjectId.isValid(uid) ? { user: new ObjectId(uid) } : { user: uid };
      const res = await balances.findOneAndUpdate(
        filter,
        {
          $inc: { tokenCredits: bonus },
          $setOnInsert: { ...filter, autoRefillEnabled: false },
        },
        { upsert: true, returnDocument: 'after' },
      );
      return res?.tokenCredits ?? bonus;
    };

    const [inviterBal, myBal] = await Promise.all([creditUser(inviter.userId), creditUser(String(newUserId))]);
    const now = new Date();
    await ledger.insertMany([
      {
        userId: inviter.userId,
        type: 'grant',
        delta: bonus,
        balanceAfter: inviterBal,
        refType: 'referral',
        refId: String(newUserId),
        note: '好友注册邀请奖励',
        createdAt: now,
      },
      {
        userId: String(newUserId),
        type: 'grant',
        delta: bonus,
        balanceAfter: myBal,
        refType: 'referral',
        refId: norm,
        note: `注册绑定邀请码 ${norm} 奖励`,
        createdAt: now,
      },
    ]);
    return { inviterId: inviter.userId, bonusCredits: bonus };
  } catch (err) {
    logger.warn('[BanchatBillingBridge] Failed to claim invite on register', err);
    return null;
  }
}

async function applyDynamicChatPricing(methods, txData) {
  if (!txData || !txData.model) return null;
  const [pricing, discount] = await Promise.all([
    getModelPricing(txData.model),
    getEffectiveUserDiscount(txData.user),
  ]);

  if (!pricing && discount >= 1) {
    return null;
  }

  if (pricing && Number(pricing.fixedCredits) > 0) {
    const fixedAmount = Math.max(1, Math.ceil(Number(pricing.fixedCredits) * discount));
    await methods.createTransaction({
      ...txData,
      tokenType: 'completion',
      rawAmount: -1,
      endpointTokenConfig: {
        ...(txData.endpointTokenConfig || {}),
        [txData.model]: { prompt: 0, completion: fixedAmount },
      },
    });
    return { handled: true };
  }

  const basePrompt = methods.getMultiplier({
    model: txData.model,
    tokenType: 'prompt',
    valueKey: txData.valueKey,
    endpointTokenConfig: txData.endpointTokenConfig,
  });
  const baseCompletion = methods.getMultiplier({
    model: txData.model,
    tokenType: 'completion',
    valueKey: txData.valueKey,
    endpointTokenConfig: txData.endpointTokenConfig,
  });

  const inMult = Number(pricing?.inputMultiplier ?? 1);
  const outMult = Number(pricing?.outputMultiplier ?? 1);
  const scaledPrompt = Math.max(0, Math.round(basePrompt * inMult * discount * 10000) / 10000);
  const scaledCompletion = Math.max(0, Math.round(baseCompletion * outMult * discount * 10000) / 10000);

  return {
    handled: false,
    patchedTxData: {
      ...txData,
      endpointTokenConfig: {
        ...(txData.endpointTokenConfig || {}),
        [txData.model]: {
          prompt: scaledPrompt,
          completion: scaledCompletion,
        },
      },
    },
  };
}

const RETENTION_DAYS = 7;

async function archiveDeletedConversations(conversationIds, userId) {
  if (!Array.isArray(conversationIds) || conversationIds.length === 0) return;
  const db = getDb();
  if (!db) return;
  try {
    const convos = await db
      .collection('conversations')
      .find({ conversationId: { $in: conversationIds } })
      .toArray();
    if (!convos.length) return;
    const msgs = await db
      .collection('messages')
      .find(
        { conversationId: { $in: conversationIds } },
        {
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
        },
      )
      .sort({ createdAt: 1 })
      .toArray();

    const byConvo = new Map();
    for (const m of msgs) {
      if (!byConvo.has(m.conversationId)) byConvo.set(m.conversationId, []);
      byConvo.get(m.conversationId).push(m);
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + RETENTION_DAYS * 86400000);
    const ops = convos.map((c) => {
      const cMsgs = byConvo.get(c.conversationId) || [];
      return {
        updateOne: {
          filter: { conversationId: c.conversationId },
          update: {
            $set: {
              conversationId: c.conversationId,
              title: c.title || '新对话',
              user: String(c.user || userId || ''),
              model: c.model || '',
              endpoint: c.endpoint || '',
              messageCount: cMsgs.length || (Array.isArray(c.messages) ? c.messages.length : 0),
              messages: cMsgs,
              createdAt: c.createdAt || now,
              updatedAt: c.updatedAt || now,
              deletedByUser: true,
              deletedAt: now,
              expiresAt,
            },
          },
          upsert: true,
        },
      };
    });
    if (ops.length > 0) {
      await db.collection('billing_deleted_conversations').bulkWrite(ops, { ordered: false });
    }
  } catch (err) {
    logger.warn('[BanchatBillingBridge] Failed to archive deleted conversations', err);
  }
}

module.exports = {
  getBillingSettings,
  getModelPricing,
  getEffectiveUserDiscount,
  validateInviteCode,
  claimInviteOnRegister,
  applyDynamicChatPricing,
  archiveDeletedConversations,
};
