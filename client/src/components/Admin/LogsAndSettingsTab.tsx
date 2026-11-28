import { useCallback, useEffect, useState } from 'react';
import { Button, Input } from '@librechat/client';
import { fmtDate } from './types';
import type { AdminTabProps } from './types';

export function LogsTab({ api, notify }: AdminTabProps) {
  const [logs, setLogs] = useState<any[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [logPage, setLogPage] = useState(1);
  const [logTotalPages, setLogTotalPages] = useState(1);
  const [logType, setLogType] = useState('');
  const [logQuery, setLogQuery] = useState('');
  const [tasks, setTasks] = useState<any[]>([]);

  const load = useCallback(async () => {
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
    }
  }, [api, notify, logType, logQuery, logPage]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">全站流水与生图监控</h2>
        <p className="text-text-secondary text-xs">审计全站积分变动及处理卡住的异步生图任务</p>
      </div>

      <div className="border-border-light bg-surface-secondary/40 overflow-x-auto rounded-2xl border">
        <div className="border-border-light border-b px-4 py-3 text-sm font-semibold">生图任务监控</div>
        <table className="w-full text-left text-xs">
          <thead className="border-border-light text-text-secondary border-b bg-surface-secondary/60">
            <tr><th className="px-4 py-2.5">任务 ID</th><th className="px-4 py-2.5">模型/规格</th><th className="px-4 py-2.5">Prompt</th><th className="px-4 py-2.5">状态</th><th className="px-4 py-2.5 text-right">操作</th></tr>
          </thead>
          <tbody className="divide-border-light divide-y">
            {tasks.map((t) => (
              <tr key={t.taskId}>
                <td className="px-4 py-2.5 font-mono">{t.taskId}</td>
                <td className="px-4 py-2.5">{t.modelId} ({t.size})</td>
                <td className="max-w-xs truncate px-4 py-2.5">{t.prompt}</td>
                <td className="px-4 py-2.5">{t.status}</td>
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

      <div className="border-border-light bg-surface-secondary/40 overflow-x-auto rounded-2xl border">
        <div className="border-border-light flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <span className="text-sm font-semibold">全站积分流水（共 {totalLogs} 条）</span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={logType}
              onChange={(e) => { setLogType(e.target.value); setLogPage(1); }}
              className="bg-surface-primary border-border-light h-8 rounded-lg border px-2 text-xs"
            >
              <option value="">全部类型</option>
              <option value="hold">生图预扣</option>
              <option value="settle">生图结算</option>
              <option value="refund">退款</option>
              <option value="redeem">卡密兑换</option>
              <option value="purchase">在线充值</option>
              <option value="grant">系统赠送</option>
            </select>
            <Input
              value={logQuery}
              onChange={(e) => { setLogQuery(e.target.value); setLogPage(1); }}
              placeholder="搜索用户 ID / 备注..."
              className="h-8 w-48 text-xs"
            />
          </div>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-border-light text-text-secondary border-b bg-surface-secondary/60">
            <tr><th className="px-4 py-2.5">类型</th><th className="px-4 py-2.5">用户</th><th className="px-4 py-2.5">变动</th><th className="px-4 py-2.5">备注</th><th className="px-4 py-2.5">时间</th></tr>
          </thead>
          <tbody className="divide-border-light divide-y">
            {logs.map((l, idx) => (
              <tr key={idx}>
                <td className="px-4 py-2.5">{l.type}</td>
                <td className="text-text-secondary px-4 py-2.5">{l.userId}</td>
                <td className={`px-4 py-2.5 font-medium tabular-nums ${l.delta >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                  {l.delta >= 0 ? `+${l.delta}` : l.delta}
                </td>
                <td className="px-4 py-2.5">{l.note}</td>
                <td className="text-text-secondary px-4 py-2.5">{fmtDate(l.createdAt)}</td>
              </tr>
            ))}
            {logs.length === 0 && <tr><td colSpan={5} className="text-text-secondary py-8 text-center">暂无流水记录</td></tr>}
          </tbody>
        </table>
        <div className="border-border-light flex items-center justify-end gap-2 border-t px-4 py-2.5 text-xs">
          <Button size="sm" variant="outline" disabled={logPage <= 1} onClick={() => setLogPage((p) => p - 1)}>上一页</Button>
          <span className="text-text-secondary">第 {logPage} / {logTotalPages} 页</span>
          <Button size="sm" variant="outline" disabled={logPage >= logTotalPages} onClick={() => setLogPage((p) => p + 1)}>下一页</Button>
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
    <form onSubmit={save} autoComplete="off" className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">系统与支付设置</h2>
        <p className="text-text-secondary text-xs">所有设置保存在数据库，保存后立即生效，无需重启容器</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="border-border-light bg-surface-secondary/40 space-y-4 rounded-2xl border p-5">
          <div className="text-sm font-semibold">生图默认上游与内容安全</div>
          <div>
            <div className="text-text-secondary mb-1 text-xs">全局默认生图上游 URL</div>
            <Input name="cfg_img_url" autoComplete="off" value={form.imageUpstreamUrl} onChange={(e) => setForm({ ...form, imageUpstreamUrl: e.target.value })} placeholder="https://your-upstream/v1" />
          </div>
          <div>
            <div className="text-text-secondary mb-1 text-xs">全局默认生图上游 Key</div>
            <Input name="cfg_img_key" type="password" autoComplete="new-password" value={form.imageUpstreamKey} onChange={(e) => setForm({ ...form, imageUpstreamKey: e.target.value })} placeholder="sk-..." />
          </div>
          <div>
            <div className="text-text-secondary mb-1 text-xs">生图违禁词（英文逗号分隔）</div>
            <textarea rows={3} value={form.blockedTerms} onChange={(e) => setForm({ ...form, blockedTerms: e.target.value })} className="bg-surface-primary border-border-light w-full rounded-xl border p-2.5 text-xs outline-none" />
          </div>
          <div>
            <div className="text-text-secondary mb-1 text-xs">站点顶部公告</div>
            <textarea rows={2} value={form.announcement} onChange={(e) => setForm({ ...form, announcement: e.target.value })} className="bg-surface-primary border-border-light w-full rounded-xl border p-2.5 text-xs outline-none" />
          </div>
          <div>
            <div className="text-text-secondary mb-1 text-xs">首页推荐提问词（每行一条，留空用默认）</div>
            <textarea rows={3} value={form.landingPrompts} onChange={(e) => setForm({ ...form, landingPrompts: e.target.value })} placeholder="帮我写一篇小红书种草文案..." className="bg-surface-primary border-border-light w-full rounded-xl border p-2.5 text-xs outline-none" />
          </div>
          <div>
            <div className="text-text-secondary mb-1 text-xs">生图模板广场（每行一条：标签 | Prompt）</div>
            <textarea rows={3} value={form.imageTemplatesText} onChange={(e) => setForm({ ...form, imageTemplatesText: e.target.value })} placeholder="电商白底图 | 极简高端护肤品..." className="bg-surface-primary border-border-light w-full rounded-xl border p-2.5 text-xs outline-none" />
          </div>
        </div>

        <div className="border-border-light bg-surface-secondary/40 space-y-4 rounded-2xl border p-5">
          <div className="text-sm font-semibold">支付通道（EPay 易支付）与风控</div>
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
          <div className="flex flex-col gap-2 text-xs">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.allowRegistration} onChange={(e) => setForm({ ...form, allowRegistration: e.target.checked })} />
              允许新用户注册
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.requireInviteCode} onChange={(e) => setForm({ ...form, requireInviteCode: e.target.checked })} />
              注册需填写邀请码（防刷）
            </label>
          </div>
          <Button type="submit" className="w-full">保存全部系统设置</Button>
        </div>
      </div>
    </form>
  );
}
