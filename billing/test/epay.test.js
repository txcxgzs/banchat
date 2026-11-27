const test = require('node:test');
const assert = require('node:assert/strict');
const { buildEpaySubmitUrl, verifyEpaySign } = require('../src/epay');

test('buildEpaySubmitUrl signs parameters and verifyEpaySign validates callback', () => {
  const url = buildEpaySubmitUrl({
    epayUrl: 'https://pay.example.com/',
    pid: '1001',
    key: 'secret_key',
    orderId: 'ord_123',
    amountCny: 29.9,
    name: 'Banchat-进阶包',
    type: 'alipay',
    notifyUrl: 'https://chat.example.com/billing/epay/notify',
    returnUrl: 'https://chat.example.com/c/new',
  });
  assert.ok(url.startsWith('https://pay.example.com/submit.php?'));
  const parsed = new URL(url);
  const query = Object.fromEntries(parsed.searchParams.entries());
  assert.equal(verifyEpaySign(query, 'secret_key'), true);

  // Tampering amount must fail signature check
  assert.equal(verifyEpaySign({ ...query, money: '0.01' }, 'secret_key'), false);
  assert.equal(verifyEpaySign(query, 'wrong_key'), false);
});
