const mongoose = require('mongoose');
const { logger } = require('@librechat/data-schemas');

/**
 * Banchat membership gate. Some storefront models (e.g. uncensored flagships)
 * are sold as membership perks: the admin maps model ids or modelSpec names to
 * the user groups allowed to use them in billing settings (`premiumModels`).
 * This gate runs before any chat request proceeds on /api/agents/chat and
 * rejects members-out users with a clear, actionable error.
 *
 * The config lives in the billing service's settings document (same Mongo db),
 * read through the native driver and cached briefly so admin changes take
 * effect within a minute without a restart.
 */

const CACHE_TTL_MS = 60_000;
let cache = { at: 0, premium: {} };

async function getPremiumConfig() {
  if (Date.now() - cache.at < CACHE_TTL_MS) {
    return cache.premium;
  }
  try {
    const doc = await mongoose.connection.db.collection('billing_settings').findOne({ _id: 'global' });
    const premium =
      doc && doc.premiumModels && typeof doc.premiumModels === 'object' && !Array.isArray(doc.premiumModels)
        ? doc.premiumModels
        : {};
    cache = { at: Date.now(), premium };
  } catch (err) {
    logger.warn('[billingGate] Failed to read premium model config, keeping previous', err?.message);
    cache = { at: Date.now(), premium: cache.premium };
  }
  return cache.premium;
}

function isExpired(expiry) {
  return expiry ? new Date(expiry).getTime() <= Date.now() : false;
}

async function resolveUserGroup(userId) {
  if (!userId) {
    return 'default';
  }
  try {
    let _id = String(userId);
    if (mongoose.Types.ObjectId.isValid(_id)) {
      _id = new mongoose.Types.ObjectId(_id);
    }
    const doc = await mongoose.connection.db.collection('users').findOne(
      { _id },
      { projection: { group: 1, groupExpiresAt: 1 } },
    );
    if (!doc) {
      return 'default';
    }
    if (doc.group && !isExpired(doc.groupExpiresAt)) {
      return String(doc.group);
    }
    return 'default';
  } catch (err) {
    logger.warn('[billingGate] Failed to resolve user group', err?.message);
    return 'default';
  }
}

module.exports = function createPremiumModelGate() {
  return async function premiumModelGate(req, res, next) {
    try {
      const premium = await getPremiumConfig();
      const gatedKeys = Object.keys(premium);
      if (gatedKeys.length === 0) {
        return next();
      }
      // The same model can arrive as the raw model id (custom endpoints) or as
      // the storefront spec name (modelSpecs) depending on the request shape.
      const modelId = String(req.body?.model || '');
      const specName = String(req.body?.spec || '');
      const hit = gatedKeys.find((key) => key === modelId || key === specName);
      if (!hit) {
        return next();
      }
      const allowedGroups = Array.isArray(premium[hit]) ? premium[hit].map(String) : [];
      if (allowedGroups.length === 0) {
        return next();
      }
      const group = await resolveUserGroup(req.user?.id ?? req.user?._id);
      if (allowedGroups.includes(group)) {
        return next();
      }
      logger.info(
        `[billingGate] Blocked premium model "${hit}" for user ${req.user?.id ?? 'unknown'} (group: ${group})`,
      );
      return res.status(403).json({
        error: '该模型为会员专属，请升级会员后使用',
        type: 'premium_model_locked',
      });
    } catch (err) {
      // Never let the gate take chat down: fail open with a log trail.
      logger.error('[billingGate] Unexpected error, failing open', err);
      return next();
    }
  };
};
