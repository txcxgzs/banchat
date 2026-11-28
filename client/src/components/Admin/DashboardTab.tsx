import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Button, EmptyState, Spinner, TooltipAnchor } from '@librechat/client';
import { Activity, ArrowUpRight, Info, RefreshCw } from 'lucide-react';
import { cn } from '~/utils';
import {
  fmtCompact,
  fmtCurrency,
  PageHeader,
  Panel,
  StatusPill,
  TABLE_HEAD_CLS,
} from './types';
import type { AdminTabProps } from './types';

type DailyPoint = {
  date: string;
  isoDate: string;
  revenueCny: number;
  newUsers: number;
  chatSpent: number;
  imageSpent: number;
  credited: number;
};

type DashboardStats = {
  rangeDays: number;
  totalUsers: number;
  newUsersInRange: number;
  activeUsersInRange: number;
  payingUsersCount: number;
  conversionRate: number;
  totalImageTasks: number;
  completedImageTasks: number;
  failedImageTasks: number;
  paidOrdersCount: number;
  pendingOrdersCount: number;
  totalRevenueCny: number;
  rangeRevenueCny: number;
  todayRevenueCny: number;
  arpu: number;
  todaySpent: number;
  rangeSpent: number;
  daily: DailyPoint[];
  topModels: { model: string; spent: number; calls: number }[];
  topUsers: { userId: string; email: string; name: string; group: string; spent: number }[];
  channelSummary: { total: number; enabled: number; healthy: number; unhealthy: number };
};

type RangeOption = 7 | 14 | 30;
type ChartMetric = 'spent' | 'revenue' | 'users';

function Sparkline({
  values,
  label,
  formatVal = (v) => v.toLocaleString('zh-CN'),
}: {
  values: { date: string; value: number }[];
  label: string;
  formatVal?: (v: number) => string;
}) {
  const patternId = useId().replace(/:/g, '');
  const [activeIndex, setActiveIndex] = useState<number>();
  const points = useMemo(() => {
    if (values.length < 2) return [];
    const maximum = Math.max(1, ...values.map((p) => p.value));
    return values.map((p, index) => ({
      ...p,
      x: (index / (values.length - 1)) * 300,
      y: 50 - (p.value / maximum) * 44,
    }));
  }, [values]);

  if (points.length < 2) {
    return <div className="h-14" />;
  }

  const line = points.map((p) => `${p.x},${p.y}`).join(' ');
  const area = `M 0 54 L ${points.map((p) => `${p.x} ${p.y}`).join(' L ')} L 300 54 Z`;
  const activePoint = activeIndex == null ? undefined : points[activeIndex];

  return (
    <div
      dir="ltr"
      className="text-status-info relative mt-3 h-14 w-full outline-hidden"
      role="img"
      tabIndex={0}
      aria-label={label}
      onFocus={() => setActiveIndex(points.length - 1)}
      onBlur={() => setActiveIndex(undefined)}
      onMouseLeave={() => setActiveIndex(undefined)}
      onMouseMove={(e) => {
        const bounds = e.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width));
        setActiveIndex(Math.round(ratio * (points.length - 1)));
      }}
    >
      <svg className="h-full w-full overflow-visible" viewBox="0 0 300 54" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <pattern id={patternId} width="6" height="6" patternUnits="userSpaceOnUse">
            <path d="M-1 1 L1 -1 M0 6 L6 0 M5 7 L7 5" stroke="currentColor" strokeWidth="0.8" opacity="0.22" />
          </pattern>
        </defs>
        <path d={area} fill={`url(#${patternId})`} />
        <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      {activePoint && (
        <>
          <span
            className="bg-border-medium pointer-events-none absolute top-0 h-full w-px"
            style={{ left: `${(activePoint.x / 300) * 100}%` }}
          />
          <span
            className="bg-status-info ring-surface-primary pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2"
            style={{
              left: `${(activePoint.x / 300) * 100}%`,
              top: `${(activePoint.y / 54) * 100}%`,
            }}
          />
          <span
            className="border-border-light bg-surface-primary text-text-primary pointer-events-none absolute bottom-full z-20 mb-2 -translate-x-1/2 rounded-lg border px-2.5 py-1 text-xs whitespace-nowrap shadow-lg"
            style={{ left: `${Math.max(16, Math.min(84, (activePoint.x / 300) * 100))}%` }}
          >
            {activePoint.date} · <strong className="tabular-nums">{formatVal(activePoint.value)}</strong>
          </span>
        </>
      )}
    </div>
  );
}

function InteractiveTrendChart({ daily, metric }: { daily: DailyPoint[]; metric: ChartMetric }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const patternId = useId().replace(/:/g, '');

  const series = useMemo(() => {
    return daily.map((d) => {
      if (metric === 'revenue') {
        return { date: d.date, primary: d.revenueCny, secondary: 0 };
      }
      if (metric === 'users') {
        return { date: d.date, primary: d.newUsers, secondary: 0 };
      }
      return { date: d.date, primary: d.chatSpent, secondary: d.imageSpent };
    });
  }, [daily, metric]);

  const maxVal = useMemo(() => {
    const peak = Math.max(1, ...series.map((s) => s.primary + s.secondary));
    return peak;
  }, [series]);

  if (!series.length) {
    return <EmptyState icon={Activity} title="暂无趋势数据" />;
  }

  const width = 640;
  const height = 210;
  const padL = 44;
  const padR = 12;
  const padT = 14;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const slotW = plotW / series.length;
  const barW = Math.max(6, Math.min(26, slotW * 0.52));

  const fmtTick = (v: number) => {
    if (metric === 'revenue') return `¥${v >= 1000 ? fmtCompact(v) : Math.round(v)}`;
    return fmtCompact(Math.round(v));
  };

  const hovered = hoverIdx != null ? series[hoverIdx] : null;
  const labelEvery = series.length > 14 ? Math.ceil(series.length / 7) : series.length > 7 ? 2 : 1;

  return (
    <div
      className="relative w-full select-none"
      onMouseLeave={() => setHoverIdx(null)}
    >
      <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full overflow-visible">
        <defs>
          <pattern id={patternId} width="6" height="6" patternUnits="userSpaceOnUse">
            <path d="M-1 1 L1 -1 M0 6 L6 0 M5 7 L7 5" stroke="currentColor" strokeWidth="0.8" opacity="0.2" />
          </pattern>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((r) => {
          const y = padT + plotH - r * plotH;
          return (
            <g key={r}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                stroke="currentColor"
                className="text-border-light"
                strokeDasharray={r === 0 ? undefined : '3 3'}
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                fill="currentColor"
                className="text-text-muted text-[10px] tabular-nums"
              >
                {fmtTick(maxVal * r)}
              </text>
            </g>
          );
        })}

        {series.map((s, idx) => {
          const total = s.primary + s.secondary;
          const totalH = total > 0 ? Math.max(3, (total / maxVal) * plotH) : 0;
          const primaryH = total > 0 ? (s.primary / total) * totalH : 0;
          const secondaryH = totalH - primaryH;
          const cx = padL + slotW * idx + slotW / 2;
          const bx = cx - barW / 2;
          const isHover = hoverIdx === idx;

          return (
            <g
              key={s.date}
              onMouseEnter={() => setHoverIdx(idx)}
              className="cursor-pointer"
            >
              <rect
                x={padL + slotW * idx}
                y={padT}
                width={slotW}
                height={plotH}
                fill={isHover ? 'currentColor' : 'transparent'}
                className={isHover ? 'text-surface-hover/50' : undefined}
              />
              {primaryH > 0 && (
                <rect
                  x={bx}
                  y={padT + plotH - primaryH - secondaryH}
                  width={barW}
                  height={primaryH}
                  rx={secondaryH > 0 ? 0 : 3}
                  fill="currentColor"
                  className={cn(
                    metric === 'revenue' ? 'text-status-success' : 'text-status-info',
                    isHover ? 'opacity-100' : 'opacity-85',
                  )}
                />
              )}
              {secondaryH > 0 && (
                <rect
                  x={bx}
                  y={padT + plotH - secondaryH}
                  width={barW}
                  height={secondaryH}
                  rx={3}
                  fill="currentColor"
                  className={cn('text-series-2', isHover ? 'opacity-100' : 'opacity-85')}
                />
              )}
              {idx % labelEvery === 0 && (
                <text
                  x={cx}
                  y={height - 6}
                  textAnchor="middle"
                  fill="currentColor"
                  className="text-text-secondary text-[10px] tabular-nums"
                >
                  {s.date}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hovered && hoverIdx != null && (
        <div
          className="border-border-light bg-surface-primary text-text-primary pointer-events-none absolute top-2 z-20 -translate-x-1/2 rounded-lg border px-3 py-2 text-xs shadow-lg"
          style={{
            left: `${Math.max(15, Math.min(85, ((padL + slotW * hoverIdx + slotW / 2) / width) * 100))}%`,
          }}
        >
          <div className="text-text-secondary mb-1 font-medium">{hovered.date}</div>
          {metric === 'spent' && (
            <div className="space-y-0.5 tabular-nums">
              <div className="flex items-center justify-between gap-4">
                <span className="text-text-secondary">对话消耗</span>
                <strong>{hovered.primary.toLocaleString()}</strong>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-text-secondary">生图消耗</span>
                <strong>{hovered.secondary.toLocaleString()}</strong>
              </div>
            </div>
          )}
          {metric === 'revenue' && (
            <div className="font-semibold tabular-nums">{fmtCurrency(hovered.primary)}</div>
          )}
          {metric === 'users' && (
            <div className="font-semibold tabular-nums">新增 {hovered.primary} 人</div>
          )}
        </div>
      )}
    </div>
  );
}

export function DashboardTab({ api, notify, onNavigateTab }: AdminTabProps) {
  const [days, setDays] = useState<RangeOption>(7);
  const [metric, setMetric] = useState<ChartMetric>('spent');
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api(`/billing/admin/dashboard?days=${days}`);
      setStats(data);
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setLoading(false);
    }
  }, [api, days, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const imgSuccessRate = useMemo(() => {
    if (!stats || !stats.totalImageTasks) return 100;
    return Math.round((stats.completedImageTasks / stats.totalImageTasks) * 100);
  }, [stats]);

  if (!stats && loading) {
    return (
      <Panel className="flex min-h-60 flex-col items-center justify-center gap-3">
        <Spinner className="size-7" />
        <span className="text-text-secondary text-sm">正在加载经营数据...</span>
      </Panel>
    );
  }

  if (!stats) {
    return (
      <Panel>
        <EmptyState
          icon={Activity}
          title="未能加载看板数据"
          action={
            <Button size="sm" variant="outline" onClick={load}>
              重新加载
            </Button>
          }
        />
      </Panel>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="经营驾驶舱"
        description="收入转化、活跃规模、模型消耗分布与上游通道健康度"
        actions={
          <>
            <div className="border-border-light bg-surface-secondary inline-flex rounded-lg border p-0.5">
              {([7, 14, 30] as RangeOption[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setDays(opt)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    days === opt
                      ? 'bg-surface-primary text-text-primary shadow-xs'
                      : 'text-text-secondary hover:text-text-primary',
                  )}
                >
                  近 {opt} 天
                </button>
              ))}
            </div>
            <Button size="sm" variant="outline" onClick={load} disabled={loading} className="gap-1.5 text-xs">
              <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
              刷新
            </Button>
          </>
        }
      />

      {/* 4 KPI Cards (InsightsView native aesthetics) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Panel>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-text-muted inline-flex items-center gap-1.5 text-sm font-normal">
              近 {days} 天营收
              <TooltipAnchor
                description={`累计总收入 ${fmtCurrency(stats.totalRevenueCny)}，付费客单均价 ARPU ${fmtCurrency(stats.arpu)}`}
                render={
                  <button type="button" aria-label="营收说明" className="text-text-muted hover:text-text-secondary">
                    <Info className="size-3.5" aria-hidden="true" />
                  </button>
                }
              />
            </h3>
            <StatusPill tone="success">今日 {fmtCurrency(stats.todayRevenueCny)}</StatusPill>
          </div>
          <div className="text-text-primary mt-3 text-3xl leading-none font-semibold tabular-nums">
            {fmtCurrency(stats.rangeRevenueCny)}
          </div>
          <div className="text-text-secondary mt-2 flex items-center justify-between text-xs tabular-nums">
            <span>累计 {fmtCurrency(stats.totalRevenueCny)}</span>
            <span>{stats.paidOrdersCount} 笔已支付</span>
          </div>
          <Sparkline
            values={stats.daily.map((d) => ({ date: d.date, value: d.revenueCny }))}
            label="每日营收趋势"
            formatVal={(v) => fmtCurrency(v)}
          />
        </Panel>

        <Panel>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-text-muted inline-flex items-center gap-1.5 text-sm font-normal">
              注册与活跃用户
              <TooltipAnchor
                description={`统计区间内有积分消耗的活跃用户 ${stats.activeUsersInRange} 人，全站累计付费转化率 ${stats.conversionRate}%`}
                render={
                  <button type="button" aria-label="用户指标说明" className="text-text-muted hover:text-text-secondary">
                    <Info className="size-3.5" aria-hidden="true" />
                  </button>
                }
              />
            </h3>
            <StatusPill tone="info">转化 {stats.conversionRate}%</StatusPill>
          </div>
          <div className="text-text-primary mt-3 text-3xl leading-none font-semibold tabular-nums">
            {stats.totalUsers.toLocaleString()}
          </div>
          <div className="text-text-secondary mt-2 flex items-center justify-between text-xs tabular-nums">
            <span>近 {days} 天新增 +{stats.newUsersInRange}</span>
            <span>活跃 {stats.activeUsersInRange} 人</span>
          </div>
          <Sparkline
            values={stats.daily.map((d) => ({ date: d.date, value: d.newUsers }))}
            label="每日新增用户趋势"
            formatVal={(v) => `${v} 人`}
          />
        </Panel>

        <Panel>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-text-muted inline-flex items-center gap-1.5 text-sm font-normal">
              区间积分消耗
              <TooltipAnchor
                description="包含全站对话 Token 计费及 AI 生图净消耗积分"
                render={
                  <button type="button" aria-label="积分消耗说明" className="text-text-muted hover:text-text-secondary">
                    <Info className="size-3.5" aria-hidden="true" />
                  </button>
                }
              />
            </h3>
            <StatusPill tone="neutral">今日 {fmtCompact(stats.todaySpent)}</StatusPill>
          </div>
          <div className="text-text-primary mt-3 text-3xl leading-none font-semibold tabular-nums">
            {fmtCompact(stats.rangeSpent)}
          </div>
          <div className="text-text-secondary mt-2 flex items-center justify-between text-xs tabular-nums">
            <span>精确 {stats.rangeSpent.toLocaleString()} 积分</span>
            <span>ARPU {fmtCurrency(stats.arpu)}</span>
          </div>
          <Sparkline
            values={stats.daily.map((d) => ({ date: d.date, value: d.chatSpent + d.imageSpent }))}
            label="每日积分消耗趋势"
            formatVal={(v) => `${v.toLocaleString()} 积分`}
          />
        </Panel>

        <Panel>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-text-muted text-sm font-normal">通道与任务健康</h3>
            <StatusPill tone={stats.channelSummary.unhealthy > 0 ? 'warning' : 'success'} dot>
              {stats.channelSummary.unhealthy > 0
                ? `${stats.channelSummary.unhealthy} 节点异常`
                : '节点正常'}
            </StatusPill>
          </div>
          <div className="text-text-primary mt-3 text-3xl leading-none font-semibold tabular-nums">
            {stats.channelSummary.enabled}
            <span className="text-text-secondary text-base font-normal"> / {stats.channelSummary.total} 渠道</span>
          </div>
          <div className="text-text-secondary mt-2 flex items-center justify-between text-xs tabular-nums">
            <span>生图成功率 {imgSuccessRate}%</span>
            <span>待付订单 {stats.pendingOrdersCount} 笔</span>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 pt-2">
            <Button size="xs" variant="outline" onClick={() => onNavigateTab?.('channels')}>
              渠道监控
              <ArrowUpRight className="size-3" />
            </Button>
            <Button size="xs" variant="outline" onClick={() => onNavigateTab?.('orders')}>
              订单对账
              <ArrowUpRight className="size-3" />
            </Button>
          </div>
        </Panel>
      </div>

      {/* Main Trend Chart */}
      <Panel>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-text-primary text-base font-semibold">每日经营趋势</h3>
            <p className="text-text-secondary text-xs">悬停柱状查看单日精准数值</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {metric === 'spent' && (
              <div className="text-text-secondary flex items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5">
                  <span className="bg-status-info size-2.5 rounded-xs" /> 对话
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="bg-series-2 size-2.5 rounded-xs" /> 生图
                </span>
              </div>
            )}
            <div className="border-border-light bg-surface-secondary inline-flex rounded-lg border p-0.5">
              {(
                [
                  ['spent', '积分消耗'],
                  ['revenue', '订单营收'],
                  ['users', '新增用户'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMetric(k)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    metric === k
                      ? 'bg-surface-primary text-text-primary shadow-xs'
                      : 'text-text-secondary hover:text-text-primary',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <InteractiveTrendChart daily={stats.daily} metric={metric} />
      </Panel>

      {/* Bottom 2-Column Insights */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel className="overflow-hidden">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-text-primary text-base font-semibold">近 {days} 天热门模型排行</h3>
            <Button size="xs" variant="ghost" onClick={() => onNavigateTab?.('logs')}>
              查看全站日志
              <ArrowUpRight className="size-3" />
            </Button>
          </div>
          {stats.topModels.length === 0 ? (
            <EmptyState icon={Activity} title="暂无模型消耗记录" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className={TABLE_HEAD_CLS}>
                  <tr>
                    <th className="px-2 py-2">模型</th>
                    <th className="px-2 py-2 text-end">请求次</th>
                    <th className="px-2 py-2 text-end">消耗积分</th>
                  </tr>
                </thead>
                <tbody className="divide-border-light divide-y">
                  {stats.topModels.map((m) => {
                    const maxSpent = Math.max(1, stats.topModels[0]?.spent || 1);
                    const pct = Math.round((m.spent / maxSpent) * 100);
                    return (
                      <tr key={m.model} className="hover:bg-surface-hover transition-colors">
                        <td className="px-2 py-2.5">
                          <div className="text-text-primary font-mono text-xs font-medium">{m.model}</div>
                          <div className="bg-surface-secondary mt-1 h-1 w-full max-w-[200px] overflow-hidden rounded-full">
                            <div className="bg-status-info h-full rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </td>
                        <td className="text-text-secondary px-2 py-2.5 text-end text-xs tabular-nums">
                          {m.calls.toLocaleString()}
                        </td>
                        <td className="text-text-primary px-2 py-2.5 text-end text-xs font-semibold tabular-nums">
                          {m.spent.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel className="overflow-hidden">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-text-primary text-base font-semibold">近 {days} 天高消耗用户 Top 6</h3>
            <Button size="xs" variant="ghost" onClick={() => onNavigateTab?.('users')}>
              管理用户
              <ArrowUpRight className="size-3" />
            </Button>
          </div>
          {stats.topUsers.length === 0 ? (
            <EmptyState icon={Activity} title="暂无用户消耗排行" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className={TABLE_HEAD_CLS}>
                  <tr>
                    <th className="px-2 py-2">用户</th>
                    <th className="px-2 py-2">分组</th>
                    <th className="px-2 py-2 text-end">消耗积分</th>
                  </tr>
                </thead>
                <tbody className="divide-border-light divide-y">
                  {stats.topUsers.map((u) => (
                    <tr key={u.userId} className="hover:bg-surface-hover transition-colors">
                      <td className="px-2 py-2.5">
                        <div className="text-text-primary max-w-[180px] truncate text-xs font-medium">
                          {u.name || u.email || u.userId}
                        </div>
                        {u.email && (
                          <div className="text-text-secondary max-w-[180px] truncate text-[11px]">{u.email}</div>
                        )}
                      </td>
                      <td className="px-2 py-2.5">
                        <StatusPill tone={u.group === 'default' ? 'neutral' : 'info'}>{u.group}</StatusPill>
                      </td>
                      <td className="text-text-primary px-2 py-2.5 text-end text-xs font-semibold tabular-nums">
                        {u.spent.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
