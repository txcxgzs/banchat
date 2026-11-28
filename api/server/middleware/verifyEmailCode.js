const mongoose = require('mongoose');
const { logger } = require('@librechat/data-schemas');

/**
 * Registration email verification. Reads the same billing settings document the
 * admin UI writes (SMTP config, code requirement, domain suffix whitelist) and
 * consumes the code from `email_verifications` — the collection the billing
 * service populates when the user clicks "获取验证码".
 *
 * Rules:
 * - Whitelist: when non-empty, registration is limited to those email domains
 *   (exact domain or any subdomain), regardless of whether codes are required.
 * - Code: when `requireEmailCode` is on, the request must carry the 6-digit
 *   code matching an unconsumed, unexpired, under-attempt-limit entry for the
 *   same normalized email; the match consumes it atomically.
 */

const CACHE_TTL_MS = 60_000;
let cache = { at: 0, settings: {} };

async function getRegistrationSettings() {
  if (Date.now() - cache.at < CACHE_TTL_MS) {
    return cache.settings;
  }
  try {
    const doc = await mongoose.connection.db.collection('billing_settings').findOne({ _id: 'global' });
    cache = { at: Date.now(), settings: doc || {} };
  } catch (err) {
    logger.warn('[verifyEmailCode] failed to read billing settings, keeping previous', err?.message);
    cache = { at: Date.now(), settings: cache.settings };
  }
  return cache.settings;
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isEmailDomainAllowed(email, allowedDomains) {
  const normalized = normalizeEmail(email);
  if (!normalized.includes('@')) return false;
  const domain = normalized.slice(normalized.lastIndexOf('@') + 1);
  if (!domain) return false;
  if (!Array.isArray(allowedDomains) || allowedDomains.length === 0) return true;
  return allowedDomains
    .map((d) => normalizeEmail(d).replace(/^@/, ''))
    .filter(Boolean)
    .some((d) => domain === d || domain.endsWith(`.${d}`));
}

function sha256(value) {
  return require('crypto').createHash('sha256').update(String(value)).digest('hex');
}

module.exports = function createVerifyEmailCode() {
  return async function verifyEmailCode(req, res, next) {
    try {
      const settings = await getRegistrationSettings();
      const email = normalizeEmail(req.body?.email);
      const domains = Array.isArray(settings.allowedEmailDomains) ? settings.allowedEmailDomains : [];
      if (domains.length > 0 && !isEmailDomainAllowed(email, domains)) {
        return res.status(403).json({ message: '该邮箱后缀不在允许注册的范围内' });
      }
      if (!settings.requireEmailCode) {
        return next();
      }
      if (req.invite) {
        // Invite-based registration bypasses open-registration checks entirely.
        return next();
      }
      const code = normalizeEmail(req.body?.emailCode).replace(/\D/g, '');
      if (!/^\d{6}$/.test(code)) {
        return res.status(401).json({ message: '请输入 6 位邮箱验证码' });
      }
      const codeHash = sha256(`${email}::${code}`);
      const now = new Date();
      const consumed = await mongoose.connection.db
        .collection('email_verifications')
        .findOneAndUpdate(
          {
            email,
            codeHash,
            consumedAt: null,
            expiresAt: { $gt: now },
            attempts: { $lt: 5 },
          },
          { $set: { consumedAt: now } },
          { returnDocument: 'after' },
        );
      if (!consumed) {
        await mongoose.connection.db
          .collection('email_verifications')
          .updateOne(
            { email, codeHash, consumedAt: null, expiresAt: { $gt: now } },
            { $inc: { attempts: 1 } },
          );
        return res.status(401).json({ message: '验证码错误或已过期，请重新获取' });
      }
      return next();
    } catch (err) {
      // The whitelist/code path is the security boundary here: an unexpected
      // error must fail closed rather than wave registration through.
      logger.error('[verifyEmailCode] failed closed', err);
      return res.status(503).json({ message: '注册校验服务暂不可用，请稍后重试' });
    }
  };
};
