/**
 * Pure domain logic for atomic credit holds, settlements, refunds,
 * redeem-code claims, and idempotent order fulfillment.
 *
 * Works against any store implementing atomic conditional updates
 * (MongoStore in production, MemoryStore in unit tests).
 */

class BillingError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function assertPositiveInt(value, name) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new BillingError('INVALID_AMOUNT', `${name} must be a positive integer`);
  }
}

async function holdCredits(store, { userId, amount, taskId, reason = 'image_generation' }) {
  assertPositiveInt(amount, 'amount');
  if (!taskId) {
    throw new BillingError('INVALID_TASK', 'taskId is required');
  }

  const existing = await store.findHold(taskId);
  if (existing) {
    return existing;
  }

  const balanceAfter = await store.debitIfSufficient(userId, amount);
  if (balanceAfter === null) {
    throw new BillingError('INSUFFICIENT_BALANCE', '积分不足，请先充值或兑换卡密', 402);
  }

  const hold = await store.createHold({
    taskId,
    userId,
    amount,
    status: 'held',
    reason,
    createdAt: new Date(),
  });

  await store.appendLedger({
    userId,
    type: 'hold',
    delta: -amount,
    balanceAfter,
    refType: 'image_task',
    refId: taskId,
    note: reason,
    createdAt: new Date(),
  });

  return hold;
}

async function settleHold(store, { taskId, actualAmount }) {
  const hold = await store.transitionHold(taskId, 'held', 'settled');
  if (!hold) {
    throw new BillingError('HOLD_NOT_FOUND', 'No active hold found for task', 404);
  }

  const finalAmount = actualAmount === undefined ? hold.amount : actualAmount;
  if (!Number.isInteger(finalAmount) || finalAmount < 0 || finalAmount > hold.amount) {
    throw new BillingError('INVALID_AMOUNT', 'actualAmount must be between 0 and held amount');
  }

  const refundDelta = hold.amount - finalAmount;
  let balanceAfter = await store.getBalance(hold.userId);
  if (refundDelta > 0) {
    balanceAfter = await store.credit(hold.userId, refundDelta);
  }

  await store.appendLedger({
    userId: hold.userId,
    type: 'settle',
    delta: refundDelta,
    balanceAfter,
    refType: 'image_task',
    refId: taskId,
    note: `settled ${finalAmount} (refunded ${refundDelta})`,
    createdAt: new Date(),
  });

  return { ...hold, status: 'settled', settledAmount: finalAmount, refunded: refundDelta, balanceAfter };
}

async function refundHold(store, { taskId, reason = 'task_failed' }) {
  const hold = await store.transitionHold(taskId, 'held', 'refunded');
  if (!hold) {
    throw new BillingError('HOLD_NOT_FOUND', 'No active hold found for task', 404);
  }

  const balanceAfter = await store.credit(hold.userId, hold.amount);
  await store.appendLedger({
    userId: hold.userId,
    type: 'refund',
    delta: hold.amount,
    balanceAfter,
    refType: 'image_task',
    refId: taskId,
    note: reason,
    createdAt: new Date(),
  });

  return { ...hold, status: 'refunded', refunded: hold.amount, balanceAfter };
}

async function redeemCode(store, { userId, code }) {
  const normalized = String(code || '').trim().toUpperCase();
  if (!normalized) {
    throw new BillingError('INVALID_CODE', '请输入有效的兑换码');
  }

  const claimed = await store.claimRedeemCode(normalized, userId);
  if (!claimed) {
    throw new BillingError('CODE_UNAVAILABLE', '兑换码无效或已被使用', 404);
  }

  const balanceAfter = await store.credit(userId, claimed.credits);
  await store.appendLedger({
    userId,
    type: 'redeem',
    delta: claimed.credits,
    balanceAfter,
    refType: 'redeem_code',
    refId: normalized,
    note: `兑换卡密 ${normalized}`,
    createdAt: new Date(),
  });

  return { code: normalized, credits: claimed.credits, balanceAfter };
}

async function fulfillOrder(store, { orderId, externalTxId }) {
  const order = await store.markOrderPaid(orderId, externalTxId);
  if (!order) {
    const existing = await store.findOrder(orderId);
    if (existing && existing.status === 'paid') {
      return { alreadyPaid: true, order: existing };
    }
    throw new BillingError('ORDER_NOT_FOUND', 'Order not found', 404);
  }

  const balanceAfter = await store.credit(order.userId, order.credits);
  await store.appendLedger({
    userId: order.userId,
    type: 'purchase',
    delta: order.credits,
    balanceAfter,
    refType: 'order',
    refId: orderId,
    note: `充值套餐 ${order.planId}`,
    createdAt: new Date(),
  });

  if (order.grantGroup && typeof store.setUserGroupWithExpiry === 'function') {
    await store.setUserGroupWithExpiry(order.userId, order.grantGroup, Number(order.durationDays || 0));
  }

  if (typeof store.getSettings === 'function' && typeof store.getOrCreateReferral === 'function') {
    const settings = await store.getSettings();
    const rate = Math.min(0.5, Math.max(0, Number(settings?.referralCommissionRate || 0)));
    if (rate > 0) {
      const ref = await store.getOrCreateReferral(order.userId);
      if (ref?.invitedBy && ref.invitedBy !== order.userId) {
        const commission = Math.floor(Number(order.credits || 0) * rate);
        if (commission > 0) {
          const inviterBalance = await store.credit(ref.invitedBy, commission);
          if (typeof store.addReferralEarnings === 'function') {
            await store.addReferralEarnings(ref.invitedBy, commission);
          }
          await store.appendLedger({
            userId: ref.invitedBy,
            type: 'grant',
            delta: commission,
            balanceAfter: inviterBalance,
            refType: 'commission',
            refId: orderId,
            note: `好友充值返佣 (${Math.round(rate * 100)}%)`,
            createdAt: new Date(),
          });
        }
      }
    }
  }

  return { alreadyPaid: false, order, balanceAfter };
}

function normalizeChatTransaction(tx) {
  const delta = Math.round(Number(tx.tokenValue ?? 0));
  const tokens = Math.abs(Number(tx.rawAmount ?? 0));
  const isPrompt = tx.tokenType === 'prompt';
  const isCompletion = tx.tokenType === 'completion';
  const phase = isPrompt ? '输入' : isCompletion ? '输出' : tx.context || '系统';
  const noteParts = [tx.model || '对话', phase];
  if (tokens > 0 && (isPrompt || isCompletion)) {
    noteParts.push(`${tokens} tokens`);
  }
  return {
    source: 'chat',
    type: tx.tokenType === 'credits' ? 'grant' : 'chat',
    delta,
    model: tx.model || null,
    tokens: isPrompt || isCompletion ? tokens : null,
    note: noteParts.join(' · '),
    createdAt: tx.createdAt ? new Date(tx.createdAt) : new Date(0),
  };
}

function filterUnifiedLedger({ billingLedger = [], chatTransactions = [], filter = 'all', query = '' }) {
  const normalizedBilling = billingLedger.map((item) => ({
    source: 'billing',
    type: item.type,
    delta: Number(item.delta ?? 0),
    balanceAfter: item.balanceAfter ?? null,
    model: null,
    tokens: null,
    note: item.note || item.type,
    createdAt: item.createdAt ? new Date(item.createdAt) : new Date(0),
  }));

  const normalizedChat = chatTransactions
    .filter((tx) => Number(tx.tokenValue ?? 0) !== 0)
    .map(normalizeChatTransaction);

  let combined;
  if (filter === 'chat') {
    combined = normalizedChat;
  } else if (filter === 'image') {
    combined = normalizedBilling.filter((x) => ['hold', 'settle', 'refund'].includes(x.type));
  } else if (filter === 'topup') {
    combined = normalizedBilling.filter((x) => ['redeem', 'purchase', 'grant'].includes(x.type));
  } else if (filter === 'billing') {
    combined = normalizedBilling;
  } else {
    combined = [...normalizedBilling, ...normalizedChat];
  }

  const q = String(query || '').trim().toLowerCase();
  if (q) {
    combined = combined.filter(
      (item) =>
        (item.note && item.note.toLowerCase().includes(q)) ||
        (item.model && item.model.toLowerCase().includes(q)) ||
        (item.type && item.type.toLowerCase().includes(q)),
    );
  }

  combined.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return combined;
}

function mergeUnifiedLedger({ billingLedger = [], chatTransactions = [], filter = 'all', limit = 40 }) {
  return filterUnifiedLedger({ billingLedger, chatTransactions, filter }).slice(0, limit);
}

function paginateUnifiedLedger({ billingLedger = [], chatTransactions = [], filter = 'all', query = '', page = 1, pageSize = 20 }) {
  const combined = filterUnifiedLedger({ billingLedger, chatTransactions, filter, query });
  const safePage = Math.max(1, Number(page) || 1);
  const safeSize = Math.min(Math.max(1, Number(pageSize) || 20), 100);
  const total = combined.length;
  const start = (safePage - 1) * safeSize;
  let filteredSpent = 0;
  let filteredCredited = 0;
  for (const item of combined) {
    if (item.delta < 0) filteredSpent += Math.abs(item.delta);
    else if (item.delta > 0 && ['redeem', 'purchase', 'grant'].includes(item.type)) {
      filteredCredited += item.delta;
    }
  }

  return {
    items: combined.slice(start, start + safeSize),
    total,
    page: safePage,
    pageSize: safeSize,
    totalPages: Math.max(1, Math.ceil(total / safeSize)),
    filteredSpent,
    filteredCredited,
  };
}

function computeUsageSummary({ billingLedger = [], chatTransactions = [], now = new Date() }) {
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  let todaySpent = 0;
  let monthSpent = 0;
  let totalCredited = 0;

  for (const item of billingLedger) {
    const ts = item.createdAt ? new Date(item.createdAt).getTime() : 0;
    const delta = Number(item.delta ?? 0);
    if (item.type === 'redeem' || item.type === 'purchase' || item.type === 'grant') {
      if (delta > 0) totalCredited += delta;
    } else if (delta < 0) {
      const spent = Math.abs(delta);
      if (ts >= startOfDay) todaySpent += spent;
      if (ts >= startOfMonth) monthSpent += spent;
    } else if (item.type === 'settle' || item.type === 'refund') {
      // Settle/refund returns unused held credits back to the user
      if (delta > 0) {
        if (ts >= startOfDay) todaySpent = Math.max(0, todaySpent - delta);
        if (ts >= startOfMonth) monthSpent = Math.max(0, monthSpent - delta);
      }
    }
  }

  for (const tx of chatTransactions) {
    const ts = tx.createdAt ? new Date(tx.createdAt).getTime() : 0;
    const delta = Math.round(Number(tx.tokenValue ?? 0));
    if (delta < 0) {
      const spent = Math.abs(delta);
      if (ts >= startOfDay) todaySpent += spent;
      if (ts >= startOfMonth) monthSpent += spent;
    } else if (delta > 0) {
      totalCredited += delta;
    }
  }

  return { todaySpent, monthSpent, totalCredited };
}

module.exports = {
  BillingError,
  holdCredits,
  settleHold,
  refundHold,
  redeemCode,
  fulfillOrder,
  mergeUnifiedLedger,
  paginateUnifiedLedger,
  computeUsageSummary,
};
