import { useCallback, useEffect, useState } from 'react';
import { Button, Input, OGDialog, OGDialogContent, OGDialogHeader, OGDialogTitle } from '@librechat/client';
import { Coins, FileText, Pencil, Search, Shield, Users as UsersIcon } from 'lucide-react';
import { avatarTone, BTN_PRIMARY_CLS, CARD_CLS, fmtDate, TABLE_HEAD_CLS } from './types';
import type { AdminTabProps } from './types';

export function UsersTab({ api, notify }: AdminTabProps) {
  const [users, setUsers] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [groups, setGroups] = useState<any[]>([]);
  const [inspectUser, setInspectUser] = useState<{ email: string; ledger: any[] } | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<{ id: string; email: string } | null>(null);
  const [adjustForm, setAdjustForm] = useState({ delta: '1000', note: '管理员手动调账' });
  const [editGroup, setEditGroup] = useState<any | null>(null);

  const load = useCallback(async () => {
    try {
      const [u, g] = await Promise.all([
        api(`/billing/admin/users?search=${encodeURIComponent(search)}`),
        api('/billing/admin/groups'),
      ]);
      setUsers(u.users || []);
      setTotal(u.total || 0);
      setGroups(g.groups || []);
    } catch (e: any) {
      notify(e.message, true);
    }
  }, [api, notify, search]);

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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">用户与会员分组</h2>
          <p className="text-text-secondary text-xs">管理用户等级折扣、积分调账、封禁风控与消费流水审计</p>
        </div>
        <div className="border-border-light bg-surface-primary text-text-secondary flex items-center gap-3 rounded-lg border px-3 py-1.5 text-xs">
          <span>注册用户 <strong className="text-text-primary tabular-nums">{total}</strong></span>
          <span className="text-border-medium">|</span>
          <span>分组数 <strong className="text-text-primary tabular-nums">{groups.length}</strong></span>
        </div>
      </div>

      {/* Group Cards */}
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
              })
            }
            className={`${CARD_CLS} hover:border-blue-500/40 group p-4 text-left text-xs transition-all`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                  <Shield className="h-3.5 w-3.5" />
                </span>
                <span className="text-sm">{g.name}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-[11px] font-medium text-blue-600 dark:text-blue-400">
                  {Math.round((g.discount || 1) * 100)}% 费率
                </span>
                <Pencil className="text-text-secondary h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
            </div>
            <div className="text-text-secondary mt-2.5 flex items-center justify-between text-[11px]">
              <span>签到奖励 {Math.max(200, g.dailyFreeCredits || 0)} 积分</span>
              <span>并发上限 {g.maxConcurrency}</span>
            </div>
          </button>
        ))}
      </div>

      {/* Search + Users Table */}
      <div className={`${CARD_CLS} overflow-hidden`}>
        <div className="border-border-light flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="text-text-secondary pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索邮箱 / 用户名..."
                className="h-8 w-64 rounded-lg pl-8 text-xs"
                onKeyDown={(e) => e.key === 'Enter' && load()}
              />
            </div>
            <Button size="sm" variant="outline" onClick={load} className="h-8 rounded-lg text-xs">
              搜索
            </Button>
          </div>
          <div className="text-text-secondary flex items-center gap-1.5 text-xs">
            <UsersIcon className="h-3.5 w-3.5" />
            <span>共 {total} 位用户</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={TABLE_HEAD_CLS}>
              <tr>
                <th className="px-4 py-3">用户</th>
                <th className="px-4 py-3">会员分组</th>
                <th className="px-4 py-3">角色权限</th>
                <th className="px-4 py-3">可用积分</th>
                <th className="px-4 py-3">账号状态</th>
                <th className="px-4 py-3">注册时间</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {users.map((u) => {
                const initial = (u.name || u.email || 'U').slice(0, 1).toUpperCase();
                return (
                  <tr key={u.id} className="hover:bg-surface-hover/50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${avatarTone(u.email || u.id)}`}>
                          {initial}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-semibold">{u.name || '-'}</div>
                          <div className="text-text-secondary truncate text-[11px]">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={u.group || 'default'}
                        onChange={async (e) => {
                          await api(`/billing/admin/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ group: e.target.value }) });
                          notify('分组已更新');
                          load();
                        }}
                        className="bg-surface-primary border-border-light h-7 rounded-md border px-2 text-xs outline-none"
                      >
                        {(groups.length ? groups : [{ id: 'default', name: '普通用户' }]).map((g) => (
                          <option key={g.id} value={g.id}>{g.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={u.role || 'USER'}
                        onChange={async (e) => {
                          await api(`/billing/admin/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ role: e.target.value }) });
                          notify('角色已更新');
                          load();
                        }}
                        className={`border-border-light h-7 rounded-md border px-2 text-xs font-medium outline-none ${
                          u.role === 'ADMIN' ? 'bg-violet-500/10 text-violet-600 dark:text-violet-400' : 'bg-surface-primary'
                        }`}
                      >
                        <option value="USER">USER</option>
                        <option value="ADMIN">ADMIN</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 font-semibold tabular-nums">
                      <span className="rounded-md bg-blue-500/10 px-2 py-0.5 text-blue-600 dark:text-blue-400">
                        {u.tokenCredits.toLocaleString()}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${u.disabled ? 'bg-red-500/10 text-red-500' : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${u.disabled ? 'bg-red-500' : 'bg-emerald-500'}`} />
                        {u.disabled ? '已封禁' : '正常'}
                      </span>
                    </td>
                    <td className="text-text-secondary whitespace-nowrap px-4 py-3 tabular-nums">{fmtDate(u.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <Button size="sm" variant="ghost" onClick={() => { setAdjustTarget({ id: u.id, email: u.email }); setAdjustForm({ delta: '1000', note: '管理员手动调账' }); }} className="h-7 px-2 text-xs">
                          <Coins className="mr-1 h-3 w-3 text-amber-500" />调账
                        </Button>
                        <Button size="sm" variant="ghost" onClick={async () => { const d = await api(`/billing/admin/users/${u.id}/ledger`); setInspectUser({ email: u.email, ledger: d.ledger || [] }); }} className="h-7 px-2 text-xs">
                          <FileText className="mr-1 h-3 w-3 text-blue-500" />明细
                        </Button>
                        <Button size="sm" variant="ghost" onClick={async () => { await api(`/billing/admin/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ disabled: !u.disabled }) }); notify(u.disabled ? '已解封' : '已封禁'); load(); }} className={`h-7 px-2 text-xs ${u.disabled ? 'text-emerald-600' : 'text-red-500'}`}>
                          {u.disabled ? '解封' : '封禁'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Group Modal */}
      <OGDialog open={Boolean(editGroup)} onOpenChange={(v) => !v && setEditGroup(null)}>
        <OGDialogContent className="w-11/12 max-w-sm">
          <OGDialogHeader><OGDialogTitle>编辑分组 · {editGroup?.id}</OGDialogTitle></OGDialogHeader>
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
                    }),
                  });
                  notify('分组配置已保存');
                  setEditGroup(null);
                  load();
                } catch (err: any) {
                  notify(err.message, true);
                }
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="text-text-secondary mb-1 block">分组名称</label>
                <Input value={editGroup.name} onChange={(e) => setEditGroup({ ...editGroup, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-text-secondary mb-1 block">折扣费率 (0.8 = 8折)</label>
                  <Input type="number" step="0.05" min="0.1" max="1" value={editGroup.discount} onChange={(e) => setEditGroup({ ...editGroup, discount: e.target.value })} />
                </div>
                <div>
                  <label className="text-text-secondary mb-1 block">每日签到积分</label>
                  <Input type="number" value={editGroup.dailyFreeCredits} onChange={(e) => setEditGroup({ ...editGroup, dailyFreeCredits: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">并发上限</label>
                <Input type="number" value={editGroup.maxConcurrency} onChange={(e) => setEditGroup({ ...editGroup, maxConcurrency: e.target.value })} />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditGroup(null)}>取消</Button>
                <Button type="submit" className={BTN_PRIMARY_CLS}>保存</Button>
              </div>
            </form>
          )}
        </OGDialogContent>
      </OGDialog>

      {/* Adjust Credits Modal */}
      <OGDialog open={Boolean(adjustTarget)} onOpenChange={(v) => !v && setAdjustTarget(null)}>
        <OGDialogContent className="w-11/12 max-w-sm">
          <OGDialogHeader><OGDialogTitle>积分调账 · {adjustTarget?.email}</OGDialogTitle></OGDialogHeader>
          <form onSubmit={submitAdjust} className="space-y-3 text-xs">
            <div>
              <label className="text-text-secondary mb-1 block">增减积分（正数充值，负数扣减）</label>
              <Input type="number" required value={adjustForm.delta} onChange={(e) => setAdjustForm({ ...adjustForm, delta: e.target.value })} />
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">调账备注</label>
              <Input value={adjustForm.note} onChange={(e) => setAdjustForm({ ...adjustForm, note: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setAdjustTarget(null)}>取消</Button>
              <Button type="submit" className={BTN_PRIMARY_CLS}>确认调账</Button>
            </div>
          </form>
        </OGDialogContent>
      </OGDialog>

      {/* User Ledger Modal */}
      <OGDialog open={Boolean(inspectUser)} onOpenChange={(v) => !v && setInspectUser(null)}>
        <OGDialogContent className="w-11/12 max-w-2xl">
          <OGDialogHeader><OGDialogTitle>{inspectUser?.email} · 消费与充值明细</OGDialogTitle></OGDialogHeader>
          <div className="max-h-96 space-y-2 overflow-y-auto text-xs">
            {inspectUser?.ledger.length === 0 ? (
              <div className="text-text-secondary py-10 text-center">暂无流水记录</div>
            ) : (
              inspectUser?.ledger.map((item, idx) => (
                <div key={idx} className="border-border-light flex items-center justify-between border-b pb-2">
                  <span className="truncate pr-3">{item.note || item.type}</span>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="text-text-secondary tabular-nums">{fmtDate(item.createdAt)}</span>
                    <span className={`rounded px-1.5 py-0.5 font-medium tabular-nums ${item.delta >= 0 ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-red-500/10 text-red-500'}`}>
                      {item.delta >= 0 ? `+${item.delta}` : item.delta}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </OGDialogContent>
      </OGDialog>
    </div>
  );
}
