const crypto = require('crypto');

// Registration email verification. Codes are 6-digit, single-purpose, hashed at
// rest (sha256 keyed by the normalized email), single-consume, 5-attempt cap,
// 10-minute TTL, and a 60-second resend cooldown. The same normalized email is
// the lookup key everywhere.

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
}

/** Exact domain or any subdomain of it: "qq.com" allows "mail.qq.com". */
function isEmailDomainAllowed(email, allowedDomains) {
  const normalized = normalizeEmail(email);
  if (!normalized.includes('@')) return false;
  const domain = normalized.slice(normalized.lastIndexOf('@') + 1).replace(/\.$/, '');
  if (!domain) return false;
  if (!Array.isArray(allowedDomains) || allowedDomains.length === 0) {
    return true; // no whitelist configured: every domain passes
  }
  return allowedDomains
    .map((d) => normalizeEmail(d).replace(/^@/, '').replace(/\.$/, ''))
    .filter(Boolean)
    .some((d) => domain === d || domain.endsWith(`.${d}`));
}

function generateEmailCode() {
  // 6-digit crypto-random; no leading-zero bias: 0..999999 padded.
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

function hashEmailCode(code, email) {
  return crypto
    .createHash('sha256')
    .update(`${normalizeEmail(email)}::${String(code || '')}`)
    .digest('hex');
}

module.exports = {
  CODE_TTL_MS,
  RESEND_COOLDOWN_MS,
  MAX_ATTEMPTS,
  normalizeEmail,
  isValidEmail,
  isEmailDomainAllowed,
  generateEmailCode,
  hashEmailCode,
};
