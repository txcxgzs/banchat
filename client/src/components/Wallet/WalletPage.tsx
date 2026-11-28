import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { QueryKeys } from 'librechat-data-provider';
import {
  Button,
  EmptyState,
  Input,
  OGDialog,
  OGDialogContent,
  OGDialogDescription,
  OGDialogFooter,
  OGDialogHeader,
  OGDialogTitle,
  Spinner,
  TooltipAnchor,
  useToastContext,
} from '@librechat/client';
import {
  Activity,
  Archive,
  ArrowLeft,
  CalendarCheck,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  ExternalLink,
  Gift,
  Info,
  Link2,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sparkles,
  Tag,
  Wallet,
} from 'lucide-react';
import { useAuthContext } from '~/hooks/AuthContext';
import { cn } from '~/utils';
import {
  fmtCompact,
  fmtCurrency,
  fmtDate,
  fmtShortDate,
  PageHeader,
  PaginationBar,
  Panel,
  StatusPill,
  TABLE_HEAD_CLS,
} from '~/components/Admin/types';
import type { StatusTone } from '~/components/Admin/types';
import { ModelIdentityTile } from '~/components/Studio/modelIdentity';

type WalletTab = 'topup' | 'usage' | 'orders' | 'referral' | 'pricing';
type UsageFilter = 'all' | 'chat' | 'image' | 'topup';

const TYPE_META: Record<string, { label: string; tone: StatusTone }> = {
  chat: { label: '对话扣费', tone: 'info' },
  hold: { label: '生图预扣', tone: 'warning' },
  settle: { label: '生图结算', tone: 'info' },
  refund: { label: '退款', tone: 'info' },
  redeem: { label: '卡密兑换', tone: 'success' },
  purchase: { label: '在线充值', tone: 'success' },
  grant: { label: '系统赠送', tone: 'info' },
  consume: { label: '手动扣减', tone: 'error' },
};

export default function WalletPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { token, user } = useAuthContext();
  const { showToast } = useToastContext();

  const [tab, setTab] = useState<WalletTab>('topup');
  const [balance, setBalance] = useState<number | null>(null);
  const [group, setGroup] = useState<{
    id?: string;
    name: string;
    discount: number;
    dailyFreeCredits?: number;
    maxConcurrency?: number;
    expiresAt?: string | null;
  } | null>(null);
  const [summary, setSummary] = useState<{
    todaySpent: number;
    monthSpent: number;
    totalCredited: number;
  } | null>(null);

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
  const [pricingData, setPricingData] = useState<{
    chatModels: { model: string; inputMultiplier: number; outputMultiplier: number; fixedCredits: number }[];
    imageModels: { id: string; name: string; badge: string; description: string; baseCredits: number }[];
  } | null>(null);
  const [pricingLoading, setPricingLoading] = useState(false);

  const loadPricing = useCallback(async () => {
    if (pricingData || pricingLoading) return;
    setPricingLoading(true);
    try {
      const res = await fetch('/billing/pricing');
      if (res.ok) {
        const data = await res.json();
        setPricingData({
          chatModels: Array.isArray(data.chatModels) ? data.chatModels : [],
          imageModels: Array.isArray(data.imageModels) ? data.imageModels : [],
        });
      }
    } catch {
      /* pricing tab shows the empty state on failure */
    } finally {
      setPricingLoading(false);
    }
  }, [pricingData, pricingLoading]);

  useEffect(() => {
    if (tab === 'pricing') {
      loadPricing();
    }
  }, [tab, loadPricing]);
  const [orders, setOrders] = useState<any[]>([]);
  const [referralInfo, setReferralInfo] = useState<{
    referral: any;
    bonusCredits: number;
    commissionRate: number;
  } | null>(null);
  const [friendCode, setFriendCode] = useState('');
  const [loading, setLoading] = useState(false);

  // Checkout & Coupon & Payment Polling
  const [checkoutPlan, setCheckoutPlan] = useState<any | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [couponPreview, setCouponPreview] = useState<{
    code: string;
    originalAmountCny: number;
    finalAmountCny: number;
    savedCny: number;
    discountType: string;
    discountValue: number;
  } | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [paymentModal, setPaymentModal] = useState<{
    order: any;
    payUrl: string | null;
    status: 'pending' | 'paid' | 'cancelled';
  } | null>(null);

  const notify = useCallback(
    (msg: string, err = false) => {
      showToast({
        message: msg,
        status: err ? 'error' : 'success',
        showIcon: true,
      });
    },
    [showToast],
  );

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
  }, [token, filter, query, page, notify]);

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
      if (rRes.ok) {
        const r = await rRes.json();
        setReferralInfo({
          referral: r.referral || null,
          bonusCredits: Number(r.bonusCredits ?? 500),
          commissionRate: Number(r.commissionRate ?? 0),
        });
      }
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

  // Poll order status while payment modal is pending
  useEffect(() => {
    if (!token || !paymentModal || paymentModal.status !== 'pending') return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/billing/orders/${encodeURIComponent(paymentModal.order.orderId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        const latest = data.order;
        if (latest && latest.status === 'paid') {
          setPaymentModal((prev) => (prev ? { ...prev, order: latest, status: 'paid' } : null));
          notify(`支付成功！已到账 ${Number(latest.credits || 0).toLocaleString()} 积分`);
          queryClient.invalidateQueries({ queryKey: [QueryKeys.balance] });
          loadSummaryAndUsage();
          loadCommerce();
        } else if (latest && latest.status === 'cancelled') {
          setPaymentModal((prev) => (prev ? { ...prev, order: latest, status: 'cancelled' } : null));
        }
      } catch {
        /* ignore polling transient error */
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [token, paymentModal, notify, queryClient, loadSummaryAndUsage, loadCommerce]);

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

  const openCheckout = (plan: any) => {
    setCheckoutPlan(plan);
    setCouponCode('');
    setCouponPreview(null);
  };

  const handlePreviewCoupon = async () => {
    if (!token || !checkoutPlan || !couponCode.trim()) return;
    setCheckingCoupon(true);
    try {
      const res = await fetch('/billing/coupons/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code: couponCode.trim(), planId: checkoutPlan.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCouponPreview(null);
        return notify(data.message || '优惠券不可用', true);
      }
      setCouponPreview(data);
      notify(`已应用优惠码 ${data.code}，立减 ${fmtCurrency(data.savedCny)}`);
    } catch {
      notify('验证优惠券失败', true);
    } finally {
      setCheckingCoupon(false);
    }
  };

  const handleConfirmOrder = async () => {
    if (!token || !checkoutPlan) return;
    setSubmittingOrder(true);
    try {
      const res = await fetch('/billing/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          planId: checkoutPlan.id,
          channel: payChannel,
          couponCode: couponPreview ? couponPreview.code : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) return notify(data.message || '下单失败', true);
      setCheckoutPlan(null);
      setPaymentModal({
        order: data.order,
        payUrl: data.payUrl || null,
        status: 'pending',
      });
      if (data.payUrl) {
        window.open(data.payUrl, '_blank', 'noopener,noreferrer');
      }
      loadCommerce();
    } catch {
      notify('创建订单失败', true);
    } finally {
      setSubmittingOrder(false);
    }
  };

  const manualCheckPayment = async () => {
    if (!token || !paymentModal) return;
    try {
      const res = await fetch(`/billing/orders/${encodeURIComponent(paymentModal.order.orderId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.order?.status === 'paid') {
        setPaymentModal({ ...paymentModal, order: data.order, status: 'paid' });
        notify('支付已确认到账');
        queryClient.invalidateQueries({ queryKey: [QueryKeys.balance] });
        loadSummaryAndUsage();
        loadCommerce();
      } else {
        notify('暂未收到支付回调，如已付款请稍候数秒', true);
      }
    } catch {
      notify('查询状态失败', true);
    }
  };

  /** Auto-poll the payment provider callback while the QR/order modal is open:
   *  the user never has to come back and click "刷新状态" themselves. */
  useEffect(() => {
    if (!token || !paymentModal || paymentModal.status !== 'pending') return;
    const orderId = paymentModal.order.orderId;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/billing/orders/${encodeURIComponent(orderId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.order?.status === 'paid') {
          setPaymentModal((prev) =>
            prev && prev.order.orderId === orderId ? { ...prev, order: data.order, status: 'paid' } : prev,
          );
          notify('支付成功，积分已到账');
          queryClient.invalidateQueries({ queryKey: [QueryKeys.balance] });
          loadSummaryAndUsage();
          loadCommerce();
        }
      } catch {
        /* transient network error — keep polling */
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [token, paymentModal, notify, queryClient, loadSummaryAndUsage, loadCommerce]);

  const sortedPlans = useMemo(() => {
    return [...plans].sort((a, b) => Number(a.sortOrder ?? 10) - Number(b.sortOrder ?? 10));
  }, [plans]);

  const navItems: { key: WalletTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'topup', label: '会员与充值', icon: CreditCard },
    { key: 'usage', label: '用量与账单', icon: Activity },
    { key: 'orders', label: '充值订单', icon: Receipt },
    { key: 'referral', label: '邀请返佣', icon: Gift },
    { key: 'pricing', label: '模型价格', icon: Tag },
  ];

  const inviteLink = useMemo(() => {
    const code = referralInfo?.referral?.inviteCode;
    if (!code || typeof window === 'undefined') return '';
    return `${window.location.origin}/register?ref=${encodeURIComponent(code)}`;
  }, [referralInfo]);

  return (
    <div className="bg-surface-primary text-text-primary flex h-full w-full min-w-0 flex-col overflow-hidden">
      {/* Native Top Header */}
      <header className="border-border-light bg-surface-primary flex h-13 shrink-0 items-center justify-between border-b px-4 md:px-6">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="bg-surface-inverted text-text-inverted flex size-7 items-center justify-center rounded-lg">
              <Wallet className="size-3.5" />
            </div>
            <span className="text-sm font-semibold tracking-tight">Banchat 会员与钱包</span>
          </div>
          <span className="text-border-medium hidden sm:inline">|</span>
          <nav className="hidden items-center gap-1 sm:flex">
            <Button variant="ghost" size="xs" onClick={() => navigate('/c/new')} className="text-text-secondary gap-1.5">
              <ArrowLeft className="size-3.5" />
              返回对话
            </Button>
            <Button variant="ghost" size="xs" onClick={() => navigate('/studio')} className="text-text-secondary gap-1.5">
              <Sparkles className="size-3.5" />
              生图工作台
            </Button>
            <Button variant="ghost" size="xs" onClick={() => navigate('/vault')} className="text-text-secondary gap-1.5">
              <Archive className="size-3.5" />
              本地档案库
            </Button>
            {user?.role === 'ADMIN' && (
              <Button variant="ghost" size="xs" onClick={() => navigate('/admin')} className="text-text-secondary gap-1.5">
                <Settings className="size-3.5" />
                运营后台
              </Button>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleCheckin} className="gap-1.5 text-xs">
            <CalendarCheck className="text-status-success size-3.5" />
            每日签到
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              loadSummaryAndUsage();
              loadCommerce();
            }}
            disabled={loading}
            className="gap-1.5 text-xs"
          >
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
            刷新
          </Button>
        </div>
      </header>

      {/* Body: Left Rail + Main Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="border-border-light bg-surface-sidebar hidden w-56 shrink-0 flex-col gap-1 border-r px-3 py-4 md:flex">
          <div className="text-text-muted px-2.5 pb-1 text-xs font-medium">财务与权益</div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors',
                  active
                    ? 'bg-surface-nav-selected text-text-primary font-medium'
                    : 'text-text-secondary hover:bg-surface-nav-hover hover:text-text-primary',
                )}
              >
                <Icon className={cn('size-4 shrink-0', active ? 'text-text-primary' : 'text-text-secondary')} />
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
                className={cn(
                  'shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium',
                  tab === item.key ? 'bg-surface-nav-selected text-text-primary' : 'text-text-secondary',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <main className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-8 md:py-6">
            <div className="mx-auto w-full max-w-[1440px] space-y-5">
              {/* Top KPI Strip (InsightsView style) */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Panel>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-text-muted text-xs">当前可用积分</span>
                    {group && (
                      <StatusPill tone={group.discount < 1 ? 'info' : 'neutral'}>
                        {group.name}
                        {group.discount < 1 ? ` · ${Math.round(group.discount * 10)}折` : ''}
                      </StatusPill>
                    )}
                  </div>
                  <div className="text-text-primary mt-2.5 text-3xl leading-none font-semibold tabular-nums">
                    {balance === null ? '--' : balance.toLocaleString()}
                  </div>
                  <div className="text-text-secondary mt-2 flex items-center justify-between text-xs">
                    <span>
                      {group?.expiresAt ? `会员至 ${fmtShortDate(group.expiresAt)}` : '长期有效积分'}
                    </span>
                    <span>并发上限 {group?.maxConcurrency ?? 3}</span>
                  </div>
                </Panel>

                <Panel>
                  <span className="text-text-muted text-xs">今日消耗积分</span>
                  <div className="text-text-primary mt-2.5 text-3xl leading-none font-semibold tabular-nums">
                    {summary ? summary.todaySpent.toLocaleString() : '--'}
                  </div>
                  <div className="text-text-secondary mt-2 text-xs">含对话与 AI 生图实时扣费</div>
                </Panel>

                <Panel>
                  <span className="text-text-muted text-xs">本月累计消耗</span>
                  <div className="text-text-primary mt-2.5 text-3xl leading-none font-semibold tabular-nums">
                    {summary ? summary.monthSpent.toLocaleString() : '--'}
                  </div>
                  <div className="text-text-secondary mt-2 text-xs">当月自然日累计用量</div>
                </Panel>

                <Panel>
                  <span className="text-text-muted text-xs">累计充值与赠送</span>
                  <div className="text-status-success mt-2.5 text-3xl leading-none font-semibold tabular-nums">
                    +{summary ? fmtCompact(summary.totalCredited) : '--'}
                  </div>
                  <div className="text-text-secondary mt-2 text-xs tabular-nums">
                    精确 +{summary ? summary.totalCredited.toLocaleString() : 0} 积分
                  </div>
                </Panel>
              </div>

              {/* 1. Membership & Top-up Tab */}
              {tab === 'topup' && (
                <div className="space-y-6">
                  <PageHeader
                    title="会员套餐与积分充值"
                    description="购买即刻到账；含会员权益的套餐将自动升级等级折扣并延长有效期"
                    actions={
                      <>
                        <Button size="sm" variant="outline" onClick={() => setTab('pricing')} className="gap-1.5 text-xs">
                          <Tag className="size-3.5" />
                          模型价格表
                        </Button>
                        <div className="border-border-light bg-surface-secondary inline-flex rounded-lg border p-0.5 text-xs">
                          {(['alipay', 'wxpay'] as const).map((ch) => (
                            <button
                              key={ch}
                              type="button"
                              onClick={() => setPayChannel(ch)}
                              className={cn(
                                'rounded-md px-3 py-1 font-medium transition-colors',
                                payChannel === ch
                                  ? 'bg-surface-primary text-text-primary shadow-xs'
                                  : 'text-text-secondary hover:text-text-primary',
                              )}
                            >
                              {ch === 'alipay' ? '支付宝' : '微信支付'}
                            </button>
                          ))}
                        </div>
                      </>
                    }
                  />

                  {/* Plans Grid */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {sortedPlans.map((p, idx) => {
                      const isFeatured = Boolean(p.badge) || idx === 1;
                      const per10k = p.credits > 0 ? Math.round((p.priceCny / p.credits) * 10000 * 100) / 100 : 0;
                      const features: string[] = Array.isArray(p.features) ? p.features : [];
                      return (
                        <Panel
                          key={p.id}
                          className={cn(
                            'flex cursor-pointer flex-col justify-between transition-all hover:-translate-y-0.5 hover:shadow-sm',
                            isFeatured && 'border-border-heavy',
                          )}
                          onClick={() => openCheckout(p)}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-text-primary text-base font-semibold">{p.name}</div>
                                <div className="text-text-secondary mt-0.5 text-xs">
                                  {p.type === 'subscription' ? '周期会员订阅' : '通用积分充值包'}
                                </div>
                              </div>
                              {(p.badge || idx === 1) && (
                                <StatusPill tone="info">{p.badge || '推荐'}</StatusPill>
                              )}
                            </div>

                            <div className="mt-4 flex items-baseline gap-2">
                              <span className="text-text-primary text-3xl font-bold tracking-tight tabular-nums">
                                {fmtCurrency(p.priceCny)}
                              </span>
                              {p.originalPriceCny && (
                                <span className="text-text-muted text-xs line-through tabular-nums">
                                  {fmtCurrency(p.originalPriceCny)}
                                </span>
                              )}
                              <span className="text-text-muted ms-auto text-xs tabular-nums">
                                约 ¥{per10k} / 万积分
                              </span>
                            </div>

                            <div className="mt-3 flex flex-wrap gap-1.5">
                              <StatusPill tone="info">到账 {Number(p.credits || 0).toLocaleString()} 积分</StatusPill>
                              {p.grantGroup && (
                                <StatusPill tone="success">
                                  <Shield className="size-3" />
                                  升级 {p.grantGroup} {p.durationDays > 0 ? `· ${p.durationDays}天` : '· 永久'}
                                </StatusPill>
                              )}
                            </div>

                            {p.description && (
                              <p className="text-text-secondary mt-3 text-xs leading-relaxed">{p.description}</p>
                            )}

                            {features.length > 0 && (
                              <ul className="border-border-light mt-4 space-y-2 border-t pt-3 text-xs">
                                {features.map((feat, fIdx) => (
                                  <li key={fIdx} className="text-text-secondary flex items-start gap-2">
                                    <Check className="text-status-success mt-0.5 size-3.5 shrink-0" />
                                    <span>{feat}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>

                          <Button
                            className="mt-5 w-full"
                            variant={isFeatured ? 'default' : 'outline'}
                            onClick={(e) => {
                              e.stopPropagation();
                              openCheckout(p);
                            }}
                          >
                            立即购买
                          </Button>
                        </Panel>
                      );
                    })}
                  </div>

                  {/* Card Key Redeem Bar */}
                  <Panel className="p-4">
                    <form onSubmit={handleRedeem} className="flex flex-wrap items-center gap-3">
                      <div className="bg-surface-secondary text-text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
                        <Coins className="size-4" />
                      </div>
                      <div className="min-w-[220px] flex-1">
                        <Input
                          value={redeemInput}
                          onChange={(e) => setRedeemInput(e.target.value)}
                          placeholder="已有卡密兑换码？输入（例如 BC-XXXXXXXX）立即充值..."
                          className="h-9 text-xs"
                        />
                      </div>
                      <Button type="submit" size="sm" disabled={!redeemInput.trim()}>
                        立即兑换
                      </Button>
                    </form>
                  </Panel>
                </div>
              )}

              {/* 5. Model Pricing Tab */}
              {tab === 'pricing' && (
                <div className="space-y-5">
                  <PageHeader
                    title="模型价格表"
                    description="对话按 Token 实扣（输入与输出分别乘倍率），生图按模型 × 比例 × 画质计费；失败任务积分自动全额退回"
                  />

                  <Panel className="bg-surface-secondary/40 border-dashed p-3.5">
                    <div className="text-text-secondary flex items-start gap-2 text-xs leading-relaxed">
                      <Info className="text-status-info mt-0.5 size-3.5 shrink-0" />
                      <span>
                        每条消息的实际扣费 = 输入 tokens × 输入倍率 + 输出 tokens × 输出倍率（或固定积分），扣费明细在
                        <button
                          type="button"
                          onClick={() => setTab('usage')}
                          className="text-text-primary mx-1 underline-offset-2 hover:underline"
                        >
                          用量与账单
                        </button>
                        中逐条可查；AI 回复末尾也会标注本次消耗。
                      </span>
                    </div>
                  </Panel>

                  {/* Chat models */}
                  <Panel className="overflow-hidden p-0">
                    <div className="border-border-light border-b px-5 py-3.5">
                      <h3 className="text-text-primary text-sm font-semibold">对话模型 · 按 Token 计费</h3>
                      <p className="text-text-secondary mt-0.5 text-xs">未单独配置的模型按默认倍率（1 积分 / 1K tokens）计费</p>
                    </div>
                    {pricingLoading && !pricingData ? (
                      <div className="text-text-secondary flex items-center justify-center gap-2 py-10 text-sm">
                        <Spinner className="size-4" />
                        正在加载价格表...
                      </div>
                    ) : (pricingData?.chatModels.length ?? 0) === 0 ? (
                      <EmptyState
                        icon={Tag}
                        title="管理员尚未发布对话模型价格"
                        description="发布后这里会展示每个模型的输入 / 输出单价"
                        className="py-10"
                      />
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-start text-sm">
                          <thead className={TABLE_HEAD_CLS}>
                            <tr>
                              <th className="px-4 py-3">模型</th>
                              <th className="px-4 py-3">输入单价</th>
                              <th className="px-4 py-3">输出单价</th>
                              <th className="px-4 py-3">单条固定</th>
                              <th className="px-4 py-3">参考消耗</th>
                            </tr>
                          </thead>
                          <tbody className="divide-border-light divide-y">
                            {pricingData!.chatModels.map((p) => {
                              const per1kIn = Math.round(p.inputMultiplier * 1000);
                              const per1kOut = Math.round(p.outputMultiplier * 1000);
                              const sample =
                                p.fixedCredits > 0
                                  ? `每条固定 ${p.fixedCredits} 积分`
                                  : `1K 入 + 1K 出 ≈ ${(per1kIn + per1kOut).toLocaleString()} 积分`;
                              return (
                                <tr key={p.model} className="hover:bg-surface-hover transition-colors">
                                  <td className="text-text-primary px-4 py-3 font-medium">{p.model}</td>
                                  <td className="text-text-secondary px-4 py-3 tabular-nums">
                                    {per1kIn.toLocaleString()} 积分 / 1K tokens
                                  </td>
                                  <td className="text-text-secondary px-4 py-3 tabular-nums">
                                    {per1kOut.toLocaleString()} 积分 / 1K tokens
                                  </td>
                                  <td className="text-text-secondary px-4 py-3 tabular-nums">
                                    {p.fixedCredits > 0 ? `${p.fixedCredits} 积分` : '—'}
                                  </td>
                                  <td className="text-text-muted px-4 py-3 text-xs tabular-nums">{sample}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </Panel>

                  {/* Image models */}
                  <Panel className="overflow-hidden p-0">
                    <div className="border-border-light border-b px-5 py-3.5">
                      <h3 className="text-text-primary text-sm font-semibold">生图模型 · 按张计费</h3>
                      <p className="text-text-secondary mt-0.5 text-xs">
                        基准 1:1（1024×1024）单张价格；横竖幅 ×1.25、其他比例 ×1.2，高清画质 ×1.5
                      </p>
                    </div>
                    {(pricingData?.imageModels.length ?? 0) === 0 ? (
                      <EmptyState
                        icon={Sparkles}
                        title="暂无上架的生图模型"
                        description="管理员配置后即可在生图工作台使用"
                        className="py-10"
                      />
                    ) : (
                      <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
                        {pricingData!.imageModels.map((m) => (
                          <div
                            key={m.id}
                            className="border-border-light bg-surface-primary/60 flex items-center gap-3 rounded-xl border p-3"
                          >
                            <ModelIdentityTile id={m.id} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-text-primary truncate text-sm font-semibold">{m.name}</span>
                                <StatusPill tone="neutral">{m.badge}</StatusPill>
                              </div>
                              {m.description && (
                                <div className="text-text-secondary mt-0.5 truncate text-xs">{m.description}</div>
                              )}
                            </div>
                            <div className="shrink-0 text-end">
                              <div className="text-text-primary text-sm font-bold tabular-nums">{m.baseCredits}</div>
                              <div className="text-text-muted text-xs">积分/张起</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </Panel>
                </div>
              )}

              {/* 2. Usage & Ledger Tab */}
              {tab === 'usage' && (
                <div className="space-y-4">
                  <PageHeader title="用量与消费明细" description="实时同步全站对话模型扣费、AI 生图结算与充值记录" />

                  <Panel className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="border-border-light bg-surface-secondary inline-flex rounded-lg border p-0.5">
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
                            onClick={() => {
                              setFilter(k);
                              setPage(1);
                            }}
                            className={cn(
                              'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                              filter === k
                                ? 'bg-surface-primary text-text-primary shadow-xs'
                                : 'text-text-secondary hover:text-text-primary',
                            )}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="relative">
                        <Search className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
                        <Input
                          value={query}
                          onChange={(e) => {
                            setQuery(e.target.value);
                            setPage(1);
                          }}
                          placeholder="按模型或备注筛选..."
                          className="h-8 w-52 pl-8 text-xs"
                        />
                      </div>
                    </div>

                    <div className="border-border-light bg-surface-secondary/50 flex items-center gap-3 rounded-lg border px-3 py-1.5 text-xs tabular-nums">
                      <span>
                        记录 <strong className="text-text-primary font-semibold">{usageData.total.toLocaleString()}</strong>
                      </span>
                      <span className="text-border-medium">|</span>
                      <span>
                        筛选消耗{' '}
                        <strong className="text-status-error font-semibold">
                          -{usageData.filteredSpent.toLocaleString()}
                        </strong>{' '}
                        积分
                      </span>
                    </div>
                  </Panel>

                  <Panel className="overflow-hidden p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-xs">
                        <thead className={TABLE_HEAD_CLS}>
                          <tr>
                            <th className="px-4 py-3">时间 / 类型</th>
                            <th className="px-4 py-3">模型</th>
                            <th className="px-4 py-3">消费 / 充值详情</th>
                            <th className="px-4 py-3">Tokens</th>
                            <th className="px-4 py-3">积分变动</th>
                          </tr>
                        </thead>
                        <tbody className="divide-border-light divide-y">
                          {usageData.items.map((item, idx) => {
                            const meta = TYPE_META[item.type] || { label: item.type, tone: 'neutral' as StatusTone };
                            return (
                              <tr key={idx} className="hover:bg-surface-hover transition-colors">
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <div className="text-text-secondary text-xs tabular-nums">
                                    {fmtDate(item.createdAt)}
                                  </div>
                                  <div className="mt-1">
                                    <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  {item.model ? (
                                    <span className="bg-surface-secondary text-text-primary rounded px-2 py-0.5 font-mono text-xs">
                                      {item.model}
                                    </span>
                                  ) : (
                                    <span className="text-text-muted">-</span>
                                  )}
                                </td>
                                <td className="text-text-primary max-w-md truncate px-4 py-3 font-medium">
                                  {item.note || item.type}
                                </td>
                                <td className="text-text-secondary px-4 py-3 tabular-nums">
                                  {item.tokens ? Number(item.tokens).toLocaleString() : '-'}
                                </td>
                                <td className="px-4 py-3 tabular-nums">
                                  <StatusPill tone={item.delta >= 0 ? 'success' : 'error'}>
                                    {item.delta >= 0
                                      ? `+${Number(item.delta).toLocaleString()}`
                                      : Number(item.delta).toLocaleString()}
                                  </StatusPill>
                                </td>
                              </tr>
                            );
                          })}
                          {usageData.items.length === 0 && (
                            <tr>
                              <td colSpan={5}>
                                <EmptyState icon={Activity} title="暂无符合条件的使用记录" />
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    <PaginationBar
                      page={page}
                      totalPages={usageData.totalPages}
                      total={usageData.total}
                      onPageChange={setPage}
                    />
                  </Panel>
                </div>
              )}

              {/* 3. Orders Tab */}
              {tab === 'orders' && (
                <div className="space-y-4">
                  <PageHeader title="我的充值订单" description="如支付完成后订单状态未刷新，可点击「刷新状态」同步" />
                  <Panel className="overflow-hidden p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-xs">
                        <thead className={TABLE_HEAD_CLS}>
                          <tr>
                            <th className="px-4 py-3">订单号</th>
                            <th className="px-4 py-3">套餐</th>
                            <th className="px-4 py-3">实付金额</th>
                            <th className="px-4 py-3">积分</th>
                            <th className="px-4 py-3">状态</th>
                            <th className="px-4 py-3">下单时间</th>
                            <th className="px-4 py-3 text-end">操作</th>
                          </tr>
                        </thead>
                        <tbody className="divide-border-light divide-y">
                          {orders.map((o) => {
                            const tone: StatusTone =
                              o.status === 'paid' ? 'success' : o.status === 'cancelled' ? 'neutral' : 'warning';
                            const label =
                              o.status === 'paid' ? '已支付' : o.status === 'cancelled' ? '已关闭' : '待支付';
                            return (
                              <tr key={o.orderId} className="hover:bg-surface-hover transition-colors">
                                <td className="px-4 py-3 font-mono font-medium">{o.orderId}</td>
                                <td className="px-4 py-3">
                                  <span>{o.planId}</span>
                                  {o.couponCode && (
                                    <StatusPill tone="info" className="ml-1.5">
                                      券 {o.couponCode}
                                    </StatusPill>
                                  )}
                                </td>
                                <td className="text-status-success px-4 py-3 font-semibold tabular-nums">
                                  {fmtCurrency(o.amountCny)}
                                </td>
                                <td className="px-4 py-3 tabular-nums">{Number(o.credits || 0).toLocaleString()}</td>
                                <td className="px-4 py-3">
                                  <StatusPill tone={tone} dot>
                                    {label}
                                  </StatusPill>
                                </td>
                                <td className="text-text-secondary px-4 py-3 whitespace-nowrap tabular-nums">
                                  {fmtDate(o.createdAt)}
                                </td>
                                <td className="px-4 py-3 text-end">
                                  {o.status === 'pending' && (
                                    <Button
                                      size="xs"
                                      variant="outline"
                                      onClick={() =>
                                        setPaymentModal({
                                          order: o,
                                          payUrl: null,
                                          status: 'pending',
                                        })
                                      }
                                    >
                                      查验状态
                                    </Button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                          {orders.length === 0 && (
                            <tr>
                              <td colSpan={7}>
                                <EmptyState icon={Receipt} title="暂无充值订单" />
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </Panel>
                </div>
              )}

              {/* 4. Referral Tab */}
              {tab === 'referral' && referralInfo?.referral && (
                <div className="space-y-4">
                  <PageHeader
                    title="邀请好友返佣"
                    description={`每邀请 1 位好友绑定邀请码，双方各得 ${referralInfo.bonusCredits.toLocaleString()} 积分${
                      referralInfo.commissionRate > 0
                        ? `；好友每次充值还将额外返佣 ${Math.round(referralInfo.commissionRate * 100)}% 积分`
                        : ''
                    }`}
                  />

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <Panel className="space-y-4">
                      <div className="bg-surface-secondary/60 border-border-light flex items-center justify-between gap-3 rounded-lg border p-4">
                        <div>
                          <div className="text-text-secondary text-xs">我的专属邀请码</div>
                          <div className="text-text-primary mt-1 font-mono text-xl font-bold tracking-wider">
                            {referralInfo.referral.inviteCode}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              navigator.clipboard.writeText(referralInfo.referral.inviteCode);
                              notify(`已复制邀请码：${referralInfo.referral.inviteCode}`);
                            }}
                            className="gap-1.5 text-xs"
                          >
                            <Copy className="size-3.5" />
                            复制邀请码
                          </Button>
                          {inviteLink && (
                            <Button
                              size="sm"
                              onClick={() => {
                                navigator.clipboard.writeText(inviteLink);
                                notify('已复制专属邀请链接');
                              }}
                              className="gap-1.5 text-xs"
                            >
                              <Link2 className="size-3.5" />
                              复制邀请链接
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="border-border-light rounded-lg border p-3.5">
                          <div className="text-text-secondary">已邀请好友</div>
                          <div className="text-text-primary mt-1 text-2xl font-semibold tabular-nums">
                            {referralInfo.referral.invitedCount} <span className="text-xs font-normal">人</span>
                          </div>
                        </div>
                        <div className="border-border-light rounded-lg border p-3.5">
                          <div className="text-text-secondary">累计获得奖励</div>
                          <div className="text-status-success mt-1 text-2xl font-semibold tabular-nums">
                            +{Number(referralInfo.referral.earnedCredits || 0).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    </Panel>

                    <Panel className="space-y-4">
                      <div>
                        <h3 className="text-text-primary inline-flex items-center gap-1.5 text-sm font-semibold">
                          绑定好友邀请码
                          <TooltipAnchor
                            description="每个账号仅可绑定一次邀请人，绑定后双方即时获赠积分"
                            render={
                              <button
                                type="button"
                                aria-label="邀请码说明"
                                className="text-text-muted hover:text-text-secondary"
                              >
                                <Info className="size-3.5" />
                              </button>
                            }
                          />
                        </h3>
                        <p className="text-text-secondary mt-1 text-xs">
                          {referralInfo.referral.invitedBy
                            ? '你已完成邀请关系绑定，感谢支持'
                            : `填写好友邀请码即可立领 ${referralInfo.bonusCredits.toLocaleString()} 体验积分`}
                        </p>
                      </div>

                      {!referralInfo.referral.invitedBy ? (
                        <div className="flex gap-2">
                          <Input
                            value={friendCode}
                            onChange={(e) => setFriendCode(e.target.value)}
                            placeholder="填写好友邀请码（如 INV-XXXXXX）"
                            className="flex-1 text-xs"
                          />
                          <Button
                            size="sm"
                            onClick={async () => {
                              if (!token || !friendCode.trim()) return;
                              const res = await fetch('/billing/referral/claim', {
                                method: 'POST',
                                headers: {
                                  'Content-Type': 'application/json',
                                  Authorization: `Bearer ${token}`,
                                },
                                body: JSON.stringify({ inviteCode: friendCode.trim() }),
                              });
                              const data = await res.json();
                              if (!res.ok) return notify(data.message || '绑定失败', true);
                              notify(`绑定成功，双方各获 ${data.bonusCredits} 积分`);
                              setFriendCode('');
                              queryClient.invalidateQueries({ queryKey: [QueryKeys.balance] });
                              loadSummaryAndUsage();
                              loadCommerce();
                            }}
                          >
                            领取奖励
                          </Button>
                        </div>
                      ) : (
                        <StatusPill tone="success">已绑定邀请人</StatusPill>
                      )}
                    </Panel>
                  </div>
                </div>
              )}
            </div>
          </main>
        </div>
      </div>

      {/* Checkout & Coupon Modal */}
      <OGDialog open={Boolean(checkoutPlan)} onOpenChange={(v) => !v && setCheckoutPlan(null)}>
        <OGDialogContent className="w-11/12 max-w-md p-5">
          <OGDialogHeader>
            <OGDialogTitle>确认购买 · {checkoutPlan?.name}</OGDialogTitle>
            <OGDialogDescription>
              到账 {Number(checkoutPlan?.credits || 0).toLocaleString()} 积分
              {checkoutPlan?.grantGroup
                ? ` · 自动升级 ${checkoutPlan.grantGroup}${checkoutPlan.durationDays > 0 ? ` (${checkoutPlan.durationDays}天)` : ''}`
                : ''}
            </OGDialogDescription>
          </OGDialogHeader>

          {checkoutPlan && (
            <div className="mt-3 space-y-4 text-xs">
              <div>
                <label className="text-text-secondary mb-1.5 block">选择支付方式</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['alipay', 'wxpay'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setPayChannel(ch)}
                      className={cn(
                        'rounded-lg border px-3 py-2 text-xs font-medium transition-colors',
                        payChannel === ch
                          ? 'border-border-heavy bg-surface-secondary text-text-primary'
                          : 'border-border-light text-text-secondary hover:bg-surface-hover',
                      )}
                    >
                      {ch === 'alipay' ? '支付宝' : '微信支付'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-text-secondary mb-1.5 block">优惠码（可选）</label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
                    <Input
                      value={couponCode}
                      onChange={(e) => {
                        setCouponCode(e.target.value);
                        if (couponPreview) setCouponPreview(null);
                      }}
                      placeholder="输入优惠码..."
                      className="h-8 pl-8 text-xs uppercase"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!couponCode.trim() || checkingCoupon}
                    onClick={handlePreviewCoupon}
                  >
                    {checkingCoupon ? '验证中' : '验证'}
                  </Button>
                </div>
              </div>

              <div className="border-border-light bg-surface-secondary/50 space-y-1.5 rounded-lg border p-3 tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">套餐原价</span>
                  <span>{fmtCurrency(checkoutPlan.priceCny)}</span>
                </div>
                {couponPreview && (
                  <div className="text-status-success flex items-center justify-between">
                    <span>优惠券 ({couponPreview.code})</span>
                    <span>-{fmtCurrency(couponPreview.savedCny)}</span>
                  </div>
                )}
                <div className="border-border-light flex items-center justify-between border-t pt-2 text-sm font-semibold">
                  <span>应付金额</span>
                  <span>
                    {fmtCurrency(couponPreview ? couponPreview.finalAmountCny : checkoutPlan.priceCny)}
                  </span>
                </div>
              </div>

              <OGDialogFooter>
                <Button type="button" variant="outline" size="sm" onClick={() => setCheckoutPlan(null)}>
                  取消
                </Button>
                <Button type="button" size="sm" disabled={submittingOrder} onClick={handleConfirmOrder}>
                  {submittingOrder ? '创建订单中...' : '确认并前往支付'}
                </Button>
              </OGDialogFooter>
            </div>
          )}
        </OGDialogContent>
      </OGDialog>

      {/* Payment Status Polling Modal */}
      <OGDialog open={Boolean(paymentModal)} onOpenChange={(v) => !v && setPaymentModal(null)}>
        <OGDialogContent className="w-11/12 max-w-md p-5">
          <OGDialogHeader>
            <OGDialogTitle>
              {paymentModal?.status === 'paid'
                ? '支付成功，积分已到账'
                : paymentModal?.status === 'cancelled'
                  ? '订单已关闭'
                  : '等待支付确认'}
            </OGDialogTitle>
            <OGDialogDescription>订单号：{paymentModal?.order?.orderId}</OGDialogDescription>
          </OGDialogHeader>

          {paymentModal && (
            <div className="mt-3 space-y-4 text-xs">
              {paymentModal.status === 'paid' ? (
                <div className="border-status-success-border bg-status-success-subtle text-status-success flex items-center gap-3 rounded-lg border p-4">
                  <CheckCircle2 className="size-6 shrink-0" />
                  <div>
                    <div className="font-semibold">
                      已到账 {Number(paymentModal.order.credits || 0).toLocaleString()} 积分
                    </div>
                    <div className="mt-0.5 opacity-90">
                      实付 {fmtCurrency(paymentModal.order.amountCny)}，钱包余额与会员等级已刷新
                    </div>
                  </div>
                </div>
              ) : (
                <div className="border-border-light bg-surface-secondary/50 flex flex-col items-center gap-3 rounded-lg border p-5 text-center">
                  <Spinner className="size-6" />
                  <div>
                    <div className="text-text-primary font-medium">
                      应付金额 {fmtCurrency(paymentModal.order.amountCny)}
                    </div>
                    <div className="text-text-secondary mt-1">
                      正在自动轮询支付结果，完成付款后本页面将自动到账刷新
                    </div>
                  </div>
                  {!paymentModal.payUrl && (
                    <p className="text-text-muted text-xs">
                      若站点未配置在线支付网关，可联系管理员在后台补单或使用卡密兑换
                    </p>
                  )}
                </div>
              )}

              <OGDialogFooter className="gap-2">
                {paymentModal.status === 'pending' && paymentModal.payUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => window.open(paymentModal.payUrl!, '_blank', 'noopener,noreferrer')}
                    className="gap-1.5"
                  >
                    <ExternalLink className="size-3.5" />
                    打开支付页
                  </Button>
                )}
                {paymentModal.status === 'pending' && (
                  <Button type="button" size="sm" variant="outline" onClick={manualCheckPayment}>
                    我已付款，立即查验
                  </Button>
                )}
                <Button type="button" size="sm" onClick={() => setPaymentModal(null)}>
                  {paymentModal.status === 'paid' ? '完成' : '后台等待'}
                </Button>
              </OGDialogFooter>
            </div>
          )}
        </OGDialogContent>
      </OGDialog>
    </div>
  );
}
