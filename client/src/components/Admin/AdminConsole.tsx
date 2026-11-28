import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input, useToastContext } from '@librechat/client';
import {
  Activity,
  ArrowLeft,
  Image as ImageIcon,
  LayoutDashboard,
  MessageSquare,
  Network,
  Package,
  Receipt,
  Settings,
  ShieldAlert,
  Tag,
  Ticket,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuthContext } from '~/hooks/AuthContext';
import { cn } from '~/utils';
import { DashboardTab } from './DashboardTab';
import { ChannelsTab } from './ChannelsTab';
import { UsersTab } from './UsersTab';
import { CodesTab, CouponsTab, ImageModelsTab, OrdersTab, PlansTab } from './CommerceTab';
import { LogsTab, SettingsTab } from './LogsAndSettingsTab';
import { ConversationsAuditTab } from './ConversationsAuditTab';
import { Panel } from './types';

type TabKey =
  | 'dashboard'
  | 'channels'
  | 'models'
  | 'plans'
  | 'coupons'
  | 'codes'
  | 'users'
  | 'orders'
  | 'logs'
  | 'conversations'
  | 'settings';

const NAV_GROUPS: {
  title: string;
  items: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    title: '概览',
    items: [{ key: 'dashboard', label: '经营驾驶舱', icon: LayoutDashboard }],
  },
  {
    title: '模型与路由',
    items: [
      { key: 'channels', label: '渠道与倍率', icon: Network },
      { key: 'models', label: '生图模型', icon: ImageIcon },
    ],
  },
  {
    title: '商业化运营',
    items: [
      { key: 'plans', label: '套餐与订阅', icon: Package },
      { key: 'coupons', label: '优惠券', icon: Tag },
      { key: 'codes', label: '兑换码', icon: Ticket },
      { key: 'users', label: '用户与分组', icon: Users },
    ],
  },
  {
    title: '财务与审计',
    items: [
      { key: 'orders', label: '订单管理', icon: Receipt },
      { key: 'logs', label: '全站日志', icon: Activity },
      { key: 'conversations', label: '对话审计', icon: MessageSquare },
    ],
  },
  {
    title: '系统',
    items: [{ key: 'settings', label: '系统设置', icon: Settings }],
  },
];

export default function AdminConsole() {
  const navigate = useNavigate();
  const { token, user } = useAuthContext();
  const { showToast } = useToastContext();
  const [tab, setTab] = useState<TabKey>('dashboard');
  const [auditUserId, setAuditUserId] = useState('');
  const [adminKey, setAdminKey] = useState(() => sessionStorage.getItem('banchat_admin_key') || '');

  const authReady = Boolean(token || adminKey);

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

  if (user && user.role !== 'ADMIN' && !adminKey) {
    return (
      <div className="bg-surface-primary text-text-primary flex h-full w-full flex-col items-center justify-center p-6">
        <Panel className="flex max-w-md flex-col items-center gap-4 p-8 text-center">
          <div className="border-status-warning-border bg-status-warning-subtle text-status-warning flex size-12 items-center justify-center rounded-2xl border">
            <ShieldAlert className="size-6" />
          </div>
          <div>
            <h2 className="text-base font-semibold">需要管理员权限</h2>
            <p className="text-text-secondary mt-1 text-xs">
              当前账号不是管理员，可输入 BILLING_ADMIN_KEY 验证进入
            </p>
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
              size="sm"
              onClick={() => {
                sessionStorage.setItem('banchat_admin_key', adminKey);
                setTab('dashboard');
              }}
            >
              验证
            </Button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => navigate('/c/new')}>
            返回对话
          </Button>
        </Panel>
      </div>
    );
  }

  return (
    <div className="bg-surface-primary text-text-primary flex h-full w-full min-w-0 flex-col overflow-hidden">
      {/* Native Top Header */}
      <header className="border-border-light bg-surface-primary flex h-13 shrink-0 items-center justify-between border-b px-4 md:px-6">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="bg-surface-inverted text-text-inverted flex size-7 items-center justify-center rounded-lg text-xs font-bold">
              B
            </div>
            <span className="text-sm font-semibold tracking-tight">Banchat 运营控制台</span>
          </div>
          <span className="text-border-medium hidden sm:inline">|</span>
          <nav className="hidden items-center gap-1 sm:flex">
            <Button variant="ghost" size="xs" onClick={() => navigate('/c/new')} className="text-text-secondary gap-1.5">
              <ArrowLeft className="size-3.5" />
              对话工作台
            </Button>
            <Button variant="ghost" size="xs" onClick={() => navigate('/wallet')} className="text-text-secondary gap-1.5">
              <Wallet className="size-3.5" />
              个人钱包
            </Button>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {user?.email && (
            <span className="border-border-light bg-surface-secondary text-text-secondary hidden rounded-full border px-2.5 py-1 text-[11px] md:inline-block">
              {user.email}
            </span>
          )}
        </div>
      </header>

      {/* Body: Native Left Sidebar + Scrollable Content */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="border-border-light bg-surface-sidebar hidden w-56 shrink-0 flex-col gap-4 overflow-y-auto border-r px-3 py-4 md:flex">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-0.5">
              <div className="text-text-muted px-2.5 pb-1 text-[11px] font-medium">{group.title}</div>
              {group.items.map((item) => {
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
            </div>
          ))}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Mobile Nav Strip */}
          <div className="border-border-light bg-surface-primary flex shrink-0 gap-1 overflow-x-auto border-b px-4 py-2 md:hidden">
            {NAV_GROUPS.flatMap((g) => g.items).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={cn(
                  'shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors',
                  tab === item.key
                    ? 'bg-surface-nav-selected text-text-primary'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <main className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-8 md:py-6">
            <div className="mx-auto w-full max-w-[1600px] min-w-0">
              {!authReady ? (
                <div className="text-text-secondary py-20 text-center text-sm">正在验证管理员登录状态...</div>
              ) : (
                <>
                  {tab === 'dashboard' && (
                    <DashboardTab api={api} notify={notify} onNavigateTab={(next) => setTab(next as TabKey)} />
                  )}
                  {tab === 'channels' && <ChannelsTab api={api} notify={notify} />}
                  {tab === 'users' && (
                    <UsersTab
                      api={api}
                      notify={notify}
                      onInspectUserChats={(uid) => {
                        setAuditUserId(uid);
                        setTab('conversations');
                      }}
                    />
                  )}
                  {tab === 'models' && <ImageModelsTab api={api} notify={notify} />}
                  {tab === 'plans' && <PlansTab api={api} notify={notify} />}
                  {tab === 'coupons' && <CouponsTab api={api} notify={notify} />}
                  {tab === 'codes' && <CodesTab api={api} notify={notify} />}
                  {tab === 'orders' && <OrdersTab api={api} notify={notify} />}
                  {tab === 'logs' && <LogsTab api={api} notify={notify} />}
                  {tab === 'conversations' && (
                    <ConversationsAuditTab
                      api={api}
                      notify={notify}
                      initialUserId={auditUserId}
                      onClearUserFilter={() => setAuditUserId('')}
                    />
                  )}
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
