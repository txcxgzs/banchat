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
  Settings,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useAuthContext } from '~/hooks/AuthContext';

type WalletTab = 'usage' | 'topup' | 'orders' | 'referral';
type UsageFilter = 'all' | 'chat' | 'image' | 'topup';

const TYPE_META: Record<string, { label: string; badge: string; bar: string }> = {
  chat: { label: '对话扣费', badge: 'bg-blue-500/10 text-blue-600 dark:text-blue-400', bar: 'bg-blue-500' },
  hold: { label: '生图预扣', badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400', bar: 'bg-amber-500' },
  settle: { label: '生图结算', badge: 'bg-violet-500/10 text-violet-600 dark:text-violet-400', bar: 'bg-violet-500' },
  refund: { label: '退款', badge: 'bg-sky-500/10 text-sky-600 dark:text-sky-400', bar: 'bg-sky-500' },
  redeem: { label: '卡密兑换', badge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', bar: 'bg-emerald-500' },
  purchase: { label: '在线充值', badge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', bar: 'bg-emerald-500' },
  grant: { label: '系统赠送', badge: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400', bar: 'bg-indigo-500' },
};

const CARD_CLS =
  'border-border-light bg-surface-primary rounded-xl border shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none';

function fmtTime(iso?: string) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export default function WalletPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { token, user } = useAuthContext();

  const [tab, setTab] = useState<WalletTab>('usage');
  const [balance, setBalance] = useState<number | null>(null);
  const [group, setGroup] = useState<{ name: string; discount: number } | null>(null);
  const [summary, setSummary] = useState<{ todaySpent: number; monthSpent: number; totalCredited: number } | null>(null);

  const [filter, setFilter] = useState<UsageFilter>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [usageData, setUsageData] = useState<{
    items: any[];
    total: number;
    totalPages: number;
    filteredSpent: number;
  }>({ items: [], total: 0, totalPages: 1, filteredSpent: 0 });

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

  const navItems: { key: WalletTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'usage', label: '使用日志与明细', icon: Activity },
    { key: 'topup', label: '钱包充值 / 兑换', icon: CreditCard },
    { key: 'orders', label: '充值订单', icon: Receipt },
    { key: 'referral', label: '邀请返佣', icon: Gift },
  ];

  return (
    <div className="bg-surface-secondary/20 dark:bg-surface-primary text-text-primary flex h-full w-full min-w-0 flex-col overflow-hidden">
      {/* Unified Header */}
      <header className="border-border-light bg-surface-primary flex h-13 shrink-0 items-center justify-between border-b px-4 md:px-6">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-xs">
              <Wallet className="h-3.5 w-3.5" />
            </div>
            <span className="text-sm font-semibold tracking-tight">Banchat 个人钱包</span>
          </div>
          <span className="text-border-medium hidden sm:inline">|</span>
          <nav className="hidden items-center gap-1 sm:flex">
            <button
              type="button"
              onClick={() => navigate('/c/new')}
              className="text-text-secondary hover:bg-surface-hover hover:text-text-primary flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回对话
            </button>
            {user?.role === 'ADMIN' && (
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="text-text-secondary hover:bg-surface-hover hover:text-text-primary flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors"
              >
                <Settings className="h-3.5 w-3.5" />
                管理后台
              </button>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {toast && (
            <span className={`rounded-lg border px-3 py-1 text-xs font-medium ${toast.err ? 'border-red-500/20 bg-red-500/10 text-red-500' : 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'}`}>
              {toast.msg}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={handleCheckin} className="h-8 gap-1.5 rounded-lg text-xs">
            <CalendarCheck className="h-3.5 w-3.5 text-emerald-500" />
            每日签到
          </Button>
          <Button variant="outline" size="sm" onClick={() => { loadSummaryAndUsage(); loadCommerce(); }} disabled={loading} className="h-8 gap-1.5 rounded-lg text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        </div>
      </header>

      {/* Left Sidebar + Full-Width Content */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="border-border-light bg-surface-primary hidden w-52 shrink-0 flex-col gap-1 border-r px-3 py-4 md:flex">
          <div className="text-text-secondary px-2.5 pb-1 text-[11px] font-medium">财务与账单</div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors ${
                  active
                    ? 'bg-blue-500/10 font-medium text-blue-600 dark:bg-blue-500/15 dark:text-blue-400'
                    : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-blue-600 dark:text-blue-400' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="border-border-light bg-surface-primary flex shrink-0 gap-1 overflow-x-auto border-b px-4 py-2 md:hidden">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium ${
                  tab === item.key ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400' : 'text-text-secondary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <main className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-7 md:py-6">
            <div className="w-full max-w-[1600px] space-y-5">
              {/* KPI Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className={`${CARD_CLS} flex items-center justify-between p-4`}>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-text-secondary text-xs">当前可用积分</span>
                      {group && (
                        <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                          {group.name}{group.discount < 1 ? ` · ${Math.round(group.discount * 10)}折` : ''}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-2xl font-bold tabular-nums">{balance === null ? '--' : balance.toLocaleString()}</div>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
                    <Coins className="h-5 w-5" />
                  </div>
                </div>

                <div className={`${CARD_CLS} flex items-center justify-between p-4`}>
                  <div>
                    <div className="text-text-secondary text-xs">今日消耗积分</div>
                    <div className="mt-1 text-2xl font-bold tabular-nums">{summary ? summary.todaySpent.toLocaleString() : '--'}</div>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                    <TrendingDown className="h-5 w-5" />
                  </div>
                </div>

                <div className={`${CARD_CLS} flex items-center justify-between p-4`}>
                  <div>
                    <div className="text-text-secondary text-xs">本月累计消耗</div>
                    <div className="mt-1 text-2xl font-bold tabular-nums">{summary ? summary.monthSpent.toLocaleString() : '--'}</div>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
                    <Activity className="h-5 w-5" />
                  </div>
                </div>

                <div className={`${CARD_CLS} flex items-center justify-between p-4`}>
                  <div>
                    <div className="text-text-secondary text-xs">累计充值与赠送</div>
                    <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      +{summary ? summary.totalCredited.toLocaleString() : '--'}
                    </div>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <TrendingUp className="h-5 w-5" />
                  </div>
                </div>
              </div>

              {/* 1. Usage Logs */}
              {tab === 'usage' && (
                <div className="space-y-4">
                  <div className={`${CARD_CLS} flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex flex-wrap gap-1">
                        {(
                          [
                            ['all', '全部'],
                            ['chat', '对话扣费'],
                            ['image', 'AI 生图'],
                            ['topup', '充值赠送'],
                          ] as const
                        ).map(([k, label]) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => { setFilter(k); setPage(1); }}
                            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                              filter === k ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400' : 'text-text-secondary hover:bg-surface-hover'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="relative">
                        <Search className="text-text-secondary pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
                        <Input
                          value={query}
                          onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                          placeholder="按模型或备注筛选..."
                          className="h-8 w-52 rounded-lg pl-8 text-xs"
                        />
                      </div>
                    </div>

                    <div className="border-border-light bg-surface-secondary/40 flex items-center gap-3 rounded-lg border px-3 py-1.5 text-xs tabular-nums">
                      <span>记录 <strong className="font-semibold">{usageData.total.toLocaleString()}</strong> 条</span>
                      <span className="text-border-medium">|</span>
                      <span>筛选总消耗 <strong className="font-semibold text-rose-500">-{usageData.filteredSpent.toLocaleString()}</strong> 积分</span>
                    </div>
                  </div>

                  <div className={`${CARD_CLS} overflow-hidden`}>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-border-light bg-surface-secondary/60 text-text-secondary border-b text-[11px] font-medium">
                          <tr>
                            <th className="px-4 py-3">时间 / 类型</th>
                            <th className="px-4 py-3">模型</th>
                            <th className="px-4 py-3">消费 / 充值详情</th>
                            <th className="px-4 py-3">Tokens</th>
                            <th className="px-4 py-3">积分变动</th>
                            <th className="px-4 py-3">状态</th>
                          </tr>
                        </thead>
                        <tbody className="divide-border-light divide-y">
                          {usageData.items.map((item, idx) => {
                            const meta = TYPE_META[item.type] || { label: item.type, badge: 'bg-surface-secondary text-text-secondary', bar: 'bg-blue-500' };
                            return (
                              <tr key={idx} className="hover:bg-surface-hover/40 transition-colors">
                                <td className="whitespace-nowrap px-4 py-3">
                                  <div className="text-text-secondary text-[11px] tabular-nums">{fmtTime(item.createdAt)}</div>
                                  <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${meta.badge}`}>
                                    {meta.label}
                                  </span>
                                </td>
                                <td className="px-4 py-3">
                                  {item.model ? (
                                    <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-500/10 px-2 py-0.5 font-mono text-[11px] text-blue-600 dark:text-blue-400">
                                      <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                                      {item.model}
                                    </span>
                                  ) : (
                                    <span className="text-text-secondary">-</span>
                                  )}
                                </td>
                                <td className="max-w-md truncate px-4 py-3 font-medium">{item.note || item.type}</td>
                                <td className="text-text-secondary px-4 py-3 tabular-nums">{item.tokens ? item.tokens.toLocaleString() : '-'}</td>
                                <td className="px-4 py-3 tabular-nums">
                                  <span className={`inline-block rounded-md px-2 py-0.5 font-semibold ${item.delta >= 0 ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/10 text-rose-500'}`}>
                                    {item.delta >= 0 ? `+${item.delta.toLocaleString()}` : item.delta.toLocaleString()}
                                  </span>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-2">
                                    <span className={`h-4 w-1 rounded-full ${meta.bar}`} />
                                    <span className="text-text-secondary text-[11px]">完成</span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                          {usageData.items.length === 0 && (
                            <tr><td colSpan={6} className="text-text-secondary py-12 text-center">暂无符合条件的使用记录</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    <div className="border-border-light flex items-center justify-between border-t px-4 py-2.5 text-xs">
                      <span className="text-text-secondary">第 {page} / {usageData.totalPages} 页</span>
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</Button>
                        <Button size="sm" variant="outline" disabled={page >= usageData.totalPages} onClick={() => setPage((p) => p + 1)}>下一页</Button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. Topup & Redeem */}
              {tab === 'topup' && (
                <div className="space-y-5">
                  <form onSubmit={handleRedeem} className={`${CARD_CLS} flex flex-wrap items-center gap-3 p-4`}>
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500">
                      <Coins className="h-4 w-4" />
                    </div>
                    <Input
                      value={redeemInput}
                      onChange={(e) => setRedeemInput(e.target.value)}
                      placeholder="输入卡密兑换码（例如 BC-XXXXXXXX）立即充值积分..."
                      className="h-9 min-w-[220px] flex-1 rounded-lg text-xs"
                    />
                    <Button type="submit" disabled={!redeemInput.trim()} className="h-9 rounded-lg bg-blue-600 text-xs text-white hover:bg-blue-700">
                      立即兑换
                    </Button>
                  </form>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold">在线充值套餐</h3>
                      <div className="border-border-light bg-surface-primary flex rounded-lg border p-0.5 text-xs">
                        {(['alipay', 'wxpay'] as const).map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => setPayChannel(ch)}
                            className={`rounded-md px-3 py-1 font-medium transition-colors ${payChannel === ch ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400' : 'text-text-secondary'}`}
                          >
                            {ch === 'alipay' ? '支付宝' : '微信支付'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      {plans.map((p, idx) => (
                        <div key={p.id} className={`${CARD_CLS} flex flex-col justify-between p-5 ${idx === 1 ? 'ring-1 ring-blue-500/40' : ''}`}>
                          <div>
                            <div className="flex items-center justify-between">
                              <div className="text-base font-semibold">{p.name}</div>
                              {idx === 1 && (
                                <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                                  推荐
                                </span>
                              )}
                            </div>
                            <div className="mt-2.5 text-3xl font-bold tracking-tight tabular-nums">¥{p.priceCny}</div>
                            <div className="mt-1.5 inline-block rounded-md bg-blue-500/10 px-2 py-0.5 text-xs font-medium text-blue-600 dark:text-blue-400">
                              到账 {p.credits.toLocaleString()} 积分
                            </div>
                            <p className="text-text-secondary mt-3 text-xs">{p.description}</p>
                          </div>
                          <Button className="mt-5 h-9 w-full rounded-lg bg-blue-600 text-xs text-white hover:bg-blue-700" onClick={() => handleBuy(p.id)}>
                            立即购买
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 3. My Orders */}
              {tab === 'orders' && (
                <div className={`${CARD_CLS} overflow-x-auto`}>
                  <table className="w-full text-left text-xs">
                    <thead className="border-border-light bg-surface-secondary/60 text-text-secondary border-b text-[11px] font-medium">
                      <tr><th className="px-4 py-3">订单号</th><th className="px-4 py-3">套餐</th><th className="px-4 py-3">金额</th><th className="px-4 py-3">积分</th><th className="px-4 py-3">状态</th><th className="px-4 py-3">下单时间</th></tr>
                    </thead>
                    <tbody className="divide-border-light divide-y">
                      {orders.map((o) => (
                        <tr key={o.orderId} className="hover:bg-surface-hover/40">
                          <td className="px-4 py-3 font-mono font-medium">{o.orderId}</td>
                          <td className="px-4 py-3">{o.planId}</td>
                          <td className="px-4 py-3 font-semibold text-emerald-600 dark:text-emerald-400">¥{o.amountCny}</td>
                          <td className="px-4 py-3 tabular-nums">{o.credits.toLocaleString()}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${o.status === 'paid' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/10 text-amber-600'}`}>
                              <span className={`h-1.5 w-1.5 rounded-full ${o.status === 'paid' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                              {o.status === 'paid' ? '已支付' : '待支付'}
                            </span>
                          </td>
                          <td className="text-text-secondary whitespace-nowrap px-4 py-3 tabular-nums">{fmtTime(o.createdAt)}</td>
                        </tr>
                      ))}
                      {orders.length === 0 && <tr><td colSpan={6} className="text-text-secondary py-12 text-center">暂无充值订单</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {/* 4. Referral */}
              {tab === 'referral' && referral && (
                <div className={`${CARD_CLS} max-w-xl space-y-4 p-6 text-xs`}>
                  <div className="text-sm font-semibold">邀请好友注册体验，双方各得 500 积分</div>
                  <div className="bg-surface-secondary/40 border-border-light flex items-center justify-between rounded-xl border p-4">
                    <div>
                      <div className="text-text-secondary">我的专属邀请码</div>
                      <div className="mt-1 font-mono text-lg font-bold tracking-wider">{referral.inviteCode}</div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        navigator.clipboard.writeText(referral.inviteCode);
                        notify(`已复制邀请码：${referral.inviteCode}`);
                      }}
                    >
                      <Copy className="mr-1.5 h-3.5 w-3.5" />
                      复制
                    </Button>
                  </div>
                  <div className="text-text-secondary flex gap-6">
                    <span>已邀请好友：<strong className="text-text-primary">{referral.invitedCount}</strong> 人</span>
                    <span>累计奖励：<strong className="text-emerald-600 dark:text-emerald-400">+{referral.earnedCredits}</strong> 积分</span>
                  </div>
                  {!referral.invitedBy && (
                    <div className="flex gap-2 pt-2">
                      <Input value={friendCode} onChange={(e) => setFriendCode(e.target.value)} placeholder="填写好友邀请码（限绑定一次）" className="flex-1" />
                      <Button
                        className="bg-blue-600 text-white hover:bg-blue-700"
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
      </div>
    </div>
  );
}
