const crypto = require('crypto');

function computeEpaySign(params, key) {
  const filtered = Object.keys(params)
    .filter((k) => k !== 'sign' && k !== 'sign_type' && params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('md5').update(`${filtered}${key}`).digest('hex');
}

function buildEpaySubmitUrl({ epayUrl, pid, key, orderId, amountCny, name, type = 'alipay', notifyUrl, returnUrl }) {
  const base = String(epayUrl || '').replace(/\/+$/, '');
  if (!base || !pid || !key) return null;
  const params = {
    pid,
    type,
    out_trade_no: orderId,
    notify_url: notifyUrl,
    return_url: returnUrl,
    name,
    money: Number(amountCny).toFixed(2),
    sign_type: 'MD5',
  };
  params.sign = computeEpaySign(params, key);
  const qs = new URLSearchParams(params).toString();
  return `${base}/submit.php?${qs}`;
}

function verifyEpaySign(query, key) {
  if (!key || !query || !query.sign) return false;
  const expected = computeEpaySign(query, key);
  return String(query.sign).toLowerCase() === expected.toLowerCase();
}

module.exports = { computeEpaySign, buildEpaySubmitUrl, verifyEpaySign };
