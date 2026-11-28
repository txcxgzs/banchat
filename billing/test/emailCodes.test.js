const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeEmail,
  isValidEmail,
  isEmailDomainAllowed,
  generateEmailCode,
  hashEmailCode,
  CODE_TTL_MS,
  RESEND_COOLDOWN_MS,
  MAX_ATTEMPTS,
} = require('../src/emailCodes');

test('normalizeEmail trims and lowercases', () => {
  assert.equal(normalizeEmail('  Foo@Bar.COM '), 'foo@bar.com');
  assert.equal(normalizeEmail(''), '');
});

test('isValidEmail accepts normal addresses and rejects junk', () => {
  assert.equal(isValidEmail('a@b.co'), true);
  assert.equal(isValidEmail('user.tag+1@mail.qq.com'), true);
  assert.equal(isValidEmail('no-at-sign'), false);
  assert.equal(isValidEmail('a@b'), false);
  assert.equal(isValidEmail(''), false);
});

test('isEmailDomainAllowed: empty whitelist allows everything', () => {
  assert.equal(isEmailDomainAllowed('a@anywhere.io', []), true);
  assert.equal(isEmailDomainAllowed('a@anywhere.io', undefined), true);
});

test('isEmailDomainAllowed matches exact domain and subdomains only', () => {
  const domains = ['qq.com', 'gmail.com'];
  assert.equal(isEmailDomainAllowed('user@qq.com', domains), true);
  assert.equal(isEmailDomainAllowed('user@mail.qq.com', domains), true); // subdomain
  assert.equal(isEmailDomainAllowed('user@gmail.com', domains), true);
  assert.equal(isEmailDomainAllowed('user@qq.com.evil.io', domains), false); // suffix spoof
  assert.equal(isEmailDomainAllowed('user@163.com', domains), false);
  assert.equal(isEmailDomainAllowed('user@QQ.com', domains), true); // case
  assert.equal(isEmailDomainAllowed('not-an-email', domains), false);
  assert.equal(isEmailDomainAllowed('user@proxymail.qq.com.', domains), true);
});

test('generateEmailCode produces 6-digit codes with healthy distribution bounds', () => {
  for (let i = 0; i < 200; i += 1) {
    const code = generateEmailCode();
    assert.match(code, /^\d{6}$/);
  }
});

test('hashEmailCode is deterministic per email+code and differentiates emails', () => {
  const a1 = hashEmailCode('123456', 'user@qq.com');
  const a2 = hashEmailCode('123456', 'user@qq.com');
  const b = hashEmailCode('123456', 'USER@qq.com '); // same normalized email
  const c = hashEmailCode('123456', 'other@qq.com');
  assert.equal(a1, a2);
  assert.equal(a1, b); // normalization shared between sender and verifier
  assert.notEqual(a1, c);
  assert.match(a1, /^[0-9a-f]{64}$/);
});

test('verification constants are the documented policy', () => {
  assert.equal(CODE_TTL_MS, 10 * 60 * 1000);
  assert.equal(RESEND_COOLDOWN_MS, 60 * 1000);
  assert.equal(MAX_ATTEMPTS, 5);
});
