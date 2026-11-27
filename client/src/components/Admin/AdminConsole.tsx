import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input } from '@librechat/client';
import {
  Activity,
  ArrowLeft,
  Image as ImageIcon,
  LayoutDashboard,
  Network,
  Package,
  Receipt,
  RefreshCw,
  Settings,
  ShieldAlert,
  Ticket,
  Users,
} from 'lucide-react';
import { useAuthContext } from '~/hooks/AuthContext';
import { ChannelsTab } from './ChannelsTab';
import { UsersTab } from './UsersTab';
import { CodesTab, ImageModelsTab, OrdersTab, PlansTab } from './CommerceTab';
import { LogsTab, SettingsTab } from './LogsAndSettingsTab';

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

const TABS: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'dashboard', label: '数据看板', icon: LayoutDashboard },
  { key: 'channels', label: '渠道与倍率', icon: Network },
  { key: 'users', label: '用户与分组', icon: Users },
  { key: 'models', label: '生图模型', icon: ImageIcon },
  { key: 'plans', label: '充值套餐', icon: Package },
  { key: 'codes', label: '兑换码', icon: Ticket },
  { key: 'orders', label: '订单管理', icon: Receipt },
  { key: 'logs', label: '流水与监控', icon: Activity },
  { key: 'settings', label: '系统设置', icon: Settings },
];

export default function AdminConsole() {
  const navigate = useNavigate();
  const { token, user } = useAuthContext();
  const [tab, setTab] = useState<TabKey>('dashboard');
  const [adminKey, setAdminKey] = useState(() => sessionStorage.getItem('banchat_admin_key') || '');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const [stats, setStats] = useState<DashboardStats | null>(null);

  const notify = useCallback((msg: string, err = false) => {
    setToast({ msg, err });
    setTimeout(() => setToast(null), 3000);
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
      if (!res.ok) throw new Error(data.message || '请求失败');
      return data;
    },
    [token, adminKey],
  );

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      setStats(await api('/billing/admin/dashboard'));
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setLoading(false);
    }
  }, [api, notify]);

  useEffect(() => {
    if (tab === 'dashboard') {
      loadDashboard();
    }
  }, [tab, loadDashboard]);

  if (user && user.role !== 'ADMIN' && !adminKey) {
    return (
      <div className="bg-surface-primary text-text-primary flex h-full flex-col items-center justify-center gap-4 p-6">
        <ShieldAlert className="h-10 w-10 text-amber-500" />
        <h2 className="text-lg font-semibold">需要管理员权限</h2>
        <p className="text-text-secondary text-sm">当前账号不是管理员，可输入 BILLING_ADMIN_KEY 临时验证</p>
        <div className="flex gap-2">
          <Input type="password" placeholder="输入 BILLING_ADMIN_KEY" value={adminKey} onChange={(e) => setAdminKey(e.target.value)} className="w-64" />
          <Button onClick={() => { sessionStorage.setItem('banchat_admin_key', adminKey); loadDashboard(); }}>验证</Button>
          <Button variant="outline" onClick={() => navigate('/c/new')}>返回对话</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-surface-primary text-text-primary flex h-full flex-col overflow-hidden">
      <header className="border-border-light bg-surface-primary flex shrink-0 items-center justify-between border-b px-6 py-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('/c/new')} className="gap-1.5">
            <ArrowLeft className="h-4 w-4" />
            返回对话
          </Button>
          <div className="bg-border-light h-4 w-px" />
          <h1 className="text-base font-semibold">Banchat 管理控制台</h1>
        </div>
        <div className="flex items-center gap-2">
          {toast && (
            <span className={`rounded-lg px-3 py-1 text-xs font-medium ${toast.err ? 'bg-red-500/15 text-red-500' : 'bg-emerald-500/15 text-emerald-500'}`}>
              {toast.msg}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={loadDashboard} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        </div>
      </header>

      <nav className="border-border-light bg-surface-secondary/40 flex shrink-0 gap-1.5 overflow-x-auto border-b px-6 py-2.5">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                active ? 'bg-surface-active text-text-primary shadow-sm' : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </nav>

      <main className="min-h-0 flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-6xl space-y-6">
          {tab === 'dashboard' && stats && (
            <>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="border-border-light bg-surface-secondary rounded-xl border p-4">
                  <div className="text-text-secondary text-xs">总注册用户</div>
                  <div className="mt-1 text-2xl font-bold">{stats.totalUsers.toLocaleString()}</div>
                </div>
                <div className="border-border-light bg-surface-secondary rounded-xl border p-4">
                  <div className="text-text-secondary text-xs">今日消耗积分</div>
                  <div className="mt-1 text-2xl font-bold">{stats.todaySpent.toLocaleString()}</div>
                </div>
                <div className="border-border-light bg-surface-secondary rounded-xl border p-4">
                  <div className="text-text-secondary text-xs">累计订单收入</div>
                  <div className="mt-1 text-2xl font-bold">¥{stats.totalRevenueCny.toFixed(2)}</div>
                  <div className="text-text-secondary mt-0.5 text-[11px]">{stats.paidOrdersCount} 笔已支付</div>
                </div>
                <div className="border-border-light bg-surface-secondary rounded-xl border p-4">
                  <div className="text-text-secondary text-xs">生图任务 / 成功率</div>
                  <div className="mt-1 text-2xl font-bold">{stats.totalImageTasks}</div>
                  <div className="text-text-secondary mt-0.5 text-[11px]">
                    成功率 {stats.totalImageTasks ? Math.round((stats.completedImageTasks / stats.totalImageTasks) * 100) : 100}%
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="border-border-light bg-surface-secondary rounded-xl border p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm font-semibold">近 7 天积分消耗趋势</span>
                    <span className="text-text-secondary text-xs">蓝: 对话 · 紫: 生图</span>
                  </div>
                  <svg viewBox="0 0 500 155" className="h-44 w-full">
                    {(() => {
                      const maxDay = Math.max(1, ...stats.daily.map((x) => Math.max(x.chatSpent, x.imageSpent)));
                      return stats.daily.map((x, i) => {
                        const h1 = Math.round((x.chatSpent / maxDay) * 110);
                        const h2 = Math.round((x.imageSpent / maxDay) * 110);
                        const gx = 20 + i * 68;
                        return (
                          <g key={x.date}>
                            <rect x={gx} y={125 - h1} width="18" height={h1} rx="3" fill="#3b82f6"><title>{`对话 ${x.chatSpent}`}</title></rect>
                            <rect x={gx + 22} y={125 - h2} width="18" height={h2} rx="3" fill="#8b5cf6"><title>{`生图 ${x.imageSpent}`}</title></rect>
                            <text x={gx + 20} y="144" textAnchor="middle" fill="currentColor" className="text-text-secondary text-[11px]">{x.date}</text>
                          </g>
                        );
                      });
                    })()}
                  </svg>
                </div>

                <div className="border-border-light bg-surface-secondary rounded-xl border p-4">
                  <div className="mb-3 text-sm font-semibold">近 7 天对话模型消耗排行</div>
                  {stats.topModels.length === 0 ? (
                    <div className="text-text-secondary py-12 text-center text-xs">暂无近 7 天模型消耗数据</div>
                  ) : (
                    <div className="space-y-3">
                      {stats.topModels.map((m) => {
                        const maxM = Math.max(1, stats.topModels[0]?.spent || 1);
                        return (
                          <div key={m.model} className="flex items-center gap-3 text-xs">
                            <span className="w-36 truncate">{m.model}</span>
                            <div className="bg-surface-primary h-2 flex-1 overflow-hidden rounded-full">
                              <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.round((m.spent / maxM) * 100)}%` }} />
                            </div>
                            <span className="w-16 text-right tabular-nums">{m.spent.toLocaleString()}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {tab === 'channels' && <ChannelsTab api={api} notify={notify} />}
          {tab === 'users' && <UsersTab api={api} notify={notify} />}
          {tab === 'models' && <ImageModelsTab api={api} notify={notify} />}
          {tab === 'plans' && <PlansTab api={api} notify={notify} />}
          {tab === 'codes' && <CodesTab api={api} notify={notify} />}
          {tab === 'orders' && <OrdersTab api={api} notify={notify} />}
          {tab === 'logs' && <LogsTab api={api} notify={notify} />}
          {tab === 'settings' && <SettingsTab api={api} notify={notify} />}
        </div>
      </main>
    </div>
  );
}
