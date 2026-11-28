import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Input } from '@librechat/client';
import { Download, RefreshCw, Search } from 'lucide-react';
import { avatarTone, BTN_PRIMARY_CLS, CARD_CLS, fmtDate, TABLE_HEAD_CLS } from './types';
import type { AdminTabProps } from './types';

const LOG_META: Record<string, { label: string; badge: string; bar: string }> = {
  hold: { label: '生图预扣', badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400', bar: 'bg-amber-500' },
  settle: { label: '生图结算', badge: 'bg-violet-500/10 text-violet-600 dark:text-violet-400', bar: 'bg-violet-500' },
  refund: { label: '退款', badge: 'bg-sky-500/10 text-sky-600 dark:text-sky-400', bar: 'bg-sky-500' },
  redeem: { label: '卡密兑换', badge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', bar: 'bg-emerald-500' },
  purchase: { label: '在线充值', badge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', bar: 'bg-emerald-500' },
  grant: { label: '系统赠送', badge: 'bg-blue-500/10 text-blue-600 dark:text-blue-400', bar: 'bg-blue-500' },
};

export function LogsTab({ api, notify }: AdminTabProps) {
  const [logs, setLogs] = useState<any[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [logPage, setLogPage] = useState(1);
  const [logTotalPages, setLogTotalPages] = useState(1);
  const [logType, setLogType] = useState('');
  const [logQuery, setLogQuery] = useState('');
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [l, t] = await Promise.all([
        api(`/billing/admin/logs?type=${encodeURIComponent(logType)}&q=${encodeURIComponent(logQuery)}&page=${logPage}&limit=25`),
        api('/billing/admin/image-tasks'),
      ]);
      setLogs(l.logs || []);
      setTotalLogs(l.total || 0);
      setLogTotalPages(l.totalPages || 1);
      setTasks(t.tasks || []);
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setLoading(false);
    }
  }, [api, notify, logType, logQuery, logPage]);

  useEffect(() => {
    load();
  }, [load]);

  const pageStats = useMemo(() => {
    let spent = 0;
    let credited = 0;
    for (const l of logs) {
      const d = Number(l.delta || 0);
      if (d < 0) spent += Math.abs(d);
      else credited += d;
    }
    return { spent, credited };
  }, [logs]);

  const exportCsv = () => {
    const csv = [
      'time,type,user,email,delta,note',
      ...logs.map((l) => `${l.createdAt || ''},${l.type},${l.userId},${l.userEmail || ''},${l.delta},"${String(l.note || '').replace(/"/g, '""')}"`),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `banchat-logs-p${logPage}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">使用日志与生图监控</h2>
          <p className="text-text-secondary text-xs">全站积分变动审计、异步生图任务状态监控与人工干预</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={exportCsv} className="h-8 gap-1.5 rounded-lg text-xs">
            <Download className="h-3.5 w-3.5" />
            导出当前页
          </Button>
          <Button size="sm" onClick={load} disabled={loading} className={`h-8 gap-1.5 rounded-lg text-xs ${BTN_PRIMARY_CLS}`}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            刷新日志
          </Button>
        </div>
      </div>

      {/* Filter & Inline Metrics Pill Bar (Image 4 Style) */}
      <div className={`${CARD_CLS} flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="text-text-secondary pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
            <Input
              value={logQuery}
              onChange={(e) => { setLogQuery(e.target.value); setLogPage(1); }}
              placeholder="搜索用户 ID / 备注关键词..."
              className="h-8 w-56 rounded-lg pl-8 text-xs"
            />
          </div>
          <select
            value={logType}
            onChange={(e) => { setLogType(e.target.value); setLogPage(1); }}
            className="bg-surface-primary border-border-light h-8 rounded-lg border px-2.5 text-xs outline-none"
          >
            <option value="">全部类型</option>
            <option value="hold">生图预扣</option>
            <option value="settle">生图结算</option>
            <option value="refund">退款</option>
            <option value="redeem">卡密兑换</option>
            <option value="purchase">在线充值</option>
            <option value="grant">系统赠送</option>
          </select>
        </div>

        {/* Inline Summary Strip matching Image 4 */}
        <div className="border-border-light bg-surface-secondary/40 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-1.5 text-xs tabular-nums">
          <span>
            <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-blue-500" />
            记录 <strong className="font-semibold">{totalLogs.toLocaleString()}</strong>
          </span>
          <span className="text-border-medium">|</span>
          <span>
            <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-rose-500" />
            本页消耗 <strong className="font-semibold text-rose-500">-{pageStats.spent.toLocaleString()}</strong>
          </span>
          <span className="text-border-medium">|</span>
          <span>
            <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500" />
            本页入账 <strong className="font-semibold text-emerald-600 dark:text-emerald-400">+{pageStats.credited.toLocaleString()}</strong>
          </span>
        </div>
      </div>

      {/* Main Unified Ledger Table (Image 4 Style) */}
      <div className={`${CARD_CLS} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={TABLE_HEAD_CLS}>
              <tr>
                <th className="px-4 py-3">时间 / 类型</th>
                <th className="px-4 py-3">用户</th>
                <th className="px-4 py-3">详情 / 备注</th>
                <th className="px-4 py-3">积分变动</th>
                <th className="px-4 py-3">账后余额</th>
                <th className="px-4 py-3">状态</th>
              </tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {logs.map((l, idx) => {
                const meta = LOG_META[l.type] || { label: l.type, badge: 'bg-surface-secondary text-text-secondary', bar: 'bg-blue-500' };
                const userLabel = l.userEmail || l.userName || l.userId;
                const initial = String(userLabel || 'U').slice(0, 1).toUpperCase();
                return (
                  <tr key={idx} className="hover:bg-surface-hover/50 transition-colors">
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="text-text-secondary text-[11px] tabular-nums">{fmtDate(l.createdAt)}</div>
                      <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${meta.badge}`}>
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${avatarTone(String(userLabel))}`}>
                          {initial}
                        </span>
                        <div className="min-w-0">
                          <div className="max-w-[180px] truncate font-medium">{userLabel}</div>
                          {l.userGroup && (
                            <span className="text-text-secondary text-[10px]">{l.userGroup}</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="max-w-md px-4 py-3">
                      <div className="truncate font-medium">{l.note || '-'}</div>
                      {l.refId && <div className="text-text-secondary mt-0.5 font-mono text-[10px]">REF: {l.refId}</div>}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <span className={`inline-block rounded-md px-2 py-0.5 font-semibold ${l.delta >= 0 ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/10 text-rose-500'}`}>
                        {l.delta >= 0 ? `+${l.delta.toLocaleString()}` : l.delta.toLocaleString()}
                      </span>
                    </td>
                    <td className="text-text-secondary px-4 py-3 tabular-nums">
                      {l.balanceAfter != null ? Number(l.balanceAfter).toLocaleString() : '-'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className={`h-4 w-1 rounded-full ${meta.bar}`} />
                        <span className="text-text-secondary text-[11px]">已入账</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {logs.length === 0 && (
                <tr><td colSpan={6} className="text-text-secondary py-12 text-center">暂无符合条件的流水记录</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="border-border-light flex items-center justify-between border-t px-4 py-2.5 text-xs">
          <span className="text-text-secondary">第 {logPage} / {logTotalPages} 页</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={logPage <= 1} onClick={() => setLogPage((p) => p - 1)}>上一页</Button>
            <Button size="sm" variant="outline" disabled={logPage >= logTotalPages} onClick={() => setLogPage((p) => p + 1)}>下一页</Button>
          </div>
        </div>
      </div>

      {/* Image Task Monitor */}
      <div className={`${CARD_CLS} overflow-hidden`}>
        <div className="border-border-light flex items-center justify-between border-b px-4 py-3">
          <span className="text-sm font-semibold">AI 生图任务实时监控</span>
          <span className="text-text-secondary text-[11px]">最近 {tasks.length} 条任务</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={TABLE_HEAD_CLS}>
              <tr><th className="px-4 py-2.5">任务 ID</th><th className="px-4 py-2.5">模型 / 规格</th><th className="px-4 py-2.5">Prompt</th><th className="px-4 py-2.5">状态</th><th className="px-4 py-2.5 text-right">操作</th></tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {tasks.map((t) => (
                <tr key={t.taskId} className="hover:bg-surface-hover/40">
                  <td className="px-4 py-2.5 font-mono text-[11px]">{t.taskId}</td>
                  <td className="px-4 py-2.5">
                    <span className="rounded bg-violet-500/10 px-1.5 py-0.5 font-mono text-[11px] text-violet-600 dark:text-violet-400">{t.modelId}</span>
                    <span className="text-text-secondary ml-1.5 text-[11px]">{t.size}</span>
                  </td>
                  <td className="max-w-sm truncate px-4 py-2.5">{t.prompt}</td>
                  <td className="px-4 py-2.5">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      t.status === 'completed'
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        : t.status === 'processing'
                          ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                          : 'bg-red-500/10 text-red-500'
                    }`}>
                      {t.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {t.status === 'processing' && (
                      <Button size="sm" variant="outline" onClick={async () => { await api(`/billing/admin/image-tasks/${encodeURIComponent(t.taskId)}/refund`, { method: 'POST' }); notify('已强制退款'); load(); }}>
                        强制退款
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {tasks.length === 0 && <tr><td colSpan={5} className="text-text-secondary py-8 text-center">暂无生图任务</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function SettingsTab({ api, notify }: AdminTabProps) {
  const [form, setForm] = useState({
    siteName: 'Banchat',
    announcement: '',
    imageUpstreamUrl: '',
    imageUpstreamKey: '',
    blockedTerms: '',
    epayUrl: '',
    epayPid: '',
    epayKey: '',
    newUserCredits: '20000',
    allowRegistration: false,
    requireInviteCode: true,
    landingPrompts: '',
    imageTemplatesText: '',
  });

  useEffect(() => {
    api('/billing/admin/settings')
      .then(({ settings }) => {
        const s = settings || {};
        setForm({
          siteName: s.siteName || 'Banchat',
          announcement: s.announcement || '',
          imageUpstreamUrl: s.imageUpstreamUrl || '',
          imageUpstreamKey: s.imageUpstreamKey || '',
          blockedTerms: (s.blockedTerms || []).join(', '),
          epayUrl: s.epayUrl || '',
          epayPid: s.epayPid || '',
          epayKey: s.epayKey || '',
          newUserCredits: String(s.newUserCredits ?? 20000),
          allowRegistration: Boolean(s.allowRegistration),
          requireInviteCode: s.requireInviteCode !== false,
          landingPrompts: (s.landingPrompts || []).join('\n'),
          imageTemplatesText: (s.imageTemplates || []).map((t: any) => `${t.label} | ${t.prompt}`).join('\n'),
        });
      })
      .catch((e) => notify(e.message, true));
  }, [api, notify]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const landingPrompts = form.landingPrompts.split('\n').map((s) => s.trim()).filter(Boolean);
      const imageTemplates = form.imageTemplatesText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [label, ...rest] = line.split('|');
          return { label: (label || '').trim(), prompt: rest.join('|').trim() };
        })
        .filter((t) => t.label && t.prompt);
      await api('/billing/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          newUserCredits: Number(form.newUserCredits),
          blockedTerms: form.blockedTerms.split(',').map((s) => s.trim()).filter(Boolean),
          landingPrompts,
          imageTemplates,
        }),
      });
      notify('系统设置已保存');
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  return (
    <form onSubmit={save} autoComplete="off" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">系统与支付设置</h2>
          <p className="text-text-secondary text-xs">动态运营配置、易支付参数、提示词与生图模板保存即生效，无需重启容器</p>
        </div>
        <Button type="submit" size="sm" className={`h-8 rounded-lg px-4 text-xs ${BTN_PRIMARY_CLS}`}>
          保存全部设置
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className={`${CARD_CLS} space-y-4 p-5`}>
          <div className="border-border-light border-b pb-2.5 text-sm font-semibold">站点运营与生图内容安全</div>
          <div>
            <div className="text-text-secondary mb-1 text-xs">站点顶部公告</div>
            <textarea rows={2} value={form.announcement} onChange={(e) => setForm({ ...form, announcement: e.target.value })} placeholder="例如：欢迎使用 Banchat AI，新用户赠送 20,000 积分" className="bg-surface-secondary/50 border-border-light w-full rounded-lg border p-2.5 text-xs outline-none" />
          </div>
          <div>
            <div className="text-text-secondary mb-1 text-xs">全局默认生图上游 URL（渠道池无专属图源时兜底）</div>
            <Input name="cfg_img_url" autoComplete="off" value={form.imageUpstreamUrl} onChange={(e) => setForm({ ...form, imageUpstreamUrl: e.target.value })} placeholder="https://your-upstream/v1" />
          </div>
          <div>
            <div className="text-text-secondary mb-1 text-xs">全局默认生图上游 Key</div>
            <Input name="cfg_img_key" type="password" autoComplete="new-password" value={form.imageUpstreamKey} onChange={(e) => setForm({ ...form, imageUpstreamKey: e.target.value })} placeholder="sk-..." />
          </div>
          <div>
            <div className="text-text-secondary mb-1 text-xs">生图违禁词（英文逗号分隔）</div>
            <textarea rows={2} value={form.blockedTerms} onChange={(e) => setForm({ ...form, blockedTerms: e.target.value })} className="bg-surface-secondary/50 border-border-light w-full rounded-lg border p-2.5 text-xs outline-none" />
          </div>
          <div>
            <div className="text-text-secondary mb-1 text-xs">对话首页推荐提问词（每行一条）</div>
            <textarea rows={3} value={form.landingPrompts} onChange={(e) => setForm({ ...form, landingPrompts: e.target.value })} placeholder="帮我写一篇小红书种草文案..." className="bg-surface-secondary/50 border-border-light w-full rounded-lg border p-2.5 text-xs outline-none" />
          </div>
          <div>
            <div className="text-text-secondary mb-1 text-xs">生图模板广场（每行一条：标签 | Prompt）</div>
            <textarea rows={3} value={form.imageTemplatesText} onChange={(e) => setForm({ ...form, imageTemplatesText: e.target.value })} placeholder="电商白底图 | 极简高端护肤品..." className="bg-surface-secondary/50 border-border-light w-full rounded-lg border p-2.5 text-xs outline-none" />
          </div>
        </div>

        <div className={`${CARD_CLS} flex flex-col justify-between space-y-4 p-5`}>
          <div className="space-y-4">
            <div className="border-border-light border-b pb-2.5 text-sm font-semibold">支付通道（EPay 易支付）与注册风控</div>
            <div>
              <div className="text-text-secondary mb-1 text-xs">易支付网关地址</div>
              <Input name="cfg_epay_url" autoComplete="off" value={form.epayUrl} onChange={(e) => setForm({ ...form, epayUrl: e.target.value })} placeholder="https://pay.example.com" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-text-secondary mb-1 text-xs">商户 ID (PID)</div>
                <Input name="cfg_epay_pid" autoComplete="off" value={form.epayPid} onChange={(e) => setForm({ ...form, epayPid: e.target.value })} />
              </div>
              <div>
                <div className="text-text-secondary mb-1 text-xs">商户密钥 (Key)</div>
                <Input name="cfg_epay_key" type="password" autoComplete="new-password" value={form.epayKey} onChange={(e) => setForm({ ...form, epayKey: e.target.value })} />
              </div>
            </div>
            <div>
              <div className="text-text-secondary mb-1 text-xs">新用户注册赠送积分</div>
              <Input type="number" value={form.newUserCredits} onChange={(e) => setForm({ ...form, newUserCredits: e.target.value })} />
            </div>
            <div className="border-border-light bg-surface-secondary/40 flex flex-col gap-2.5 rounded-lg border p-3.5 text-xs">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.allowRegistration} onChange={(e) => setForm({ ...form, allowRegistration: e.target.checked })} />
                允许计费中心注册开关状态
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.requireInviteCode} onChange={(e) => setForm({ ...form, requireInviteCode: e.target.checked })} />
                注册需填写邀请码（防刷羊毛）
              </label>
            </div>
          </div>
          <Button type="submit" className={`w-full ${BTN_PRIMARY_CLS}`}>保存全部系统设置</Button>
        </div>
      </div>
    </form>
  );
}
