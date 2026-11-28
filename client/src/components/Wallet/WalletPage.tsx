import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { QueryKeys } from 'librechat-data-provider';
import { Button, Input } from '@librechat/client';
import {
  Activity,
  ArrowLeft,
  CalendarCheck,
  Coins,
  Copy,
  CreditCard,
  Gift,
  Receipt,
  RefreshCw,
  Search,
  Wallet,
} from 'lucide-react';
import { useAuthContext } from '~/hooks/AuthContext';

type WalletTab = 'usage' | 'topup' | 'orders' | 'referral';
type UsageFilter = 'all' | 'chat' | 'image' | 'topup';

const TYPE_LABEL: Record<string, string> = {
  chat: '对话',
  hold: '生图预扣',
  settle: '生图结算',
  refund: '退款',
  redeem: '卡密兑换',
  purchase: '在线充值',
  grant: '系统赠送',
};

function fmtTime(iso?: string) {
  if (!iso) return '-';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('zh-CN', { hour12: false });
}

export default function WalletPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { token } = useAuthContext();

  const [tab, setTab] = useState<WalletTab>('usage');
  const [balance, setBalance] = useState<number | null>(null);
  const [group, setGroup] = useState<{ name: string; discount: number } | null>(null);
  const [summary, setSummary] = useState<{ todaySpent: number; monthSpent: number; totalCredited: number } | null>(null);

  // Usage logs state
  const [filter, setFilter] = useState<UsageFilter>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [usageData, setUsageData] = useState<{
    items: any[];
    total: number;
    totalPages: number;
    filteredSpent: number;
  }>({ items: [], total: 0, totalPages: 1, filteredSpent: 0 });

  // Topup & orders & referral
  const [plans, setPlans] = useState<any[]>([]);
  const [payChannel, setPayChannel] = useState<'alipay' | 'wxpay'>('alipay');
  const [redeemInput, setRedeemInput] = useState('');
  const [orders, setOrders] = useState<any[]>([]);
  const [referral, setReferral] = useState<any>(null);
  const [friendCode, setFriendCode] = useState('');
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const [loading, setLoading] = useState(false);

  const notify = (msg: string, err = false) => {
    setToast({ msg, err });
    setTimeout(() => setToast(null), 3200);
  };

  const loadSummaryAndUsage = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [balRes, useRes] = await Promise.all([
        fetch('/billing/balance?limit=1', { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`/billing/usage?filter=${filter}&q=${encodeURIComponent(query)}&page=${page}&pageSize=15`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (balRes.ok) {
        const b = await balRes.json();
        setBalance(b.tokenCredits ?? 0);
        setGroup(b.group ?? null);
        setSummary(b.summary ?? null);
      }
      if (useRes.ok) {
        const u = await useRes.json();
        setUsageData({
          items: u.items || [],
          total: u.total || 0,
          totalPages: u.totalPages || 1,
          filteredSpent: u.filteredSpent || 0,
        });
      }
    } catch {
      notify('加载账单数据失败', true);
    } finally {
      setLoading(false);
    }
  }, [token, filter, query, page]);

  const loadCommerce = useCallback(async () => {
    if (!token) return;
    try {
      const [pRes, oRes, rRes] = await Promise.all([
        fetch('/billing/plans'),
        fetch('/billing/orders', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/billing/referral', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (pRes.ok) setPlans((await pRes.json()).plans || []);
      if (oRes.ok) setOrders((await oRes.json()).orders || []);
      if (rRes.ok) setReferral((await rRes.json()).referral || null);
    } catch {
      /* ignore */
    }
  }, [token]);

  useEffect(() => {
    loadSummaryAndUsage();
  }, [loadSummaryAndUsage]);

  useEffect(() => {
    loadCommerce();
  }, [loadCommerce]);

  const handleCheckin = async () => {
    if (!token) return;
    const res = await fetch('/billing/checkin', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    const data = await res.json();
    if (!res.ok) return notify(data.message || '签到失败', true);
    notify(`签到成功，到账 ${data.credits} 积分`);
    queryClient.invalidateQueries({ queryKey: [QueryKeys.balance] });
    loadSummaryAndUsage();
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !redeemInput.trim()) return;
    const res = await fetch('/billing/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ code: redeemInput.trim() }),
    });
    const data = await res.json();
    if (!res.ok) return notify(data.message || '兑换失败', true);
    notify(`兑换成功，到账 ${data.credits.toLocaleString()} 积分`);
    setRedeemInput('');
    queryClient.invalidateQueries({ queryKey: [QueryKeys.balance] });
    loadSummaryAndUsage();
  };

  const handleBuy = async (planId: string) => {
    if (!token) return;
    const res = await fetch('/billing/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ planId, channel: payChannel }),
    });
    const data = await res.json();
    if (!res.ok) return notify(data.message || '下单失败', true);
    if (data.payUrl) {
      window.open(data.payUrl, '_blank', 'noopener,noreferrer');
      notify(`订单 ${data.order.orderId} 已创建，请在新窗口完成付款`);
    } else {
      notify(`订单 ${data.order.orderId} 已创建（暂未启用在线支付，可联系管理员或用卡密）`);
    }
    loadCommerce();
  };

  return (
    <div className="bg-surface-primary text-text-primary flex h-full w-full min-w-0 flex-col overflow-hidden">
      <header className="border-border-light bg-surface-primary flex h-14 shrink-0 items-center justify-between border-b px-5">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('/c/new')} className="gap-1.5 text-xs">
            <ArrowLeft className="h-4 w-4" />
            返回对话
          </Button>
          <span className="text-border-medium">|</span>
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-blue-500" />
            <h1 className="text-sm font-semibold">个人钱包与使用记录</h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {toast && (
            <span className={`rounded-lg px-3 py-1 text-xs font-medium ${toast.err ? 'bg-red-500/10 text-red-500' : 'bg-emerald-500/10 text-emerald-500'}`}>
              {toast.msg}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={handleCheckin} className="gap-1.5 text-xs">
            <CalendarCheck className="h-3.5 w-3.5 text-emerald-500" />
            每日签到
          </Button>
          <Button variant="outline" size="sm" onClick={() => { loadSummaryAndUsage(); loadCommerce(); }} disabled={loading} className="gap-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto p-5 md:p-8">
        <div className="mx-auto w-full max-w-5xl space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="border-border-light bg-surface-secondary/50 rounded-2xl border p-4">
              <div className="flex items-center justify-between">
                <span className="text-text-secondary text-xs">当前可用积分</span>
                {group && (
                  <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                    {group.name} {group.discount < 1 ? `${Math.round(group.discount * 10)}折` : ''}
                  </span>
                )}
              </div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums">{balance === null ? '--' : balance.toLocaleString()}</div>
            </div>
            <div className="border-border-light bg-surface-secondary/50 rounded-2xl border p-4">
              <div className="text-text-secondary text-xs">今日消耗积分</div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums">{summary ? summary.todaySpent.toLocaleString() : '--'}</div>
            </div>
            <div className="border-border-light bg-surface-secondary/50 rounded-2xl border p-4">
              <div className="text-text-secondary text-xs">本月累计消耗</div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums">{summary ? summary.monthSpent.toLocaleString() : '--'}</div>
            </div>
            <div className="border-border-light bg-surface-secondary/50 rounded-2xl border p-4">
              <div className="text-text-secondary text-xs">累计充值与赠送</div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                +{summary ? summary.totalCredited.toLocaleString() : '--'}
              </div>
            </div>
          </div>

          {/* Sub Tabs */}
          <div className="border-border-light flex gap-2 border-b pb-3">
            {(
              [
                ['usage', '使用记录与明细', Activity],
                ['topup', '充值与卡密兑换', CreditCard],
                ['orders', '我的订单', Receipt],
                ['referral', '邀请返佣', Gift],
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                  tab === k ? 'bg-surface-active text-text-primary shadow-xs' : 'text-text-secondary hover:bg-surface-hover'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          {/* 1. Usage Logs */}
          {tab === 'usage' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['all', '全部'],
                      ['chat', '对话扣费'],
                      ['image', 'AI 生图'],
                      ['topup', '充值与赠送'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => { setFilter(k); setPage(1); }}
                      className={`rounded-lg px-3 py-1.5 text-xs ${
                        filter === k ? 'bg-surface-active text-text-primary font-medium' : 'bg-surface-secondary/50 text-text-secondary hover:bg-surface-hover'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    value={query}
                    onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                    placeholder="按模型或备注搜索..."
                    className="h-8 w-52 text-xs"
                  />
                  <Button size="sm" variant="outline" onClick={loadSummaryAndUsage} className="h-8 px-2.5">
                    <Search className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="text-text-secondary flex items-center justify-between text-xs">
                <span>共 {usageData.total} 条记录</span>
                <span>当前筛选总消耗：{usageData.filteredSpent.toLocaleString()} 积分</span>
              </div>

              <div className="border-border-light bg-surface-secondary/40 overflow-x-auto rounded-2xl border">
                <table className="w-full text-left text-xs">
                  <thead className="border-border-light text-text-secondary border-b bg-surface-secondary/60">
                    <tr>
                      <th className="px-4 py-3 font-medium">时间</th>
                      <th className="px-4 py-3 font-medium">类型</th>
                      <th className="px-4 py-3 font-medium">模型 / 详情</th>
                      <th className="px-4 py-3 font-medium">Tokens</th>
                      <th className="px-4 py-3 text-right font-medium">积分变动</th>
                    </tr>
                  </thead>
                  <tbody className="divide-border-light divide-y">
                    {usageData.items.map((item, idx) => (
                      <tr key={idx} className="hover:bg-surface-hover/40">
                        <td className="text-text-secondary whitespace-nowrap px-4 py-3">{fmtTime(item.createdAt)}</td>
                        <td className="px-4 py-3">
                          <span className="bg-surface-secondary rounded-md px-2 py-0.5 text-[11px]">
                            {TYPE_LABEL[item.type] || item.type}
                          </span>
                        </td>
                        <td className="max-w-xs truncate px-4 py-3">{item.note || item.model || item.type}</td>
                        <td className="text-text-secondary px-4 py-3 tabular-nums">{item.tokens ? item.tokens.toLocaleString() : '-'}</td>
                        <td className={`px-4 py-3 text-right font-semibold tabular-nums ${item.delta >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                          {item.delta >= 0 ? `+${item.delta.toLocaleString()}` : item.delta.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                    {usageData.items.length === 0 && (
                      <tr><td colSpan={5} className="text-text-secondary py-10 text-center">暂无符合条件的使用记录</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-2 text-xs">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</Button>
                <span className="text-text-secondary">第 {page} / {usageData.totalPages} 页</span>
                <Button size="sm" variant="outline" disabled={page >= usageData.totalPages} onClick={() => setPage((p) => p + 1)}>下一页</Button>
              </div>
            </div>
          )}

          {/* 2. Topup & Redeem */}
          {tab === 'topup' && (
            <div className="space-y-6">
              <form onSubmit={handleRedeem} className="border-border-light bg-surface-secondary/40 flex flex-wrap items-center gap-3 rounded-2xl border p-5">
                <Coins className="h-5 w-5 text-amber-500" />
                <Input
                  value={redeemInput}
                  onChange={(e) => setRedeemInput(e.target.value)}
                  placeholder="输入卡密兑换码（例如 BC-XXXXXXXX）"
                  className="min-w-[220px] flex-1"
                />
                <Button type="submit" disabled={!redeemInput.trim()}>立即兑换</Button>
              </form>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">在线充值套餐</h3>
                  <div className="flex gap-1.5 text-xs">
                    {(['alipay', 'wxpay'] as const).map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => setPayChannel(ch)}
                        className={`rounded-lg px-3 py-1 ${payChannel === ch ? 'bg-surface-active font-medium' : 'bg-surface-secondary text-text-secondary'}`}
                      >
                        {ch === 'alipay' ? '支付宝' : '微信支付'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {plans.map((p) => (
                    <div key={p.id} className="border-border-light bg-surface-secondary/40 flex flex-col justify-between rounded-2xl border p-5">
                      <div>
                        <div className="text-base font-semibold">{p.name}</div>
                        <div className="mt-2 text-2xl font-bold">¥{p.priceCny}</div>
                        <div className="mt-1 text-xs font-medium text-blue-600 dark:text-blue-400">{p.credits.toLocaleString()} 积分</div>
                        <p className="text-text-secondary mt-2 text-xs">{p.description}</p>
                      </div>
                      <Button className="mt-4 w-full" onClick={() => handleBuy(p.id)}>立即购买</Button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 3. My Orders */}
          {tab === 'orders' && (
            <div className="border-border-light bg-surface-secondary/40 overflow-x-auto rounded-2xl border">
              <table className="w-full text-left text-xs">
                <thead className="border-border-light text-text-secondary border-b bg-surface-secondary/60">
                  <tr><th className="px-4 py-3">订单号</th><th className="px-4 py-3">套餐</th><th className="px-4 py-3">金额</th><th className="px-4 py-3">积分</th><th className="px-4 py-3">状态</th><th className="px-4 py-3">时间</th></tr>
                </thead>
                <tbody className="divide-border-light divide-y">
                  {orders.map((o) => (
                    <tr key={o.orderId}>
                      <td className="px-4 py-3 font-mono">{o.orderId}</td>
                      <td className="px-4 py-3">{o.planId}</td>
                      <td className="px-4 py-3 font-semibold">¥{o.amountCny}</td>
                      <td className="px-4 py-3 tabular-nums">{o.credits.toLocaleString()}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] ${o.status === 'paid' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-amber-500/10 text-amber-500'}`}>
                          {o.status === 'paid' ? '已支付' : '待支付'}
                        </span>
                      </td>
                      <td className="text-text-secondary px-4 py-3">{fmtTime(o.createdAt)}</td>
                    </tr>
                  ))}
                  {orders.length === 0 && <tr><td colSpan={6} className="text-text-secondary py-10 text-center">暂无充值订单</td></tr>}
                </tbody>
              </table>
            </div>
          )}

          {/* 4. Referral */}
          {tab === 'referral' && referral && (
            <div className="border-border-light bg-surface-secondary/40 max-w-xl space-y-4 rounded-2xl border p-6 text-xs">
              <div className="text-sm font-semibold">邀请好友，双方各得 500 积分</div>
              <div className="bg-surface-primary border-border-light flex items-center justify-between rounded-xl border p-3">
                <div>
                  <div className="text-text-secondary">我的专属邀请码</div>
                  <div className="mt-0.5 font-mono text-base font-bold">{referral.inviteCode}</div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(referral.inviteCode);
                    notify(`已复制邀请码：${referral.inviteCode}`);
                  }}
                >
                  <Copy className="mr-1 h-3.5 w-3.5" />
                  复制
                </Button>
              </div>
              <div className="text-text-secondary flex gap-6">
                <span>已邀请好友：<strong className="text-text-primary">{referral.invitedCount}</strong> 人</span>
                <span>累计奖励：<strong className="text-emerald-500">+{referral.earnedCredits}</strong> 积分</span>
              </div>
              {!referral.invitedBy && (
                <div className="flex gap-2 pt-2">
                  <Input value={friendCode} onChange={(e) => setFriendCode(e.target.value)} placeholder="填写好友邀请码（限绑定一次）" className="flex-1" />
                  <Button
                    onClick={async () => {
                      if (!token || !friendCode.trim()) return;
                      const res = await fetch('/billing/referral/claim', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                        body: JSON.stringify({ inviteCode: friendCode.trim() }),
                      });
                      const data = await res.json();
                      if (!res.ok) return notify(data.message || '绑定失败', true);
                      notify(`绑定成功，双方各获 ${data.bonusCredits} 积分`);
                      setFriendCode('');
                      loadSummaryAndUsage();
                      loadCommerce();
                    }}
                  >
                    领取奖励
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
