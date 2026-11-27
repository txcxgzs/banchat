import { useCallback, useEffect, useState } from 'react';
import { Button, Input } from '@librechat/client';
import { Coins, FileText, Search, X } from 'lucide-react';
import { fmtDate } from './types';
import type { AdminTabProps } from './types';

export function UsersTab({ api, notify }: AdminTabProps) {
  const [users, setUsers] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [groups, setGroups] = useState<any[]>([]);
  const [inspectUser, setInspectUser] = useState<{ email: string; ledger: any[] } | null>(null);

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

  return (
    <div className="space-y-6">
      {/* Group Discount Config */}
      <div className="border-border-light bg-surface-secondary rounded-xl border p-4">
        <div className="mb-3 text-sm font-semibold">用户分组与会员折扣</div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {groups.map((g) => (
            <div key={g.id} className="border-border-light bg-surface-primary rounded-lg border p-3 text-xs">
              <div className="flex items-center justify-between font-semibold">
                <span>{g.name} ({g.id})</span>
                <span className="text-blue-500">{Math.round((g.discount || 1) * 100)}% 费率</span>
              </div>
              <div className="text-text-secondary mt-1">
                每日赠送 {g.dailyFreeCredits} 积分 · 并发上限 {g.maxConcurrency}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Users Table */}
      <div className="border-border-light bg-surface-secondary rounded-xl border p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索邮箱 / 用户名"
              className="w-64"
              onKeyDown={(e) => e.key === 'Enter' && load()}
            />
            <Button size="sm" onClick={load} className="gap-1">
              <Search className="h-3.5 w-3.5" />
              搜索
            </Button>
          </div>
          <span className="text-text-secondary text-xs">共 {total} 位用户</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-text-secondary border-border-light border-b">
              <tr>
                <th className="py-2">用户</th>
                <th className="py-2">分组</th>
                <th className="py-2">角色</th>
                <th className="py-2">积分余额</th>
                <th className="py-2">状态</th>
                <th className="py-2">注册时间</th>
                <th className="py-2">操作</th>
              </tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5">
                    <div className="font-medium">{u.name || '-'}</div>
                    <div className="text-text-secondary">{u.email}</div>
                  </td>
                  <td className="py-2.5">
                    <select
                      value={u.group || 'default'}
                      onChange={async (e) => {
                        await api(`/billing/admin/users/${u.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ group: e.target.value }),
                        });
                        notify('分组已更新');
                        load();
                      }}
                      className="bg-surface-primary border-border-light rounded border px-1.5 py-0.5 text-xs"
                    >
                      {(groups.length ? groups : [{ id: 'default', name: '普通' }]).map((g) => (
                        <option key={g.id} value={g.id}>{g.name}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5">
                    <select
                      value={u.role || 'USER'}
                      onChange={async (e) => {
                        await api(`/billing/admin/users/${u.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ role: e.target.value }),
                        });
                        notify('角色已更新');
                        load();
                      }}
                      className="bg-surface-primary border-border-light rounded border px-1.5 py-0.5 text-xs"
                    >
                      <option value="USER">USER</option>
                      <option value="ADMIN">ADMIN</option>
                    </select>
                  </td>
                  <td className="py-2.5 font-semibold tabular-nums">{u.tokenCredits.toLocaleString()}</td>
                  <td className="py-2.5">
                    <span className={`rounded-full px-2 py-0.5 ${u.disabled ? 'bg-red-500/15 text-red-500' : 'bg-emerald-500/15 text-emerald-500'}`}>
                      {u.disabled ? '已封禁' : '正常'}
                    </span>
                  </td>
                  <td className="text-text-secondary py-2.5">{fmtDate(u.createdAt)}</td>
                  <td className="py-2.5">
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const raw = window.prompt(`为 ${u.email} 增减积分（正数充值，负数扣减）:`);
                          if (!raw) return;
                          const note = window.prompt('调账备注:', '管理员手动调账') || '管理员调账';
                          try {
                            await api(`/billing/admin/users/${u.id}/credits`, {
                              method: 'POST',
                              body: JSON.stringify({ delta: Number(raw), note }),
                            });
                            notify('调账成功');
                            load();
                          } catch (e: any) {
                            notify(e.message, true);
                          }
                        }}
                      >
                        <Coins className="mr-1 h-3 w-3" />
                        调账
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const data = await api(`/billing/admin/users/${u.id}/ledger`);
                          setInspectUser({ email: u.email, ledger: data.ledger || [] });
                        }}
                      >
                        <FileText className="mr-1 h-3 w-3" />
                        明细
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await api(`/billing/admin/users/${u.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ disabled: !u.disabled }),
                          });
                          notify(u.disabled ? '已解封' : '已封禁');
                          load();
                        }}
                      >
                        {u.disabled ? '解封' : '封禁'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Ledger Drawer / Modal */}
      {inspectUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setInspectUser(null)}>
          <div className="bg-surface-primary border-border-light max-h-[80vh] w-full max-w-2xl overflow-hidden rounded-xl border p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <strong className="text-sm">{inspectUser.email} · 消费与充值明细</strong>
              <button type="button" onClick={() => setInspectUser(null)} className="text-text-secondary hover:text-text-primary">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-96 space-y-1.5 overflow-y-auto text-xs">
              {inspectUser.ledger.length === 0 ? (
                <div className="text-text-secondary py-8 text-center">暂无记录</div>
              ) : (
                inspectUser.ledger.map((item, idx) => (
                  <div key={idx} className="border-border-light flex items-center justify-between border-b pb-1.5">
                    <span className="truncate pr-3">{item.note || item.type}</span>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-text-secondary">{fmtDate(item.createdAt)}</span>
                      <span className={`font-medium tabular-nums ${item.delta >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                        {item.delta >= 0 ? `+${item.delta}` : item.delta}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
