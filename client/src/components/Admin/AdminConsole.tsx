import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input } from '@librechat/client';
import {
  Activity,
  ArrowLeft,
  Coins,
  Image as ImageIcon,
  LayoutDashboard,
  Network,
  Package,
  Receipt,
  RefreshCw,
  Settings,
  ShieldAlert,
  Sparkles,
  Ticket,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuthContext } from '~/hooks/AuthContext';
import { ChannelsTab } from './ChannelsTab';
import { UsersTab } from './UsersTab';
import { CodesTab, ImageModelsTab, OrdersTab, PlansTab } from './CommerceTab';
import { LogsTab, SettingsTab } from './LogsAndSettingsTab';
import { BTN_PRIMARY_CLS, CARD_CLS } from './types';

type TabKey = 'dashboard' | 'channels' | 'users' | 'models' | 'plans' | 'codes' | 'orders' | 'logs' | 'settings';

type DashboardStats = {
  totalUsers: number;
  totalImageTasks: number;
  completedImageTasks: number;
  paidOrdersCount: number;
  totalRevenueCny: number;
  todaySpent: number;
  daily: { date: string; chatSpent: number; imageSpent: number; credited: number }[];
  topModels: { model: string; spent: number }[];
};

const NAV_GROUPS: {
  title: string;
  items: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    title: '概览',
    items: [{ key: 'dashboard', label: '数据看板', icon: LayoutDashboard }],
  },
  {
    title: '模型与路由',
    items: [
      { key: 'channels', label: '渠道管理', icon: Network },
      { key: 'models', label: '生图模型', icon: ImageIcon },
    ],
  },
  {
    title: '商业与财务',
    items: [
      { key: 'users', label: '用户与分组', icon: Users },
      { key: 'plans', label: '充值套餐', icon: Package },
      { key: 'codes', label: '兑换码', icon: Ticket },
      { key: 'orders', label: '订单管理', icon: Receipt },
    ],
  },
  {
    title: '日志与系统',
    items: [
      { key: 'logs', label: '使用日志', icon: Activity },
      { key: 'settings', label: '系统设置', icon: Settings },
    ],
  },
];

export default function AdminConsole() {
  const navigate = useNavigate();
  const { token, user } = useAuthContext();
  const [tab, setTab] = useState<TabKey>('dashboard');
  const [adminKey, setAdminKey] = useState(() => sessionStorage.getItem('banchat_admin_key') || '');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const [stats, setStats] = useState<DashboardStats | null>(null);

  const authReady = Boolean(token || adminKey);

  const notify = useCallback((msg: string, err = false) => {
    setToast({ msg, err });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const api = useCallback(
    async (path: string, opts: RequestInit = {}) => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(opts.headers as Record<string, string>),
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      if (adminKey) headers['x-admin-key'] = adminKey;
      const res = await fetch(path, { ...opts, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || `请求失败 (${res.status})`);
      return data;
    },
    [token, adminKey],
  );

  const loadDashboard = useCallback(async () => {
    if (!authReady) return;
    setLoading(true);
    try {
      setStats(await api('/billing/admin/dashboard'));
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setLoading(false);
    }
  }, [api, authReady, notify]);

  useEffect(() => {
    if (tab === 'dashboard' && authReady) {
      loadDashboard();
    }
  }, [tab, authReady, loadDashboard]);

  if (user && user.role !== 'ADMIN' && !adminKey) {
    return (
      <div className="bg-surface-secondary/30 text-text-primary flex h-full w-full flex-col items-center justify-center gap-4 p-6">
        <div className={`${CARD_CLS} flex max-w-md flex-col items-center gap-4 p-8 text-center`}>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-500">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base font-semibold">需要管理员权限</h2>
            <p className="text-text-secondary mt-1 text-xs">当前账号不是管理员，可输入 BILLING_ADMIN_KEY 验证进入</p>
          </div>
          <div className="flex w-full gap-2">
            <Input
              type="password"
              autoComplete="new-password"
              placeholder="输入 BILLING_ADMIN_KEY"
              value={adminKey}
              onChange={(e) => setAdminKey(e.target.value)}
              className="flex-1"
            />
            <Button
              className={BTN_PRIMARY_CLS}
              onClick={() => {
                sessionStorage.setItem('banchat_admin_key', adminKey);
                loadDashboard();
              }}
            >
              验证
            </Button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => navigate('/c/new')}>返回对话</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-surface-secondary/20 dark:bg-surface-primary text-text-primary flex h-full w-full min-w-0 flex-col overflow-hidden">
      {/* Top Bar */}
      <header className="border-border-light bg-surface-primary flex h-13 shrink-0 items-center justify-between border-b px-4 md:px-6">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-xs font-bold text-white shadow-xs">
              B
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight">Banchat 控制台</span>
              <span className="hidden rounded-full bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium text-blue-600 sm:inline-block dark:text-blue-400">
                Admin Pro
              </span>
            </div>
          </div>
          <span className="text-border-medium hidden sm:inline">|</span>
          <nav className="hidden items-center gap-1 sm:flex">
            <button
              type="button"
              onClick={() => navigate('/c/new')}
              className="text-text-secondary hover:bg-surface-hover hover:text-text-primary flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              对话工作台
            </button>
            <button
              type="button"
              onClick={() => navigate('/wallet')}
              className="text-text-secondary hover:bg-surface-hover hover:text-text-primary flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors"
            >
              <Wallet className="h-3.5 w-3.5" />
              个人钱包
            </button>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {toast && (
            <span
              className={`rounded-lg border px-3 py-1 text-xs font-medium ${
                toast.err
                  ? 'border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-400'
                  : 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {toast.msg}
            </span>
          )}
          {user?.email && (
            <span className="border-border-light bg-surface-secondary/50 text-text-secondary hidden rounded-full border px-2.5 py-1 text-[11px] md:inline-block">
              {user.email}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={loadDashboard} disabled={loading} className="h-8 gap-1.5 rounded-lg text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        </div>
      </header>

      {/* Body: Left Rail + Full-Width Content Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="border-border-light bg-surface-primary hidden w-52 shrink-0 flex-col gap-4 overflow-y-auto border-r px-3 py-4 md:flex">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-0.5">
              <div className="text-text-secondary px-2.5 pb-1 text-[11px] font-medium">
                {group.title}
              </div>
              {group.items.map((item) => {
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
            </div>
          ))}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Mobile Nav Bar */}
          <div className="border-border-light bg-surface-primary flex shrink-0 gap-1 overflow-x-auto border-b px-4 py-2 md:hidden">
            {NAV_GROUPS.flatMap((g) => g.items).map((item) => (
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
            <div className="w-full max-w-[1600px] min-w-0 space-y-5">
              {!authReady ? (
                <div className="text-text-secondary py-20 text-center text-sm">正在验证管理员登录状态...</div>
              ) : (
                <>
                  {tab === 'dashboard' && stats && (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="text-base font-semibold tracking-tight">数据看板</h2>
                          <p className="text-text-secondary text-xs">全站用户规模、实时积分消耗、收入与模型分布</p>
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" onClick={() => setTab('channels')} className="h-8 text-xs">
                            管理渠道池
                          </Button>
                          <Button size="sm" onClick={() => setTab('logs')} className={`h-8 text-xs ${BTN_PRIMARY_CLS}`}>
                            查看使用日志
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <div className={`${CARD_CLS} flex items-center justify-between p-4`}>
                          <div>
                            <div className="text-text-secondary text-xs">总注册用户</div>
                            <div className="mt-1 text-2xl font-bold tabular-nums">{stats.totalUsers.toLocaleString()}</div>
                            <div className="text-text-secondary mt-1 text-[11px]">全站累计账户</div>
                          </div>
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
                            <Users className="h-5 w-5" />
                          </div>
                        </div>

                        <div className={`${CARD_CLS} flex items-center justify-between p-4`}>
                          <div>
                            <div className="text-text-secondary text-xs">今日消耗积分</div>
                            <div className="mt-1 text-2xl font-bold tabular-nums">{stats.todaySpent.toLocaleString()}</div>
                            <div className="text-text-secondary mt-1 text-[11px]">对话 + 生图实时扣费</div>
                          </div>
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                            <Coins className="h-5 w-5" />
                          </div>
                        </div>

                        <div className={`${CARD_CLS} flex items-center justify-between p-4`}>
                          <div>
                            <div className="text-text-secondary text-xs">累计订单收入</div>
                            <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                              ¥{stats.totalRevenueCny.toFixed(2)}
                            </div>
                            <div className="text-text-secondary mt-1 text-[11px]">{stats.paidOrdersCount} 笔已支付</div>
                          </div>
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                            <Receipt className="h-5 w-5" />
                          </div>
                        </div>

                        <div className={`${CARD_CLS} flex items-center justify-between p-4`}>
                          <div>
                            <div className="text-text-secondary text-xs">AI 生图任务</div>
                            <div className="mt-1 text-2xl font-bold tabular-nums">{stats.totalImageTasks}</div>
                            <div className="text-text-secondary mt-1 text-[11px]">
                              成功率 {stats.totalImageTasks ? Math.round((stats.completedImageTasks / stats.totalImageTasks) * 100) : 100}%
                            </div>
                          </div>
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
                            <Sparkles className="h-5 w-5" />
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                        <div className={`${CARD_CLS} p-5 lg:col-span-7`}>
                          <div className="mb-4 flex items-center justify-between">
                            <div>
                              <span className="text-sm font-semibold">近 7 天消耗趋势</span>
                              <p className="text-text-secondary text-[11px]">按日统计对话与生图积分开销</p>
                            </div>
                            <div className="flex items-center gap-3 text-[11px]">
                              <span className="flex items-center gap-1.5">
                                <span className="h-2.5 w-2.5 rounded-xs bg-blue-500" /> 对话
                              </span>
                              <span className="flex items-center gap-1.5">
                                <span className="h-2.5 w-2.5 rounded-xs bg-violet-500" /> 生图
                              </span>
                            </div>
                          </div>
                          <svg viewBox="0 0 560 170" className="h-48 w-full">
                            {[0.25, 0.5, 0.75, 1].map((r) => (
                              <line
                                key={r}
                                x1="16"
                                x2="544"
                                y1={135 - Math.round(r * 112)}
                                y2={135 - Math.round(r * 112)}
                                stroke="currentColor"
                                className="text-border-light"
                                strokeDasharray="3 3"
                              />
                            ))}
                            {(() => {
                              const maxDay = Math.max(1, ...stats.daily.map((x) => Math.max(x.chatSpent, x.imageSpent)));
                              return stats.daily.map((x, i) => {
                                const h1 = Math.max(x.chatSpent > 0 ? 4 : 0, Math.round((x.chatSpent / maxDay) * 112));
                                const h2 = Math.max(x.imageSpent > 0 ? 4 : 0, Math.round((x.imageSpent / maxDay) * 112));
                                const gx = 28 + i * 76;
                                return (
                                  <g key={x.date}>
                                    <rect x={gx} y={135 - h1} width="18" height={h1} rx="4" fill="#2563eb"><title>{`对话 ${x.chatSpent}`}</title></rect>
                                    <rect x={gx + 22} y={135 - h2} width="18" height={h2} rx="4" fill="#7c3aed"><title>{`生图 ${x.imageSpent}`}</title></rect>
                                    <text x={gx + 20} y="156" textAnchor="middle" fill="currentColor" className="text-text-secondary text-[11px]">{x.date}</text>
                                  </g>
                                );
                              });
                            })()}
                          </svg>
                        </div>

                        <div className={`${CARD_CLS} p-5 lg:col-span-5`}>
                          <div className="mb-4">
                            <div className="text-sm font-semibold">近 7 天模型消耗排行</div>
                            <div className="text-text-secondary text-[11px]">按对话模型累计积分降序排列</div>
                          </div>
                          {stats.topModels.length === 0 ? (
                            <div className="text-text-secondary py-14 text-center text-xs">暂无近 7 天模型消耗数据</div>
                          ) : (
                            <div className="space-y-3.5">
                              {stats.topModels.map((m, idx) => {
                                const maxM = Math.max(1, stats.topModels[0]?.spent || 1);
                                return (
                                  <div key={m.model} className="space-y-1 text-xs">
                                    <div className="flex items-center justify-between">
                                      <span className="flex items-center gap-2 font-medium">
                                        <span className="bg-surface-secondary text-text-secondary inline-flex h-4 w-4 items-center justify-center rounded text-[10px] font-semibold">
                                          {idx + 1}
                                        </span>
                                        <span className="max-w-[200px] truncate font-mono">{m.model}</span>
                                      </span>
                                      <span className="font-semibold tabular-nums">{m.spent.toLocaleString()} 积分</span>
                                    </div>
                                    <div className="bg-surface-secondary h-1.5 w-full overflow-hidden rounded-full">
                                      <div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.round((m.spent / maxM) * 100)}%` }} />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {tab === 'channels' && <ChannelsTab api={api} notify={notify} />}
                  {tab === 'users' && <UsersTab api={api} notify={notify} />}
                  {tab === 'models' && <ImageModelsTab api={api} notify={notify} />}
                  {tab === 'plans' && <PlansTab api={api} notify={notify} />}
                  {tab === 'codes' && <CodesTab api={api} notify={notify} />}
                  {tab === 'orders' && <OrdersTab api={api} notify={notify} />}
                  {tab === 'logs' && <LogsTab api={api} notify={notify} />}
                  {tab === 'settings' && <SettingsTab api={api} notify={notify} />}
                </>
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
