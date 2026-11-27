import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { QueryKeys } from 'librechat-data-provider';
import { Button, Input, OGDialog, OGDialogContent, OGDialogHeader, OGDialogTitle } from '@librechat/client';
import { CalendarCheck, Copy, Gift } from 'lucide-react';
import type { RefObject } from 'react';
import { useAuthContext } from '~/hooks/AuthContext';

type Plan = {
  id: string;
  name: string;
  priceCny: number;
  credits: number;
  description: string;
};

type UsageSummary = {
  todaySpent: number;
  monthSpent: number;
  totalCredited: number;
};

type LedgerItem = {
  source?: 'chat' | 'billing';
  type: string;
  delta: number;
  note?: string;
  createdAt: string;
};

type LedgerFilter = 'all' | 'chat' | 'billing';

const TYPE_LABEL: Record<string, string> = {
  chat: '对话',
  hold: '生图',
  settle: '生图结算',
  refund: '退款',
  redeem: '卡密',
  purchase: '充值',
  grant: '赠送',
};

function formatTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function RedeemModal({
  open,
  onOpenChange,
  triggerRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef?: RefObject<HTMLButtonElement | HTMLDivElement | null>;
}) {
  const { token } = useAuthContext();
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [friendCode, setFriendCode] = useState('');
  const [balance, setBalance] = useState<number | null>(null);
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [ledger, setLedger] = useState<LedgerItem[]>([]);
  const [referral, setReferral] = useState<{ inviteCode: string; invitedCount: number; earnedCredits: number; invitedBy?: string | null } | null>(null);
  const [payChannel, setPayChannel] = useState<'alipay' | 'wxpay'>('alipay');
  const [filter, setFilter] = useState<LedgerFilter>('all');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const fetchBillingData = useCallback(
    async (activeFilter: LedgerFilter) => {
      if (!token) return;
      try {
        const [balRes, planRes, refRes] = await Promise.all([
          fetch(`/billing/balance?filter=${activeFilter}&limit=40`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch('/billing/plans'),
          fetch('/billing/referral', { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        if (balRes.ok) {
          const data = await balRes.json();
          setBalance(data.tokenCredits ?? 0);
          setSummary(data.summary ?? null);
          setLedger(data.ledger ?? []);
        }
        if (planRes.ok) {
          const data = await planRes.json();
          setPlans(data.plans ?? []);
        }
        if (refRes.ok) {
          const data = await refRes.json();
          setReferral(data.referral ?? null);
        }
      } catch {
        /* Billing service may be offline in local dev */
      }
    },
    [token],
  );

  useEffect(() => {
    if (open) {
      setStatusMsg('');
      setErrorMsg('');
      fetchBillingData(filter);
    }
  }, [open, filter, fetchBillingData]);

  const handleCheckin = async () => {
    if (!token) return;
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await fetch('/billing/checkin', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || '签到失败');
      } else {
        setStatusMsg(`签到成功！获得 ${data.credits} 积分`);
        setBalance(data.balanceAfter);
        queryClient.invalidateQueries({ queryKey: [QueryKeys.balance] });
        fetchBillingData(filter);
      }
    } catch {
      setErrorMsg('签到服务暂不可用');
    }
  };

  const handleBuyPlan = async (planId: string) => {
    if (!token) return;
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await fetch('/billing/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ planId, channel: payChannel }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || '下单失败');
      } else if (data.payUrl) {
        window.open(data.payUrl, '_blank', 'noopener,noreferrer');
        setStatusMsg(`订单 ${data.order.orderId} 已创建，请在新窗口完成支付`);
      } else {
        setStatusMsg(`订单 ${data.order.orderId} 已创建（暂未配置在线支付，请联系管理员补单或使用卡密）`);
      }
    } catch {
      setErrorMsg('无法连接支付服务');
    }
  };

  const handleClaimReferral = async () => {
    if (!token || !friendCode.trim()) return;
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await fetch('/billing/referral/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ inviteCode: friendCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || '绑定失败');
      } else {
        setStatusMsg(`绑定成功！双方各得 ${data.bonusCredits} 积分`);
        setBalance(data.balanceAfter);
        setFriendCode('');
        queryClient.invalidateQueries({ queryKey: [QueryKeys.balance] });
        fetchBillingData(filter);
      }
    } catch {
      setErrorMsg('网络错误');
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !token) return;
    setLoading(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await fetch('/billing/redeem', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: code.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || '兑换失败');
      } else {
        setStatusMsg(`兑换成功！到账 ${data.credits.toLocaleString()} 积分`);
        setBalance(data.balanceAfter);
        setCode('');
        queryClient.invalidateQueries({ queryKey: [QueryKeys.balance] });
        fetchBillingData(filter);
      }
    } catch {
      setErrorMsg('无法连接计费服务，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <OGDialog open={open} onOpenChange={onOpenChange} triggerRef={triggerRef}>
      <OGDialogContent className="max-h-[88vh] w-11/12 max-w-xl overflow-y-auto shadow-2xl">
        <OGDialogHeader>
          <OGDialogTitle className="flex items-center justify-between pr-6">
            <span>积分中心与消费明细</span>
            <Button type="button" size="sm" variant="outline" onClick={handleCheckin} className="gap-1.5 text-xs">
              <CalendarCheck className="h-3.5 w-3.5 text-emerald-500" />
              每日签到领积分
            </Button>
          </OGDialogTitle>
        </OGDialogHeader>
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-surface-secondary rounded-lg p-3">
              <div className="text-text-secondary text-xs">当前可用积分</div>
              <div className="text-text-primary mt-0.5 text-lg font-semibold">
                {balance === null ? '--' : balance.toLocaleString()}
              </div>
            </div>
            <div className="bg-surface-secondary rounded-lg p-3">
              <div className="text-text-secondary text-xs">今日消耗</div>
              <div className="text-text-primary mt-0.5 text-lg font-semibold">
                {summary ? summary.todaySpent.toLocaleString() : '--'}
              </div>
            </div>
            <div className="bg-surface-secondary rounded-lg p-3">
              <div className="text-text-secondary text-xs">本月消耗</div>
              <div className="text-text-primary mt-0.5 text-lg font-semibold">
                {summary ? summary.monthSpent.toLocaleString() : '--'}
              </div>
            </div>
          </div>

          <form onSubmit={handleRedeem} className="flex gap-2">
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="输入兑换码，例如 BC-XXXXXXXX"
              disabled={loading}
              className="flex-1"
            />
            <Button type="submit" disabled={loading || !code.trim()}>
              {loading ? '兑换中...' : '立即兑换'}
            </Button>
          </form>

          {statusMsg && <p className="text-xs text-green-600 dark:text-green-400">{statusMsg}</p>}
          {errorMsg && <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>}

          {plans.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-text-secondary text-xs font-medium">在线充值套餐</span>
                <div className="flex gap-1 text-xs">
                  {(['alipay', 'wxpay'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setPayChannel(ch)}
                      className={`rounded px-2 py-0.5 ${
                        payChannel === ch ? 'bg-surface-active text-text-primary font-medium' : 'text-text-secondary'
                      }`}
                    >
                      {ch === 'alipay' ? '支付宝' : '微信支付'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {plans.map((p) => (
                  <div key={p.id} className="border-border-light flex flex-col justify-between rounded-lg border p-2.5">
                    <div>
                      <div className="font-medium">{p.name}</div>
                      <div className="text-text-primary mt-0.5 text-base font-bold">¥{p.priceCny}</div>
                      <div className="text-text-secondary text-xs">{p.credits.toLocaleString()} 积分</div>
                    </div>
                    <Button type="button" size="sm" variant="outline" onClick={() => handleBuyPlan(p.id)} className="mt-2 w-full text-xs">
                      立即购买
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {referral && (
            <div className="border-border-light bg-surface-secondary/50 space-y-2 rounded-lg border p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-medium">
                  <Gift className="h-3.5 w-3.5 text-amber-500" />
                  邀请好友各得 500 积分（已邀 {referral.invitedCount} 人）
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(referral.inviteCode);
                    setStatusMsg(`已复制我的邀请码：${referral.inviteCode}`);
                  }}
                  className="text-text-primary flex items-center gap-1 font-mono hover:underline"
                >
                  {referral.inviteCode}
                  <Copy className="h-3 w-3" />
                </button>
              </div>
              {!referral.invitedBy && (
                <div className="flex gap-2">
                  <Input
                    value={friendCode}
                    onChange={(e) => setFriendCode(e.target.value)}
                    placeholder="填写好友邀请码（限绑一次）"
                    className="h-7 flex-1 text-xs"
                  />
                  <Button type="button" size="sm" variant="outline" onClick={handleClaimReferral} className="h-7 text-xs">
                    领取奖励
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-text-secondary text-xs font-medium">积分流水</div>
              <div className="flex gap-1 text-xs">
                {(
                  [
                    ['all', '全部'],
                    ['chat', '对话扣费'],
                    ['billing', '充值与生图'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`rounded-md px-2 py-0.5 transition-colors ${
                      filter === key
                        ? 'bg-surface-active text-text-primary font-medium'
                        : 'text-text-secondary hover:bg-surface-hover'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {ledger.length === 0 ? (
              <div className="text-text-secondary py-4 text-center text-xs">暂无流水记录</div>
            ) : (
              <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1 text-xs">
                {ledger.map((item, idx) => (
                  <div key={idx} className="border-border-light flex items-center justify-between border-b pb-1.5">
                    <div className="flex min-w-0 items-center gap-2 pr-2">
                      <span className="bg-surface-secondary text-text-secondary shrink-0 rounded px-1.5 py-0.5 text-[10px]">
                        {TYPE_LABEL[item.type] || item.type}
                      </span>
                      <span className="text-text-primary truncate">{item.note || item.type}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-text-secondary text-[11px]">{formatTime(item.createdAt)}</span>
                      <span className={`font-medium tabular-nums ${item.delta >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                        {item.delta >= 0 ? `+${item.delta.toLocaleString()}` : item.delta.toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </OGDialogContent>
    </OGDialog>
  );
}
