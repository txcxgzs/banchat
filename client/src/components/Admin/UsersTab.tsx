import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Dropdown,
  EmptyState,
  Input,
  OGDialog,
  OGDialogContent,
  OGDialogDescription,
  OGDialogFooter,
  OGDialogHeader,
  OGDialogTitle,
} from '@librechat/client';
import { Coins, FileText, MessageSquare, Pencil, Search, Shield, Users as UsersIcon } from 'lucide-react';
import {
  avatarTone,
  ConfirmDialog,
  fmtDate,
  fmtShortDate,
  PageHeader,
  PaginationBar,
  Panel,
  StatusPill,
  TABLE_HEAD_CLS,
} from './types';
import type { AdminTabProps } from './types';

export function UsersTab({
  api,
  notify,
  onInspectUserChats,
}: AdminTabProps & { onInspectUserChats?: (userId: string) => void }) {
  const [users, setUsers] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('createdAt');
  const [groups, setGroups] = useState<any[]>([]);

  const [inspectUser, setInspectUser] = useState<{ email: string; ledger: any[] } | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<{ id: string; email: string } | null>(null);
  const [adjustForm, setAdjustForm] = useState({ delta: '1000', note: '管理员手动调账' });
  const [editGroup, setEditGroup] = useState<any | null>(null);
  const [banTarget, setBanTarget] = useState<any | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        search,
        group: groupFilter === 'all' ? '' : groupFilter,
        status: statusFilter === 'all' ? '' : statusFilter,
        sort: sortBy,
        page: String(page),
        limit: '25',
      });
      const [u, g] = await Promise.all([api(`/billing/admin/users?${qs.toString()}`), api('/billing/admin/groups')]);
      setUsers(u.users || []);
      setTotal(u.total || 0);
      setTotalPages(u.totalPages || 1);
      setGroups(g.groups || []);
    } catch (e: any) {
      notify(e.message, true);
    }
  }, [api, notify, search, groupFilter, statusFilter, sortBy, page]);

  useEffect(() => {
    load();
  }, [load]);

  const submitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    try {
      await api(`/billing/admin/users/${adjustTarget.id}/credits`, {
        method: 'POST',
        body: JSON.stringify({ delta: Number(adjustForm.delta), note: adjustForm.note }),
      });
      notify('调账成功');
      setAdjustTarget(null);
      load();
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const groupOptions = (groups.length ? groups : [{ id: 'default', name: '普通用户' }]).map((g) => ({
    value: g.id,
    label: g.name,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        title="用户与会员分组"
        description="配置会员折扣、签到福利、并发上限，管理用户余额调账、封禁风控与个人流水"
        actions={
          <div className="border-border-light bg-surface-primary text-text-secondary flex items-center gap-3 rounded-lg border px-3 py-1.5 text-xs tabular-nums">
            <span>
              筛选用户 <strong className="text-text-primary font-semibold">{total}</strong>
            </span>
            <span className="text-border-medium">|</span>
            <span>
              会员分组 <strong className="text-text-primary font-semibold">{groups.length}</strong>
            </span>
          </div>
        }
      />

      {/* Membership Group Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() =>
              setEditGroup({
                id: g.id,
                name: g.name,
                discount: String(g.discount ?? 1),
                dailyFreeCredits: String(g.dailyFreeCredits ?? 0),
                maxConcurrency: String(g.maxConcurrency ?? 3),
                storageQuotaMb: String(g.storageQuotaMb ?? 50),
              })
            }
            className="border-chart-widget-stroke bg-chart-widget-surface hover:border-border-heavy group rounded-lg border p-4 text-start text-xs transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <span className="bg-surface-secondary text-text-primary flex size-6 items-center justify-center rounded-md">
                  <Shield className="size-3.5" />
                </span>
                <span className="text-text-primary text-sm">{g.name}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <StatusPill tone={g.discount < 1 ? 'info' : 'neutral'}>
                  {Math.round((g.discount || 1) * 100)}% 费率
                </StatusPill>
                <Pencil className="text-text-secondary size-3 opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
            </div>
            <div className="text-text-secondary mt-3 flex items-center justify-between text-[11px] tabular-nums">
              <span>签到 {Math.max(200, g.dailyFreeCredits || 0)} 积分</span>
              <span>并发 {g.maxConcurrency} · 云空间 {g.storageQuotaMb ?? 50}MB</span>
            </div>
          </button>
        ))}
      </div>

      {/* Filter & Table */}
      <Panel className="overflow-hidden p-0">
        <div className="border-border-light flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="搜索邮箱 / 用户名..."
                className="h-8 w-56 pl-8 text-xs"
              />
            </div>
            <Dropdown
              value={groupFilter}
              onChange={(val) => {
                setGroupFilter(val);
                setPage(1);
              }}
              variant="compact"
              ariaLabel="按分组筛选"
              options={[{ value: 'all', label: '全部分组' }, ...groupOptions]}
            />
            <Dropdown
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
              variant="compact"
              ariaLabel="按状态筛选"
              options={[
                { value: 'all', label: '全部状态' },
                { value: 'active', label: '正常' },
                { value: 'disabled', label: '已封禁' },
              ]}
            />
            <Dropdown
              value={sortBy}
              onChange={(val) => {
                setSortBy(val);
                setPage(1);
              }}
              variant="compact"
              ariaLabel="排序方式"
              options={[
                { value: 'createdAt', label: '按注册时间' },
                { value: 'credits', label: '按积分余额' },
              ]}
            />
          </div>
          <div className="text-text-secondary flex items-center gap-1.5 text-xs tabular-nums">
            <UsersIcon className="size-3.5" />
            <span>共 {total.toLocaleString()} 位用户</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className={TABLE_HEAD_CLS}>
              <tr>
                <th className="px-4 py-3">用户</th>
                <th className="px-4 py-3">会员分组 / 到期</th>
                <th className="px-4 py-3">角色</th>
                <th className="px-4 py-3">可用积分</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-4 py-3">注册时间</th>
                <th className="px-4 py-3 text-end">操作</th>
              </tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {users.map((u) => {
                const initial = (u.name || u.email || 'U').slice(0, 1).toUpperCase();
                return (
                  <tr key={u.id} className="hover:bg-surface-hover transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${avatarTone(u.email || u.id)}`}
                        >
                          {initial}
                        </span>
                        <div className="min-w-0">
                          <div className="text-text-primary truncate font-semibold">{u.name || '-'}</div>
                          <div className="text-text-secondary truncate text-[11px]">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <Dropdown
                          value={u.group || 'default'}
                          onChange={async (val) => {
                            try {
                              await api(`/billing/admin/users/${u.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ group: val }),
                              });
                              notify('分组已更新');
                              load();
                            } catch (e: any) {
                              notify(e.message, true);
                            }
                          }}
                          variant="compact"
                          ariaLabel={`修改 ${u.email} 分组`}
                          options={groupOptions}
                        />
                        {u.groupExpiresAt && (
                          <span className="text-text-muted text-[10px] tabular-nums">
                            到期 {fmtShortDate(u.groupExpiresAt)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Dropdown
                        value={u.role || 'USER'}
                        onChange={async (val) => {
                          try {
                            await api(`/billing/admin/users/${u.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ role: val }),
                            });
                            notify('角色已更新');
                            load();
                          } catch (e: any) {
                            notify(e.message, true);
                          }
                        }}
                        variant="compact"
                        ariaLabel={`修改 ${u.email} 角色`}
                        options={[
                          { value: 'USER', label: 'USER' },
                          { value: 'ADMIN', label: 'ADMIN' },
                        ]}
                      />
                    </td>
                    <td className="px-4 py-3 font-semibold tabular-nums">
                      <StatusPill tone="info">{u.tokenCredits.toLocaleString()}</StatusPill>
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone={u.disabled ? 'error' : 'success'} dot>
                        {u.disabled ? '已封禁' : '正常'}
                      </StatusPill>
                    </td>
                    <td className="text-text-secondary px-4 py-3 whitespace-nowrap tabular-nums">
                      {fmtDate(u.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="inline-flex gap-1">
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => {
                            setAdjustTarget({ id: u.id, email: u.email });
                            setAdjustForm({ delta: '1000', note: '管理员手动调账' });
                          }}
                        >
                          <Coins className="size-3" />
                          调账
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={async () => {
                            try {
                              const d = await api(`/billing/admin/users/${u.id}/ledger`);
                              setInspectUser({ email: u.email, ledger: d.ledger || [] });
                            } catch (e: any) {
                              notify(e.message, true);
                            }
                          }}
                        >
                          <FileText className="size-3" />
                          明细
                        </Button>
                        {onInspectUserChats && (
                          <Button size="xs" variant="ghost" onClick={() => onInspectUserChats(u.id)}>
                            <MessageSquare className="size-3" />
                            对话
                          </Button>
                        )}
                        <Button
                          size="xs"
                          variant={u.disabled ? 'outline' : 'destructive-soft'}
                          onClick={() => setBanTarget(u)}
                        >
                          {u.disabled ? '解封' : '封禁'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {users.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState icon={UsersIcon} title="暂无匹配用户" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
      </Panel>

      {/* Edit Group Modal */}
      <OGDialog open={Boolean(editGroup)} onOpenChange={(v) => !v && setEditGroup(null)}>
        <OGDialogContent className="w-11/12 max-w-sm p-5">
          <OGDialogHeader>
            <OGDialogTitle>编辑分组 · {editGroup?.id}</OGDialogTitle>
          </OGDialogHeader>
          {editGroup && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api('/billing/admin/groups', {
                    method: 'POST',
                    body: JSON.stringify({
                      id: editGroup.id,
                      name: editGroup.name,
                      discount: Number(editGroup.discount),
                      dailyFreeCredits: Number(editGroup.dailyFreeCredits),
                      maxConcurrency: Number(editGroup.maxConcurrency),
                      storageQuotaMb: Number(editGroup.storageQuotaMb ?? 50),
                    }),
                  });
                  notify('分组配置已保存');
                  setEditGroup(null);
                  load();
                } catch (err: any) {
                  notify(err.message, true);
                }
              }}
              className="mt-3 space-y-3 text-xs"
            >
              <div>
                <label className="text-text-secondary mb-1 block">分组名称</label>
                <Input value={editGroup.name} onChange={(e) => setEditGroup({ ...editGroup, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-text-secondary mb-1 block">折扣费率 (0.8 = 8折)</label>
                  <Input
                    type="number"
                    step="0.05"
                    min="0.1"
                    max="1"
                    value={editGroup.discount}
                    onChange={(e) => setEditGroup({ ...editGroup, discount: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-text-secondary mb-1 block">每日签到积分</label>
                  <Input
                    type="number"
                    value={editGroup.dailyFreeCredits}
                    onChange={(e) => setEditGroup({ ...editGroup, dailyFreeCredits: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-text-secondary mb-1 block">并发任务上限</label>
                  <Input
                    type="number"
                    min="1"
                    value={editGroup.maxConcurrency}
                    onChange={(e) => setEditGroup({ ...editGroup, maxConcurrency: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-text-secondary mb-1 block">云端临时空间 (MB)</label>
                  <Input
                    type="number"
                    min="0"
                    value={editGroup.storageQuotaMb}
                    onChange={(e) => setEditGroup({ ...editGroup, storageQuotaMb: e.target.value })}
                  />
                </div>
              </div>
              <OGDialogFooter className="pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditGroup(null)}>
                  取消
                </Button>
                <Button type="submit" size="sm">
                  保存
                </Button>
              </OGDialogFooter>
            </form>
          )}
        </OGDialogContent>
      </OGDialog>

      {/* Adjust Credits Modal */}
      <OGDialog open={Boolean(adjustTarget)} onOpenChange={(v) => !v && setAdjustTarget(null)}>
        <OGDialogContent className="w-11/12 max-w-sm p-5">
          <OGDialogHeader>
            <OGDialogTitle>积分调账</OGDialogTitle>
            <OGDialogDescription>{adjustTarget?.email}</OGDialogDescription>
          </OGDialogHeader>
          <form onSubmit={submitAdjust} className="mt-3 space-y-3 text-xs">
            <div>
              <label className="text-text-secondary mb-1 block">增减积分（正数充值，负数扣减）</label>
              <Input
                type="number"
                required
                value={adjustForm.delta}
                onChange={(e) => setAdjustForm({ ...adjustForm, delta: e.target.value })}
              />
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">调账备注</label>
              <Input value={adjustForm.note} onChange={(e) => setAdjustForm({ ...adjustForm, note: e.target.value })} />
            </div>
            <OGDialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAdjustTarget(null)}>
                取消
              </Button>
              <Button type="submit" size="sm">
                确认调账
              </Button>
            </OGDialogFooter>
          </form>
        </OGDialogContent>
      </OGDialog>

      {/* User Ledger Modal */}
      <OGDialog open={Boolean(inspectUser)} onOpenChange={(v) => !v && setInspectUser(null)}>
        <OGDialogContent className="w-11/12 max-w-2xl p-5">
          <OGDialogHeader>
            <OGDialogTitle>消费与充值明细</OGDialogTitle>
            <OGDialogDescription>{inspectUser?.email}</OGDialogDescription>
          </OGDialogHeader>
          <div className="mt-3 max-h-96 space-y-2 overflow-y-auto text-xs">
            {inspectUser?.ledger.length === 0 ? (
              <EmptyState icon={FileText} title="暂无流水记录" className="py-8" />
            ) : (
              inspectUser?.ledger.map((item, idx) => (
                <div key={idx} className="border-border-light flex items-center justify-between gap-3 border-b pb-2">
                  <span className="text-text-primary truncate">{item.note || item.type}</span>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="text-text-secondary tabular-nums">{fmtDate(item.createdAt)}</span>
                    <StatusPill tone={item.delta >= 0 ? 'success' : 'error'}>
                      {item.delta >= 0 ? `+${item.delta.toLocaleString()}` : item.delta.toLocaleString()}
                    </StatusPill>
                  </div>
                </div>
              ))
            )}
          </div>
        </OGDialogContent>
      </OGDialog>

      <ConfirmDialog
        open={Boolean(banTarget)}
        destructive={!banTarget?.disabled}
        title={banTarget?.disabled ? '解封用户账号' : '封禁用户账号'}
        description={
          banTarget?.disabled
            ? `确认恢复 ${banTarget?.email} 的使用权限？`
            : `确认封禁 ${banTarget?.email}？封禁后将立即拦截所有计费与生图请求。`
        }
        confirmLabel={banTarget?.disabled ? '确认解封' : '确认封禁'}
        onConfirm={async () => {
          if (!banTarget) return;
          try {
            await api(`/billing/admin/users/${banTarget.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ disabled: !banTarget.disabled }),
            });
            notify(banTarget.disabled ? '已解封' : '已封禁');
            setBanTarget(null);
            load();
          } catch (e: any) {
            notify(e.message, true);
          }
        }}
        onCancel={() => setBanTarget(null)}
      />
    </div>
  );
}
