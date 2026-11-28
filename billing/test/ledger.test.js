const test = require('node:test');
const assert = require('node:assert/strict');
const {
  BillingError,
  holdCredits,
  settleHold,
  refundHold,
  redeemCode,
  fulfillOrder,
  mergeUnifiedLedger,
  paginateUnifiedLedger,
  computeUsageSummary,
} = require('../src/ledger');

function createMemoryStore({ balances = {}, codes = {}, orders = {} } = {}) {
  const holds = new Map();
  const ledger = [];
  return {
    ledger,
    async getBalance(userId) {
      return balances[userId] ?? 0;
    },
    async debitIfSufficient(userId, amount) {
      const current = balances[userId] ?? 0;
      if (current < amount) return null;
      balances[userId] = current - amount;
      return balances[userId];
    },
    async credit(userId, amount) {
      balances[userId] = (balances[userId] ?? 0) + amount;
      return balances[userId];
    },
    async findHold(taskId) {
      return holds.get(taskId) || null;
    },
    async createHold(doc) {
      holds.set(doc.taskId, { ...doc });
      return doc;
    },
    async transitionHold(taskId, from, to) {
      const h = holds.get(taskId);
      if (!h || h.status !== from) return null;
      h.status = to;
      return { ...h };
    },
    async appendLedger(entry) {
      ledger.push(entry);
      return entry;
    },
    async claimRedeemCode(code, userId) {
      const c = codes[code];
      if (!c || c.status !== 'unused') return null;
      c.status = 'used';
      c.usedBy = userId;
      return { ...c };
    },
    async findOrder(orderId) {
      return orders[orderId] || null;
    },
    async markOrderPaid(orderId, externalTxId) {
      const o = orders[orderId];
      if (!o || o.status !== 'pending') return null;
      o.status = 'paid';
      o.externalTxId = externalTxId;
      return { ...o };
    },
  };
}

test('hold -> settle refunds unused portion', async () => {
  const store = createMemoryStore({ balances: { u1: 100 } });
  await holdCredits(store, { userId: 'u1', amount: 40, taskId: 't1' });
  assert.equal(await store.getBalance('u1'), 60);

  const settled = await settleHold(store, { taskId: 't1', actualAmount: 25 });
  assert.equal(settled.refunded, 15);
  assert.equal(await store.getBalance('u1'), 75);
});

test('hold -> refund restores full balance and rejects double refund', async () => {
  const store = createMemoryStore({ balances: { u1: 50 } });
  await holdCredits(store, { userId: 'u1', amount: 30, taskId: 't2' });
  await refundHold(store, { taskId: 't2', reason: 'upstream_timeout' });
  assert.equal(await store.getBalance('u1'), 50);

  await assert.rejects(() => refundHold(store, { taskId: 't2' }), BillingError);
});

test('hold rejects insufficient balance', async () => {
  const store = createMemoryStore({ balances: { u1: 10 } });
  await assert.rejects(
    () => holdCredits(store, { userId: 'u1', amount: 20, taskId: 't3' }),
    (err) => err instanceof BillingError && err.code === 'INSUFFICIENT_BALANCE',
  );
});

test('redeemCode credits user once and blocks reuse', async () => {
  const store = createMemoryStore({
    balances: { u1: 0 },
    codes: { 'BC-ABCD1234': { code: 'BC-ABCD1234', credits: 500, status: 'unused' } },
  });
  const res = await redeemCode(store, { userId: 'u1', code: 'bc-abcd1234' });
  assert.equal(res.balanceAfter, 500);
  await assert.rejects(() => redeemCode(store, { userId: 'u2', code: 'BC-ABCD1234' }), BillingError);
});

test('fulfillOrder is idempotent on duplicate webhook', async () => {
  const store = createMemoryStore({
    balances: { u1: 100 },
    orders: { o1: { orderId: 'o1', userId: 'u1', planId: 'pack_small', credits: 1000, status: 'pending' } },
  });
  const first = await fulfillOrder(store, { orderId: 'o1', externalTxId: 'wx_1' });
  assert.equal(first.alreadyPaid, false);
  assert.equal(await store.getBalance('u1'), 1100);

  const second = await fulfillOrder(store, { orderId: 'o1', externalTxId: 'wx_1' });
  assert.equal(second.alreadyPaid, true);
  assert.equal(await store.getBalance('u1'), 1100);
});

test('mergeUnifiedLedger and computeUsageSummary combine chat + billing records', () => {
  const now = new Date('2026-11-27T12:00:00Z');
  const billingLedger = [
    { type: 'redeem', delta: 5000, note: '兑换卡密 BC-1', createdAt: '2026-11-27T08:00:00Z' },
    { type: 'hold', delta: -100, note: 'image_generation', createdAt: '2026-11-27T09:00:00Z' },
    { type: 'settle', delta: 20, note: 'settled 80', createdAt: '2026-11-27T09:00:10Z' },
  ];
  const chatTransactions = [
    { tokenType: 'prompt', model: 'gpt-4o-mini', rawAmount: -120, tokenValue: -18, createdAt: '2026-11-27T10:00:00Z' },
    { tokenType: 'completion', model: 'gpt-4o-mini', rawAmount: -300, tokenValue: -180, createdAt: '2026-11-27T10:00:05Z' },
  ];

  const summary = computeUsageSummary({ billingLedger, chatTransactions, now });
  assert.equal(summary.totalCredited, 5000);
  assert.equal(summary.todaySpent, 278); // 80 net image + 18 + 180 chat
  assert.equal(summary.monthSpent, 278);

  const all = mergeUnifiedLedger({ billingLedger, chatTransactions, filter: 'all' });
  assert.equal(all.length, 5);
  assert.equal(all[0].source, 'chat');
  assert.match(all[0].note, /gpt-4o-mini/);

  const chatOnly = mergeUnifiedLedger({ billingLedger, chatTransactions, filter: 'chat' });
  assert.equal(chatOnly.length, 2);

  const paged = paginateUnifiedLedger({
    billingLedger,
    chatTransactions,
    filter: 'all',
    query: 'gpt-4o-mini',
    page: 1,
    pageSize: 1,
  });
  assert.equal(paged.total, 2);
  assert.equal(paged.totalPages, 2);
  assert.equal(paged.items.length, 1);
  assert.equal(paged.filteredSpent, 198);
});

test('fulfillOrder upgrades user group with expiry and credits referral commission', async () => {
  const upgrades = [];
  const store = createMemoryStore({
    balances: { u1: 0, inviter1: 100 },
    orders: {
      o_vip: {
        orderId: 'o_vip',
        userId: 'u1',
        planId: 'vip_month',
        credits: 50000,
        grantGroup: 'vip',
        durationDays: 30,
        status: 'pending',
      },
    },
  });
  store.setUserGroupWithExpiry = async (userId, groupId, days) => {
    upgrades.push({ userId, groupId, days });
  };
  store.getSettings = async () => ({ referralCommissionRate: 0.1 });
  store.getOrCreateReferral = async (uid) => (uid === 'u1' ? { userId: 'u1', invitedBy: 'inviter1' } : null);
  store.addReferralEarnings = async () => {};

  const out = await fulfillOrder(store, { orderId: 'o_vip', externalTxId: 'epay_99' });
  assert.equal(out.alreadyPaid, false);
  assert.equal(await store.getBalance('u1'), 50000);
  assert.equal(await store.getBalance('inviter1'), 5100);
  assert.deepEqual(upgrades, [{ userId: 'u1', groupId: 'vip', days: 30 }]);
});
