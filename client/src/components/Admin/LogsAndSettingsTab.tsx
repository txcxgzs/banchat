import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Dropdown,
  EmptyState,
  Input,
  Switch,
  Tag,
  Textarea,
} from '@librechat/client';
import { Activity, Download, Image as ImageIcon, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { cn } from '~/utils';
import {
  avatarTone,
  ConfirmDialog,
  fmtDate,
  PageHeader,
  PaginationBar,
  Panel,
  StatusPill,
  TABLE_HEAD_CLS,
} from './types';
import type { AdminTabProps, StatusTone } from './types';

const LOG_META: Record<string, { label: string; tone: StatusTone }> = {
  chat: { label: '对话扣费', tone: 'info' },
  hold: { label: '生图预扣', tone: 'warning' },
  settle: { label: '生图结算', tone: 'info' },
  refund: { label: '退款', tone: 'info' },
  redeem: { label: '卡密兑换', tone: 'success' },
  purchase: { label: '在线充值', tone: 'success' },
  grant: { label: '系统赠送', tone: 'info' },
  consume: { label: '手动扣减', tone: 'error' },
};

export function LogsTab({ api, notify }: AdminTabProps) {
  const [logs, setLogs] = useState<any[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [logPage, setLogPage] = useState(1);
  const [logTotalPages, setLogTotalPages] = useState(1);
  const [source, setSource] = useState<'all' | 'chat' | 'billing'>('all');
  const [logType, setLogType] = useState('all');
  const [logQuery, setLogQuery] = useState('');
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [refundTaskId, setRefundTaskId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        source,
        type: logType === 'all' ? '' : logType,
        q: logQuery,
        page: String(logPage),
        limit: '25',
      });
      const [l, t] = await Promise.all([
        api(`/billing/admin/logs?${qs.toString()}`),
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
  }, [api, notify, source, logType, logQuery, logPage]);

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
      'time,source,type,user,email,model,tokens,delta,note',
      ...logs.map(
        (l) =>
          `${l.createdAt || ''},${l.source || 'billing'},${l.type},${l.userId},${l.userEmail || ''},${l.model || ''},${l.tokens || ''},${l.delta},"${String(l.note || '').replace(/"/g, '""')}"`,
      ),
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
      <PageHeader
        title="全站审计日志与生图监控"
        description="合并展示对话 Token 消耗、AI 生图扣费及充值兑换流水"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={exportCsv} className="gap-1.5 text-xs">
              <Download className="size-3.5" />
              导出当前页
            </Button>
            <Button size="sm" onClick={load} disabled={loading} className="gap-1.5 text-xs">
              <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
              刷新日志
            </Button>
          </>
        }
      />

      {/* Filter Bar */}
      <Panel className="flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="border-border-light bg-surface-secondary inline-flex rounded-lg border p-0.5">
            {(
              [
                ['all', '全部来源'],
                ['chat', '对话消耗'],
                ['billing', '财务与生图'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setSource(k);
                  setLogPage(1);
                }}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  source === k
                    ? 'bg-surface-primary text-text-primary shadow-xs'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
            <Input
              value={logQuery}
              onChange={(e) => {
                setLogQuery(e.target.value);
                setLogPage(1);
              }}
              placeholder="搜索模型 / 用户 ID / 备注..."
              className="h-8 w-52 pl-8 text-xs"
            />
          </div>
          <Dropdown
            value={logType}
            onChange={(val) => {
              setLogType(val);
              setLogPage(1);
            }}
            variant="compact"
            ariaLabel="按流水类型筛选"
            options={[
              { value: 'all', label: '全部类型' },
              { value: 'chat', label: '对话扣费' },
              { value: 'hold', label: '生图预扣' },
              { value: 'settle', label: '生图结算' },
              { value: 'refund', label: '退款' },
              { value: 'redeem', label: '卡密兑换' },
              { value: 'purchase', label: '在线充值' },
              { value: 'grant', label: '系统赠送' },
            ]}
          />
        </div>

        <div className="border-border-light bg-surface-secondary/50 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-1.5 text-xs tabular-nums">
          <span>
            总记录 <strong className="text-text-primary font-semibold">{totalLogs.toLocaleString()}</strong>
          </span>
          <span className="text-border-medium">|</span>
          <span>
            本页消耗 <strong className="text-status-error font-semibold">-{pageStats.spent.toLocaleString()}</strong>
          </span>
          <span className="text-border-medium">|</span>
          <span>
            本页入账 <strong className="text-status-success font-semibold">+{pageStats.credited.toLocaleString()}</strong>
          </span>
        </div>
      </Panel>

      {/* Main Ledger Table */}
      <Panel className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className={TABLE_HEAD_CLS}>
              <tr>
                <th className="px-4 py-3">时间 / 类型</th>
                <th className="px-4 py-3">用户</th>
                <th className="px-4 py-3">模型 / Tokens</th>
                <th className="px-4 py-3">详情 / 备注</th>
                <th className="px-4 py-3">积分变动</th>
                <th className="px-4 py-3">账后余额</th>
              </tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {logs.map((l, idx) => {
                const meta = LOG_META[l.type] || { label: l.type, tone: 'neutral' as StatusTone };
                const userLabel = l.userEmail || l.userName || l.userId;
                const initial = String(userLabel || 'U').slice(0, 1).toUpperCase();
                return (
                  <tr key={idx} className="hover:bg-surface-hover transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="text-text-secondary text-[11px] tabular-nums">{fmtDate(l.createdAt)}</div>
                      <div className="mt-1">
                        <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${avatarTone(String(userLabel))}`}
                        >
                          {initial}
                        </span>
                        <div className="min-w-0">
                          <div className="text-text-primary max-w-[180px] truncate font-medium">{userLabel}</div>
                          {l.userGroup && <span className="text-text-muted text-[10px]">{l.userGroup}</span>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {l.model ? (
                        <div>
                          <span className="bg-surface-secondary text-text-primary rounded px-1.5 py-0.5 font-mono text-[11px]">
                            {l.model}
                          </span>
                          {l.tokens != null && (
                            <div className="text-text-muted mt-0.5 text-[10px] tabular-nums">
                              {Number(l.tokens).toLocaleString()} tokens
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-text-muted">-</span>
                      )}
                    </td>
                    <td className="max-w-md px-4 py-3">
                      <div className="text-text-primary truncate font-medium">{l.note || '-'}</div>
                      {l.refId && <div className="text-text-muted mt-0.5 font-mono text-[10px]">REF: {l.refId}</div>}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <StatusPill tone={l.delta >= 0 ? 'success' : 'error'}>
                        {l.delta >= 0 ? `+${Number(l.delta).toLocaleString()}` : Number(l.delta).toLocaleString()}
                      </StatusPill>
                    </td>
                    <td className="text-text-secondary px-4 py-3 tabular-nums">
                      {l.balanceAfter != null ? Number(l.balanceAfter).toLocaleString() : '-'}
                    </td>
                  </tr>
                );
              })}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <EmptyState icon={Activity} title="暂无符合条件的流水记录" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar page={logPage} totalPages={logTotalPages} total={totalLogs} onPageChange={setLogPage} />
      </Panel>

      {/* Image Task Monitor */}
      <Panel className="overflow-hidden p-0">
        <div className="border-border-light flex items-center justify-between border-b px-4 py-3">
          <span className="text-text-primary text-sm font-semibold">AI 生图任务实时监控</span>
          <span className="text-text-secondary text-[11px]">最近 {tasks.length} 条任务</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className={TABLE_HEAD_CLS}>
              <tr>
                <th className="px-4 py-2.5">任务 ID</th>
                <th className="px-4 py-2.5">模型 / 规格</th>
                <th className="px-4 py-2.5">Prompt</th>
                <th className="px-4 py-2.5">状态</th>
                <th className="px-4 py-2.5 text-end">操作</th>
              </tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {tasks.map((t) => (
                <tr key={t.taskId} className="hover:bg-surface-hover transition-colors">
                  <td className="px-4 py-2.5 font-mono text-[11px]">{t.taskId}</td>
                  <td className="px-4 py-2.5">
                    <StatusPill tone="info">{t.modelId}</StatusPill>
                    <span className="text-text-secondary ml-1.5 text-[11px]">{t.size}</span>
                  </td>
                  <td className="max-w-sm truncate px-4 py-2.5">{t.prompt}</td>
                  <td className="px-4 py-2.5">
                    <StatusPill
                      tone={t.status === 'completed' ? 'success' : t.status === 'processing' ? 'info' : 'error'}
                      dot
                    >
                      {t.status}
                    </StatusPill>
                  </td>
                  <td className="px-4 py-2.5 text-end">
                    {t.status === 'processing' && (
                      <Button size="xs" variant="destructive-soft" onClick={() => setRefundTaskId(t.taskId)}>
                        强制退款
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {tasks.length === 0 && (
                <tr>
                  <td colSpan={5}>
                    <EmptyState icon={ImageIcon} title="暂无生图任务" className="py-8" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <ConfirmDialog
        open={Boolean(refundTaskId)}
        destructive
        title="强制退款并标记任务失败"
        description={`确认取消任务 ${refundTaskId} 并将预扣积分退还给用户？`}
        confirmLabel="确认退款"
        onConfirm={async () => {
          if (!refundTaskId) return;
          await api(`/billing/admin/image-tasks/${encodeURIComponent(refundTaskId)}/refund`, { method: 'POST' });
          notify('已强制退款');
          setRefundTaskId(null);
          load();
        }}
        onCancel={() => setRefundTaskId(null)}
      />
    </div>
  );
}

export function SettingsTab({ api, notify }: AdminTabProps) {
  const [siteName, setSiteName] = useState('Banchat');
  const [announcement, setAnnouncement] = useState('');
  const [imageUpstreamUrl, setImageUpstreamUrl] = useState('');
  const [imageUpstreamKey, setImageUpstreamKey] = useState('');
  const [imageKeyMasked, setImageKeyMasked] = useState('');
  const [blockedTerms, setBlockedTerms] = useState<string[]>([]);
  const [newTerm, setNewTerm] = useState('');
  const [landingPrompts, setLandingPrompts] = useState<string[]>([]);
  const [imageTemplates, setImageTemplates] = useState<{ label: string; prompt: string }[]>([]);

  const [epayUrl, setEpayUrl] = useState('');
  const [epayPid, setEpayPid] = useState('');
  const [epayKey, setEpayKey] = useState('');
  const [epayKeyMasked, setEpayKeyMasked] = useState('');
  const [newUserCredits, setNewUserCredits] = useState('20000');
  const [referralBonusCredits, setReferralBonusCredits] = useState('500');
  const [referralCommissionPct, setReferralCommissionPct] = useState('10');
  const [allowRegistration, setAllowRegistration] = useState(false);
  const [requireInviteCode, setRequireInviteCode] = useState(true);
  const [premiumModelsText, setPremiumModelsText] = useState('');
  const [requireEmailCode, setRequireEmailCode] = useState(false);
  const [allowedEmailDomains, setAllowedEmailDomains] = useState<string[]>([]);
  const [newDomain, setNewDomain] = useState('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('465');
  const [smtpSecure, setSmtpSecure] = useState(true);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [smtpPassMasked, setSmtpPassMasked] = useState('');
  const [smtpFrom, setSmtpFrom] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api('/billing/admin/settings')
      .then(({ settings }) => {
        const s = settings || {};
        setSiteName(s.siteName || 'Banchat');
        setAnnouncement(s.announcement || '');
        setImageUpstreamUrl(s.imageUpstreamUrl || '');
        setImageUpstreamKey('');
        setImageKeyMasked(s.imageUpstreamKeyMasked || '');
        setBlockedTerms(Array.isArray(s.blockedTerms) ? s.blockedTerms : []);
        setLandingPrompts(Array.isArray(s.landingPrompts) ? s.landingPrompts : []);
        setImageTemplates(Array.isArray(s.imageTemplates) ? s.imageTemplates : []);
        setEpayUrl(s.epayUrl || '');
        setEpayPid(s.epayPid || '');
        setEpayKey('');
        setEpayKeyMasked(s.epayKeyMasked || '');
        setNewUserCredits(String(s.newUserCredits ?? 20000));
        setReferralBonusCredits(String(s.referralBonusCredits ?? 500));
        setReferralCommissionPct(String(Math.round(Number(s.referralCommissionRate ?? 0) * 100)));
        setAllowRegistration(Boolean(s.allowRegistration));
        setRequireInviteCode(s.requireInviteCode !== false);
        const pm = s.premiumModels;
        setPremiumModelsText(pm && typeof pm === 'object' && Object.keys(pm).length > 0 ? JSON.stringify(pm, null, 2) : '');
        setRequireEmailCode(Boolean(s.requireEmailCode));
        setAllowedEmailDomains(Array.isArray(s.allowedEmailDomains) ? s.allowedEmailDomains : []);
        setSmtpHost(s.smtp?.host || '');
        setSmtpPort(String(s.smtp?.port ?? 465));
        setSmtpSecure(s.smtp?.secure !== false);
        setSmtpUser(s.smtp?.user || '');
        setSmtpPass('');
        setSmtpPassMasked(s.smtp?.passMasked || '');
        setSmtpFrom(s.smtp?.from || '');
      })
      .catch((e) => notify(e.message, true));
  }, [api, notify]);

  const addBlockedTerm = () => {
    const t = newTerm.trim();
    if (!t || blockedTerms.includes(t)) return;
    setBlockedTerms([...blockedTerms, t]);
    setNewTerm('');
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, any> = {
        siteName,
        announcement,
        imageUpstreamUrl,
        blockedTerms,
        landingPrompts: landingPrompts.map((s) => s.trim()).filter(Boolean),
        imageTemplates: imageTemplates
          .map((t) => ({ label: t.label.trim(), prompt: t.prompt.trim() }))
          .filter((t) => t.label && t.prompt),
        epayUrl,
        epayPid,
        newUserCredits: Number(newUserCredits),
        referralBonusCredits: Number(referralBonusCredits),
        referralCommissionRate: Math.min(0.5, Math.max(0, Number(referralCommissionPct) / 100)),
        allowRegistration,
        requireInviteCode,
      };
      if (imageUpstreamKey.trim()) payload.imageUpstreamKey = imageUpstreamKey.trim();
      if (epayKey.trim()) payload.epayKey = epayKey.trim();
      // Membership gating: validate JSON client-side so admins get an inline error.
      const pmText = premiumModelsText.trim();
      if (pmText) {
        try {
          payload.premiumModels = JSON.parse(pmText);
        } catch {
          notify('会员专属模型配置不是合法 JSON，未保存该项', true);
        }
      } else {
        payload.premiumModels = {};
      }
      payload.smtp = {
        host: smtpHost.trim(),
        port: Number(smtpPort) || 465,
        secure: smtpSecure,
        user: smtpUser.trim(),
        from: smtpFrom.trim(),
        ...(smtpPass.trim() ? { pass: smtpPass.trim() } : {}),
      };
      payload.requireEmailCode = requireEmailCode;
      payload.allowedEmailDomains = allowedEmailDomains.map((d) => d.trim()).filter(Boolean);

      const res = await api('/billing/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setImageUpstreamKey('');
      setEpayKey('');
      if (res.settings) {
        setImageKeyMasked(res.settings.imageUpstreamKeyMasked || '');
        setEpayKeyMasked(res.settings.epayKeyMasked || '');
        setSmtpPassMasked(res.settings.smtp?.passMasked || '');
      }
      notify('系统设置已保存');
    } catch (err: any) {
      notify(err.message, true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} autoComplete="off" className="space-y-5">
      <PageHeader
        title="系统与商业化设置"
        description="密钥采取服务端脱敏存储；运营模板、返佣比例与风控开关保存后实时生效"
        actions={
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? '保存中...' : '保存全部设置'}
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Left: Site Ops & Content */}
        <Panel className="space-y-4">
          <div className="border-border-light border-b pb-2.5">
            <h3 className="text-text-primary text-sm font-semibold">站点公告与内容配置</h3>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-text-secondary mb-1 block text-xs">站点名称</label>
              <Input value={siteName} onChange={(e) => setSiteName(e.target.value)} />
            </div>
          </div>

          <div className="border-border-light bg-surface-secondary text-text-secondary rounded-lg border p-3 text-xs leading-relaxed">
            对话和生图的上游统一在 <strong className="text-text-primary">渠道管理</strong> 中配置，
            支持添加多个渠道，按优先级和权重分流，失败自动切换下一个渠道。这里不再需要单独填写上游地址。
          </div>

          <div>
            <label className="text-text-secondary mb-1 block text-xs">站点顶部公告</label>
            <Textarea
              rows={2}
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              placeholder="例如：欢迎使用 Banchat AI，新用户赠送 20,000 积分"
            />
          </div>

          {/* Blocked Terms Chips */}
          <div>
            <label className="text-text-secondary mb-1.5 block text-xs">生图违禁词过滤</label>
            <div className="flex gap-2">
              <Input
                value={newTerm}
                onChange={(e) => setNewTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addBlockedTerm();
                  }
                }}
                placeholder="输入敏感词后点击添加..."
                className="h-8 flex-1 text-xs"
              />
              <Button type="button" size="sm" variant="outline" onClick={addBlockedTerm}>
                添加
              </Button>
            </div>
            {blockedTerms.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {blockedTerms.map((term) => (
                  <Tag
                    key={term}
                    label={term}
                    variant="neutral"
                    onRemove={() => setBlockedTerms(blockedTerms.filter((t) => t !== term))}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Visual Landing Prompts Editor */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-text-secondary text-xs">对话首页推荐提问词（最多 8 条）</label>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={landingPrompts.length >= 8}
                onClick={() => setLandingPrompts([...landingPrompts, ''])}
              >
                <Plus className="size-3" />
                新增一条
              </Button>
            </div>
            <div className="space-y-2">
              {landingPrompts.map((prompt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Input
                    value={prompt}
                    onChange={(e) => {
                      const next = [...landingPrompts];
                      next[idx] = e.target.value;
                      setLandingPrompts(next);
                    }}
                    placeholder="输入推荐提问词..."
                    className="h-8 flex-1 text-xs"
                  />
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="destructive-soft"
                    onClick={() => setLandingPrompts(landingPrompts.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
              {landingPrompts.length === 0 && (
                <p className="text-text-muted text-[11px]">留空将使用系统默认推荐词</p>
              )}
            </div>
          </div>

          {/* Visual Image Templates Editor */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-text-secondary text-xs">生图灵感模板（最多 12 条）</label>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={imageTemplates.length >= 12}
                onClick={() => setImageTemplates([...imageTemplates, { label: '', prompt: '' }])}
              >
                <Plus className="size-3" />
                新增模板
              </Button>
            </div>
            <div className="space-y-2">
              {imageTemplates.map((tpl, idx) => (
                <div key={idx} className="border-border-light bg-surface-secondary/40 flex items-center gap-2 rounded-lg border p-2">
                  <Input
                    value={tpl.label}
                    onChange={(e) => {
                      const next = [...imageTemplates];
                      next[idx] = { ...next[idx], label: e.target.value };
                      setImageTemplates(next);
                    }}
                    placeholder="标签（如 电商白底图）"
                    className="h-8 w-32 shrink-0 text-xs"
                  />
                  <Input
                    value={tpl.prompt}
                    onChange={(e) => {
                      const next = [...imageTemplates];
                      next[idx] = { ...next[idx], prompt: e.target.value };
                      setImageTemplates(next);
                    }}
                    placeholder="对应生图 Prompt..."
                    className="h-8 flex-1 text-xs"
                  />
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="destructive-soft"
                    onClick={() => setImageTemplates(imageTemplates.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
              {imageTemplates.length === 0 && (
                <p className="text-text-muted text-[11px]">留空将使用系统默认生图模板</p>
              )}
            </div>
          </div>
        </Panel>

        {/* Right: Payment & Commercial Growth */}
        <Panel className="flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="border-border-light border-b pb-2.5">
              <h3 className="text-text-primary text-sm font-semibold">支付网关（EPay 易支付）与裂变风控</h3>
            </div>

            <div>
              <label className="text-text-secondary mb-1 block text-xs">易支付网关地址</label>
              <Input
                name="cfg_epay_url"
                autoComplete="off"
                value={epayUrl}
                onChange={(e) => setEpayUrl(e.target.value)}
                placeholder="https://pay.example.com"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block text-xs">商户 ID (PID)</label>
                <Input
                  name="cfg_epay_pid"
                  autoComplete="off"
                  value={epayPid}
                  onChange={(e) => setEpayPid(e.target.value)}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block text-xs">
                  商户密钥 {epayKeyMasked ? `（${epayKeyMasked}）` : ''}
                </label>
                <Input
                  name="cfg_epay_key"
                  type="password"
                  autoComplete="new-password"
                  value={epayKey}
                  onChange={(e) => setEpayKey(e.target.value)}
                  placeholder={epayKeyMasked ? '留空保留原密钥' : '输入商户密钥'}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block text-xs">新用户注册赠分</label>
                <Input
                  type="number"
                  min="0"
                  value={newUserCredits}
                  onChange={(e) => setNewUserCredits(e.target.value)}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block text-xs">邀请双方赠分</label>
                <Input
                  type="number"
                  min="0"
                  value={referralBonusCredits}
                  onChange={(e) => setReferralBonusCredits(e.target.value)}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block text-xs">充值返佣比例 (%)</label>
                <Input
                  type="number"
                  min="0"
                  max="50"
                  value={referralCommissionPct}
                  onChange={(e) => setReferralCommissionPct(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="text-text-secondary mb-1 block text-xs">会员专属模型（JSON，模型/目录名 → 允许分组）</label>
              <Textarea
                rows={3}
                variant="code"
                value={premiumModelsText}
                onChange={(e) => setPremiumModelsText(e.target.value)}
                placeholder={'{\n  "dolphin-mixtral-8x22b": ["vip"],\n  "venice-roleplay-uncensored": ["vip", "svip"]\n}'}
              />
              <p className="text-text-muted mt-1 text-[11px]">
                命中「模型 ID 或目录名」的对话请求会校验用户分组（分组到期自动回落 default），未授权返回 403；留空 {} 表示全部开放。
              </p>
            </div>

            <div className="border-border-light bg-surface-secondary/40 space-y-3 rounded-lg border p-4 text-xs">
              <div className="text-text-primary text-sm font-semibold">注册邮箱验证</div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-text-primary font-medium">注册需要邮箱验证码</div>
                  <div className="text-text-secondary text-[11px]">
                    开启后注册表单要求输入 6 位验证码（需先配置下方 SMTP）
                  </div>
                </div>
                <Switch checked={requireEmailCode} onCheckedChange={setRequireEmailCode} aria-label="注册需要邮箱验证码" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-text-secondary mb-1 block">SMTP 服务器</label>
                  <Input value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} placeholder="smtp.exmail.qq.com" />
                </div>
                <div>
                  <label className="text-text-secondary mb-1 block">端口</label>
                  <Input type="number" value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)} placeholder="465" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-text-secondary mb-1 block">SMTP 用户名</label>
                  <Input value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} placeholder="no-reply@yourdomain.com" />
                </div>
                <div>
                  <label className="text-text-secondary mb-1 block">SMTP 密码</label>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    placeholder={smtpPassMasked ? `已保存 ${smtpPassMasked}，留空保留` : 'SMTP 授权密码'}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-text-primary font-medium">SSL/TLS（465 端口开，587 关）</div>
                  <div className="text-text-secondary text-[11px]">587 端口通常使用 STARTTLS，请关闭此开关</div>
                </div>
                <Switch checked={smtpSecure} onCheckedChange={setSmtpSecure} aria-label="SMTP SSL/TLS" />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">发件人地址（From）</label>
                <Input value={smtpFrom} onChange={(e) => setSmtpFrom(e.target.value)} placeholder={`no-reply@yourdomain.com`} />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">邮箱后缀白名单（留空 = 不限制）</label>
                <div className="border-border-light bg-surface-primary flex flex-wrap items-center gap-1.5 rounded-lg border p-2">
                  {allowedEmailDomains.map((d) => (
                    <span
                      key={d}
                      className="bg-surface-secondary text-text-primary inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs"
                    >
                      @{d}
                      <button
                        type="button"
                        onClick={() => setAllowedEmailDomains(allowedEmailDomains.filter((x) => x !== d))}
                        className="text-text-secondary hover:text-status-error"
                        aria-label={`移除 ${d}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <Input
                    value={newDomain}
                    onChange={(e) => setNewDomain(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const d = newDomain.trim().toLowerCase().replace(/^@/, '');
                        if (d && !allowedEmailDomains.includes(d)) {
                          setAllowedEmailDomains([...allowedEmailDomains, d]);
                        }
                        setNewDomain('');
                      }
                    }}
                    placeholder={allowedEmailDomains.length === 0 ? '输入域名后回车，如 qq.com / gmail.com' : '继续添加...'}
                    className="h-7 w-56 border-none bg-transparent shadow-none focus:ring-0"
                  />
                </div>
                <p className="text-text-muted mt-1 text-[11px]">
                  命中白名单（含子域名）的邮箱才能注册和获取验证码；留空表示不限制。
                </p>
              </div>
            </div>

            <div className="border-border-light bg-surface-secondary/40 space-y-3 rounded-lg border p-4 text-xs">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-text-primary font-medium">开放用户注册</div>
                  <div className="text-text-secondary text-[11px]">控制计费中心对外展示的注册开放状态</div>
                </div>
                <Switch
                  checked={allowRegistration}
                  onCheckedChange={setAllowRegistration}
                  aria-label="开放用户注册"
                />
              </div>
              <div className="border-border-light border-t pt-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-text-primary font-medium">强制注册邀请码</div>
                  <div className="text-text-secondary text-[11px]">防止批量恶意注册刷取新客免费积分</div>
                </div>
                <Switch
                  checked={requireInviteCode}
                  onCheckedChange={setRequireInviteCode}
                  aria-label="强制注册邀请码"
                />
              </div>
            </div>
          </div>

          <Button type="submit" disabled={saving} className="w-full">
            {saving ? '保存中...' : '保存全部系统设置'}
          </Button>
        </Panel>
      </div>
    </form>
  );
}
