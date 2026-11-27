import { useCallback, useEffect, useState } from 'react';
import { Button, Input } from '@librechat/client';
import { fmtDate } from './types';
import type { AdminTabProps } from './types';

export function LogsTab({ api, notify }: AdminTabProps) {
  const [logs, setLogs] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);

  const load = useCallback(async () => {
    try {
      const [l, t] = await Promise.all([api('/billing/admin/logs'), api('/billing/admin/image-tasks')]);
      setLogs(l.logs || []);
      setTasks(t.tasks || []);
    } catch (e: any) {
      notify(e.message, true);
    }
  }, [api, notify]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="border-border-light bg-surface-secondary rounded-xl border p-4 overflow-x-auto">
        <div className="mb-2 text-sm font-semibold">全站生图任务监控</div>
        <table className="w-full text-left text-xs">
          <thead className="text-text-secondary border-border-light border-b">
            <tr><th className="py-2">任务 ID</th><th className="py-2">模型/规格</th><th className="py-2">Prompt</th><th className="py-2">状态</th><th className="py-2">操作</th></tr>
          </thead>
          <tbody className="divide-border-light divide-y">
            {tasks.map((t) => (
              <tr key={t.taskId}>
                <td className="py-2 font-mono">{t.taskId}</td>
                <td className="py-2">{t.modelId} ({t.size})</td>
                <td className="max-w-xs truncate py-2">{t.prompt}</td>
                <td className="py-2">{t.status}</td>
                <td className="py-2">
                  {t.status === 'processing' && (
                    <Button size="sm" variant="outline" onClick={async () => { await api(`/billing/admin/image-tasks/${encodeURIComponent(t.taskId)}/refund`, { method: 'POST' }); notify('已强制退款'); load(); }}>
                      强制退款
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="border-border-light bg-surface-secondary rounded-xl border p-4 overflow-x-auto">
        <div className="mb-2 text-sm font-semibold">全站积分流水</div>
        <table className="w-full text-left text-xs">
          <thead className="text-text-secondary border-border-light border-b">
            <tr><th className="py-2">类型</th><th className="py-2">用户</th><th className="py-2">变动</th><th className="py-2">备注</th><th className="py-2">时间</th></tr>
          </thead>
          <tbody className="divide-border-light divide-y">
            {logs.map((l, idx) => (
              <tr key={idx}>
                <td className="py-2">{l.type}</td>
                <td className="text-text-secondary py-2">{l.userId}</td>
                <td className={`py-2 font-medium ${l.delta >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                  {l.delta >= 0 ? `+${l.delta}` : l.delta}
                </td>
                <td className="py-2">{l.note}</td>
                <td className="text-text-secondary py-2">{fmtDate(l.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
        });
      })
      .catch((e) => notify(e.message, true));
  }, [api, notify]);

  const save = async () => {
    try {
      await api('/billing/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          newUserCredits: Number(form.newUserCredits),
          blockedTerms: form.blockedTerms.split(',').map((s) => s.trim()).filter(Boolean),
        }),
      });
      notify('系统设置已保存');
    } catch (e: any) {
      notify(e.message, true);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="border-border-light bg-surface-secondary space-y-4 rounded-xl border p-5">
        <div className="text-sm font-semibold">生图与安全设置</div>
        <div>
          <div className="text-text-secondary mb-1 text-xs">全局默认生图上游 URL</div>
          <Input value={form.imageUpstreamUrl} onChange={(e) => setForm({ ...form, imageUpstreamUrl: e.target.value })} placeholder="https://your-upstream/v1" />
        </div>
        <div>
          <div className="text-text-secondary mb-1 text-xs">全局默认生图上游 Key</div>
          <Input type="password" value={form.imageUpstreamKey} onChange={(e) => setForm({ ...form, imageUpstreamKey: e.target.value })} placeholder="sk-..." />
        </div>
        <div>
          <div className="text-text-secondary mb-1 text-xs">生图违禁词（英文逗号分隔，保存即生效）</div>
          <textarea rows={3} value={form.blockedTerms} onChange={(e) => setForm({ ...form, blockedTerms: e.target.value })} className="bg-surface-primary border-border-light w-full rounded-lg border p-2.5 text-xs outline-none" />
        </div>
        <div>
          <div className="text-text-secondary mb-1 text-xs">站点公告</div>
          <textarea rows={2} value={form.announcement} onChange={(e) => setForm({ ...form, announcement: e.target.value })} className="bg-surface-primary border-border-light w-full rounded-lg border p-2.5 text-xs outline-none" />
        </div>
      </div>

      <div className="border-border-light bg-surface-secondary space-y-4 rounded-xl border p-5">
        <div className="text-sm font-semibold">支付通道（EPay 易支付）与注册风控</div>
        <div>
          <div className="text-text-secondary mb-1 text-xs">易支付网关地址</div>
          <Input value={form.epayUrl} onChange={(e) => setForm({ ...form, epayUrl: e.target.value })} placeholder="https://pay.example.com" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="text-text-secondary mb-1 text-xs">商户 ID (PID)</div>
            <Input value={form.epayPid} onChange={(e) => setForm({ ...form, epayPid: e.target.value })} />
          </div>
          <div>
            <div className="text-text-secondary mb-1 text-xs">商户密钥 (Key)</div>
            <Input type="password" value={form.epayKey} onChange={(e) => setForm({ ...form, epayKey: e.target.value })} />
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
        <Button onClick={save} className="w-full">保存全部系统设置</Button>
      </div>
    </div>
  );
}
