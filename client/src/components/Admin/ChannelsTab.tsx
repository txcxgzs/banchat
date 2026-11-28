import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Switch,
  Textarea,
} from '@librechat/client';
import {
  Activity,
  Cpu,
  Gauge,
  LayoutGrid,
  List,
  Network,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { cn } from '~/utils';
import { ConfirmDialog, PageHeader, Panel, StatusPill, TABLE_HEAD_CLS } from './types';
import type { AdminTabProps, StatusTone } from './types';

function latencyTone(ch: any): StatusTone {
  if (ch.lastLatencyMs == null) return 'neutral';
  if (!ch.lastTestOk) return 'error';
  if (ch.lastLatencyMs < 1500) return 'success';
  if (ch.lastLatencyMs < 3500) return 'warning';
  return 'error';
}

const TYPE_META: Record<string, { label: string; tone: StatusTone }> = {
  openai: { label: 'OpenAI / NewAPI', tone: 'info' },
  image: { label: '生图专用', tone: 'neutral' },
  flux: { label: 'Flux / BFL', tone: 'warning' },
};

function successRateLabel(ch: any) {
  const reqs = Number(ch.requestCount || 0);
  const errs = Number(ch.errorCount || 0);
  if (reqs <= 0) return '暂无调用';
  const rate = Math.max(0, Math.round(((reqs - errs) / reqs) * 1000) / 10);
  return `${rate}% (${reqs}次)`;
}

export function ChannelsTab({ api, notify }: AdminTabProps) {
  const [channels, setChannels] = useState<any[]>([]);
  const [pricing, setPricing] = useState<any[]>([]);
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  const [testingId, setTestingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [priceModalOpen, setPriceModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'channel'; item: any } | { kind: 'pricing'; model: string } | null>(null);
  const [batchText, setBatchText] = useState('');

  const [form, setForm] = useState({
    id: '',
    name: '',
    type: 'openai',
    baseUrl: '',
    apiKey: '',
    models: '',
    modelMapping: '',
    priority: '10',
    weight: '100',
  });

  const [priceForm, setPriceForm] = useState({
    model: '',
    inputMultiplier: '1',
    outputMultiplier: '1',
    fixedCredits: '0',
    costPer1kInput: '0',
    costPer1kOutput: '0',
  });

  const load = useCallback(async () => {
    try {
      const [c, p] = await Promise.all([api('/billing/admin/channels'), api('/billing/admin/pricing')]);
      setChannels(c.channels || []);
      setPricing(p.pricing || []);
    } catch (e: any) {
      notify(e.message, true);
    }
  }, [api, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredChannels = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return channels.filter((ch) => {
      if (statusFilter === 'enabled' && ch.enabled === false) return false;
      if (statusFilter === 'disabled' && ch.enabled !== false) return false;
      if (typeFilter !== 'all' && (ch.type || 'openai') !== typeFilter) return false;
      if (!q) return true;
      const hay = [ch.name, ch.baseUrl, ...(ch.models || []), ...Object.keys(ch.modelMapping || {})]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [channels, searchText, statusFilter, typeFilter]);

  const openNewChannel = () => {
    setForm({
      id: '',
      name: '',
      type: 'openai',
      baseUrl: '',
      apiKey: '',
      models: '',
      modelMapping: '',
      priority: '10',
      weight: '100',
    });
    setModalOpen(true);
  };

  const openEditChannel = (ch: any) => {
    const mapStr = Object.entries(ch.modelMapping || {})
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');
    setForm({
      id: ch.id,
      name: ch.name,
      type: ch.type || 'openai',
      baseUrl: ch.baseUrl,
      apiKey: '',
      models: (ch.models || []).join(','),
      modelMapping: mapStr,
      priority: String(ch.priority ?? 10),
      weight: String(ch.weight ?? 100),
    });
    setModalOpen(true);
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/billing/admin/channels', {
        method: 'POST',
        body: JSON.stringify({ ...form, priority: Number(form.priority), weight: Number(form.weight) }),
      });
      notify('渠道已保存，路由策略已即时生效');
      setModalOpen(false);
      load();
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const handleBatchImport = async () => {
    const items = batchText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [name, baseUrl, apiKey, models] = line.split('|').map((s) => s.trim());
        return { name, baseUrl, apiKey, models };
      });
    try {
      const res = await api('/billing/admin/channels/batch', {
        method: 'POST',
        body: JSON.stringify({ channels: items }),
      });
      notify(`成功导入 ${res.imported} 个渠道`);
      setBatchText('');
      setBatchOpen(false);
      load();
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const handleTest = async (id: string) => {
    setTestingId(id);
    try {
      const res = await api(`/billing/admin/channels/${encodeURIComponent(id)}/test`, { method: 'POST' });
      notify(res.ok ? `测速成功：${res.latencyMs}ms` : `测速失败：${res.error || res.status}`, !res.ok);
      load();
    } catch (err: any) {
      notify(err.message, true);
    } finally {
      setTestingId(null);
    }
  };

  const toggleEnabled = async (ch: any) => {
    try {
      await api('/billing/admin/channels', {
        method: 'POST',
        body: JSON.stringify({ ...ch, enabled: ch.enabled === false }),
      });
      notify(ch.enabled === false ? '渠道已启用' : '渠道已禁用');
      load();
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.kind === 'channel') {
        await api(`/billing/admin/channels/${encodeURIComponent(deleteTarget.item.id)}`, { method: 'DELETE' });
        notify('渠道已删除');
      } else {
        await api(`/billing/admin/pricing/${encodeURIComponent(deleteTarget.model)}`, { method: 'DELETE' });
        notify('计费规则已删除');
      }
      setDeleteTarget(null);
      load();
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="渠道池与模型计费"
        description="支持优先级分层 + 权重负载均衡、模型别名重定向及上游成本配置"
        actions={
          <>
            <div className="border-border-light bg-surface-secondary inline-flex rounded-lg border p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('card')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  viewMode === 'card'
                    ? 'bg-surface-primary text-text-primary shadow-xs'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                <LayoutGrid className="size-3.5" />
                卡片
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  viewMode === 'table'
                    ? 'bg-surface-primary text-text-primary shadow-xs'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                <List className="size-3.5" />
                列表
              </button>
            </div>
            <Button size="sm" variant="outline" onClick={() => setBatchOpen(true)} className="gap-1.5 text-xs">
              <Upload className="size-3.5" />
              批量导入
            </Button>
            <Button size="sm" onClick={openNewChannel} className="gap-1.5 text-xs">
              <Plus className="size-3.5" />
              新增渠道
            </Button>
          </>
        }
      />

      {/* Filter Bar */}
      <Panel className="flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
            <Input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="按名称、地址或模型筛选..."
              className="h-8 w-56 pl-8 text-xs"
            />
          </div>
          <Dropdown
            value={statusFilter}
            onChange={(val) => setStatusFilter(val as any)}
            variant="compact"
            ariaLabel="筛选渠道状态"
            options={[
              { value: 'all', label: '全部状态' },
              { value: 'enabled', label: '已启用' },
              { value: 'disabled', label: '已禁用' },
            ]}
          />
          <Dropdown
            value={typeFilter}
            onChange={setTypeFilter}
            variant="compact"
            ariaLabel="筛选渠道类型"
            options={[
              { value: 'all', label: '全部类型' },
              { value: 'openai', label: 'OpenAI / NewAPI' },
              { value: 'image', label: '仅生图通道' },
              { value: 'flux', label: 'Flux / BFL' },
            ]}
          />
        </div>
        <div className="text-text-secondary flex items-center gap-3 text-xs tabular-nums">
          <span>
            渠道总数 <strong className="text-text-primary font-semibold">{channels.length}</strong>
          </span>
          <span className="text-border-medium">|</span>
          <span>
            启用中 <strong className="text-status-success font-semibold">{channels.filter((c) => c.enabled !== false).length}</strong>
          </span>
        </div>
      </Panel>

      {/* Channel List */}
      {viewMode === 'card' ? (
        filteredChannels.length === 0 ? (
          <Panel>
            <EmptyState
              icon={Network}
              title="暂无匹配渠道"
              description="点击右上角「新增渠道」接入 OpenAI / NewAPI 兼容上游"
              action={
                <Button size="sm" onClick={openNewChannel}>
                  新增渠道
                </Button>
              }
            />
          </Panel>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredChannels.map((ch, idx) => {
              const typeMeta = TYPE_META[ch.type || 'openai'] || TYPE_META.openai;
              const redirectKeys = Object.keys(ch.modelMapping || {});
              const boundList = redirectKeys.length > 0 ? redirectKeys : ch.models || [];
              return (
                <Panel key={ch.id} className="flex flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="bg-surface-secondary text-text-primary flex size-8 shrink-0 items-center justify-center rounded-lg">
                          <Cpu className="size-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-text-tertiary font-mono text-[11px]">#{idx + 1}</span>
                            <span className="text-text-primary truncate text-sm font-semibold">{ch.name}</span>
                          </div>
                          <div className="text-text-secondary truncate font-mono text-[11px]">{ch.baseUrl}</div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          title="测速"
                          disabled={testingId === ch.id}
                          onClick={() => handleTest(ch.id)}
                        >
                          <Gauge className={cn('size-3.5', testingId === ch.id && 'animate-spin')} />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          title="编辑"
                          onClick={() => openEditChannel(ch)}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="destructive-soft"
                          title="删除"
                          onClick={() => setDeleteTarget({ kind: 'channel', item: ch })}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="border-border-light bg-surface-secondary/50 mt-3.5 grid grid-cols-3 gap-2 rounded-lg border px-3 py-2 text-xs">
                      <div>
                        <div className="text-text-muted text-[10px]">优先级 / 权重</div>
                        <div className="text-text-primary mt-0.5 font-semibold tabular-nums">
                          P{ch.priority ?? 10} · W{ch.weight ?? 100}
                        </div>
                      </div>
                      <div>
                        <div className="text-text-muted text-[10px]">请求成功率</div>
                        <div className="text-text-primary mt-0.5 font-medium tabular-nums">
                          {successRateLabel(ch)}
                        </div>
                      </div>
                      <div>
                        <div className="text-text-muted text-[10px]">响应测速</div>
                        <div className="mt-0.5">
                          <StatusPill tone={latencyTone(ch)}>
                            {ch.lastLatencyMs == null ? '未测试' : ch.lastTestOk ? `${ch.lastLatencyMs}ms` : '失败'}
                          </StatusPill>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="border-border-light mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill tone={typeMeta.tone}>{typeMeta.label}</StatusPill>
                      {redirectKeys.length > 0 && (
                        <StatusPill tone="info">重定向 {redirectKeys.length}</StatusPill>
                      )}
                      {boundList.length === 0 ? (
                        <span className="text-text-secondary">自动拉取全部</span>
                      ) : (
                        <span className="bg-surface-secondary text-text-secondary max-w-[140px] truncate rounded px-1.5 py-0.5 font-mono">
                          {boundList.slice(0, 2).join(', ')}
                          {boundList.length > 2 ? ` +${boundList.length - 2}` : ''}
                        </span>
                      )}
                    </div>
                    <Switch
                      checked={ch.enabled !== false}
                      onCheckedChange={() => toggleEnabled(ch)}
                      aria-label={`切换渠道 ${ch.name} 状态`}
                    />
                  </div>
                </Panel>
              );
            })}
          </div>
        )
      ) : (
        <Panel className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className={TABLE_HEAD_CLS}>
                <tr>
                  <th className="px-4 py-3">渠道名称</th>
                  <th className="px-4 py-3">类型 / 上游地址</th>
                  <th className="px-4 py-3">模型 / 重定向</th>
                  <th className="px-4 py-3">优先级 / 权重</th>
                  <th className="px-4 py-3">健康 / 测速</th>
                  <th className="px-4 py-3">启用</th>
                  <th className="px-4 py-3 text-end">操作</th>
                </tr>
              </thead>
              <tbody className="divide-border-light divide-y">
                {filteredChannels.map((ch) => {
                  const meta = TYPE_META[ch.type || 'openai'] || TYPE_META.openai;
                  return (
                    <tr key={ch.id} className="hover:bg-surface-hover transition-colors">
                      <td className="px-4 py-3">
                        <div className="text-text-primary font-semibold">{ch.name}</div>
                        <div className="text-text-secondary font-mono text-[11px]">{ch.apiKeyMasked || '无密钥'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                        <div className="text-text-secondary mt-1 max-w-[240px] truncate font-mono">{ch.baseUrl}</div>
                      </td>
                      <td className="text-text-secondary max-w-[220px] truncate px-4 py-3">
                        {Object.keys(ch.modelMapping || {}).length > 0
                          ? `重定向 ${Object.keys(ch.modelMapping).length}: ${Object.keys(ch.modelMapping).join(', ')}`
                          : ch.models?.length
                            ? ch.models.join(', ')
                            : '自动拉取全部模型'}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        P{ch.priority ?? 10} / W{ch.weight ?? 100}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="flex flex-col items-start gap-1">
                          <StatusPill tone={latencyTone(ch)}>
                            {ch.lastLatencyMs == null ? '-' : ch.lastTestOk ? `${ch.lastLatencyMs}ms` : '失败'}
                          </StatusPill>
                          <span className="text-text-muted text-[10px]">{successRateLabel(ch)}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Switch
                          checked={ch.enabled !== false}
                          onCheckedChange={() => toggleEnabled(ch)}
                          aria-label={`切换渠道 ${ch.name} 状态`}
                        />
                      </td>
                      <td className="px-4 py-3 text-end">
                        <div className="inline-flex gap-1">
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={testingId === ch.id}
                            onClick={() => handleTest(ch.id)}
                          >
                            <Activity className="size-3" />
                            测速
                          </Button>
                          <Button size="icon-sm" variant="ghost" onClick={() => openEditChannel(ch)}>
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="destructive-soft"
                            onClick={() => setDeleteTarget({ kind: 'channel', item: ch })}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredChannels.length === 0 && (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState icon={Network} title="暂无匹配渠道" />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* Model Pricing & Cost Table */}
      <Panel className="overflow-hidden p-0">
        <div className="border-border-light flex items-center justify-between border-b px-5 py-3.5">
          <div>
            <h3 className="text-text-primary text-sm font-semibold">模型倍率与上游成本基线</h3>
            <p className="text-text-secondary text-xs">配置模型输入/输出倍率、单次固定扣费及每千 Token 上游采购成本</p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setPriceForm({
                model: '',
                inputMultiplier: '1',
                outputMultiplier: '1',
                fixedCredits: '0',
                costPer1kInput: '0',
                costPer1kOutput: '0',
              });
              setPriceModalOpen(true);
            }}
            className="gap-1 text-xs"
          >
            <Plus className="size-3.5" />
            添加规则
          </Button>
        </div>
        {pricing.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className={TABLE_HEAD_CLS}>
                <tr>
                  <th className="px-4 py-2.5">模型 ID</th>
                  <th className="px-4 py-2.5">输入倍率</th>
                  <th className="px-4 py-2.5">输出倍率</th>
                  <th className="px-4 py-2.5">固定扣费</th>
                  <th className="px-4 py-2.5">上游成本 (¥/1K)</th>
                  <th className="px-4 py-2.5 text-end">操作</th>
                </tr>
              </thead>
              <tbody className="divide-border-light divide-y">
                {pricing.map((p) => (
                  <tr key={p.model} className="hover:bg-surface-hover transition-colors">
                    <td className="px-4 py-2.5 font-mono font-medium">{p.model}</td>
                    <td className="px-4 py-2.5 tabular-nums">{p.inputMultiplier}x</td>
                    <td className="px-4 py-2.5 tabular-nums">{p.outputMultiplier}x</td>
                    <td className="px-4 py-2.5 tabular-nums">{p.fixedCredits || '-'}</td>
                    <td className="text-text-secondary px-4 py-2.5 tabular-nums">
                      入 ¥{p.costPer1kInput || 0} / 出 ¥{p.costPer1kOutput || 0}
                    </td>
                    <td className="px-4 py-2.5 text-end">
                      <Button
                        size="icon-sm"
                        variant="destructive-soft"
                        onClick={() => setDeleteTarget({ kind: 'pricing', model: p.model })}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={Cpu} title="未配置模型覆盖规则" description="默认按基础积分倍率计费" className="py-8" />
        )}
      </Panel>

      {/* Add/Edit Channel Modal */}
      <OGDialog open={modalOpen} onOpenChange={setModalOpen}>
        <OGDialogContent className="w-11/12 max-w-lg p-5">
          <OGDialogHeader>
            <OGDialogTitle>{form.id ? '编辑上游渠道' : '新增上游渠道'}</OGDialogTitle>
            <OGDialogDescription>配置兼容 OpenAI/NewAPI 的节点地址、密钥与模型路由映射</OGDialogDescription>
          </OGDialogHeader>
          <form onSubmit={handleSaveChannel} autoComplete="off" className="mt-3 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">渠道名称</label>
                <Input
                  name="channel_name"
                  autoComplete="off"
                  required
                  placeholder="例如：主站 NewAPI"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">渠道类型</label>
                <Dropdown
                  value={form.type}
                  onChange={(val) => setForm({ ...form, type: val })}
                  variant="field"
                  ariaLabel="选择渠道类型"
                  options={[
                    { value: 'openai', label: 'OpenAI / NewAPI（对话+生图）' },
                    { value: 'image', label: '仅生图通道' },
                    { value: 'flux', label: 'Flux / BFL' },
                  ]}
                />
              </div>
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">BaseURL（包含 /v1）</label>
              <Input
                name="channel_base_url"
                autoComplete="off"
                required
                placeholder="https://your-newapi/v1"
                value={form.baseUrl}
                onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
              />
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">API Key</label>
              <Input
                name="channel_api_key"
                type="password"
                autoComplete="new-password"
                placeholder={form.id ? '留空保留原密钥，或输入新密钥覆盖' : 'sk-...'}
                value={form.apiKey}
                onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              />
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">绑定模型（英文逗号分隔；留空自动拉取全部）</label>
              <Input
                name="channel_models"
                autoComplete="off"
                placeholder="gpt-4o,claude-3-7-sonnet,flux-pro"
                value={form.models}
                onChange={(e) => setForm({ ...form, models: e.target.value })}
              />
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">模型重定向映射（对外名称=上游真实名，每行一条）</label>
              <Textarea
                rows={3}
                variant="code"
                value={form.modelMapping}
                onChange={(e) => setForm({ ...form, modelMapping: e.target.value })}
                placeholder={'banchat-pro=claude-3-7-sonnet-20250219\nbanchat-fast=gpt-4o-mini'}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">优先级（越高越优先）</label>
                <Input type="number" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">同优先级权重</label>
                <Input type="number" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} />
              </div>
            </div>
            <OGDialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                取消
              </Button>
              <Button type="submit" size="sm">
                保存渠道
              </Button>
            </OGDialogFooter>
          </form>
        </OGDialogContent>
      </OGDialog>

      {/* Batch Import Modal */}
      <OGDialog open={batchOpen} onOpenChange={setBatchOpen}>
        <OGDialogContent className="w-11/12 max-w-lg p-5">
          <OGDialogHeader>
            <OGDialogTitle>批量导入渠道</OGDialogTitle>
            <OGDialogDescription>
              每行一条，用竖线分隔：名称 | BaseURL | API Key | 模型(可选)
            </OGDialogDescription>
          </OGDialogHeader>
          <div className="mt-3 space-y-3 text-xs">
            <Textarea
              rows={6}
              variant="code"
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              placeholder="NewAPI主节点 | https://api.example.com/v1 | sk-xxx | gpt-4o,flux-pro"
            />
            <OGDialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setBatchOpen(false)}>
                取消
              </Button>
              <Button type="button" size="sm" onClick={handleBatchImport}>
                开始导入
              </Button>
            </OGDialogFooter>
          </div>
        </OGDialogContent>
      </OGDialog>

      {/* Pricing Modal */}
      <OGDialog open={priceModalOpen} onOpenChange={setPriceModalOpen}>
        <OGDialogContent className="w-11/12 max-w-md p-5">
          <OGDialogHeader>
            <OGDialogTitle>设置模型倍率与成本</OGDialogTitle>
          </OGDialogHeader>
          <div className="mt-3 space-y-3 text-xs">
            <div>
              <label className="text-text-secondary mb-1 block">模型 ID</label>
              <Input
                placeholder="如 gpt-4o"
                value={priceForm.model}
                onChange={(e) => setPriceForm({ ...priceForm, model: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-text-secondary mb-1 block">输入倍率</label>
                <Input
                  type="number"
                  step="0.1"
                  value={priceForm.inputMultiplier}
                  onChange={(e) => setPriceForm({ ...priceForm, inputMultiplier: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">输出倍率</label>
                <Input
                  type="number"
                  step="0.1"
                  value={priceForm.outputMultiplier}
                  onChange={(e) => setPriceForm({ ...priceForm, outputMultiplier: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-text-secondary mb-1 block">输入成本 (¥/1K Token)</label>
                <Input
                  type="number"
                  step="0.001"
                  value={priceForm.costPer1kInput}
                  onChange={(e) => setPriceForm({ ...priceForm, costPer1kInput: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">输出成本 (¥/1K Token)</label>
                <Input
                  type="number"
                  step="0.001"
                  value={priceForm.costPer1kOutput}
                  onChange={(e) => setPriceForm({ ...priceForm, costPer1kOutput: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">固定扣费（可选，0 = 按 Token 计费）</label>
              <Input
                type="number"
                value={priceForm.fixedCredits}
                onChange={(e) => setPriceForm({ ...priceForm, fixedCredits: e.target.value })}
              />
            </div>
            <OGDialogFooter className="pt-2">
              <Button variant="outline" size="sm" onClick={() => setPriceModalOpen(false)}>
                取消
              </Button>
              <Button
                size="sm"
                onClick={async () => {
                  try {
                    await api('/billing/admin/pricing', {
                      method: 'POST',
                      body: JSON.stringify({
                        model: priceForm.model,
                        inputMultiplier: Number(priceForm.inputMultiplier),
                        outputMultiplier: Number(priceForm.outputMultiplier),
                        fixedCredits: Number(priceForm.fixedCredits),
                        costPer1kInput: Number(priceForm.costPer1kInput),
                        costPer1kOutput: Number(priceForm.costPer1kOutput),
                      }),
                    });
                    notify('模型规则已保存');
                    setPriceModalOpen(false);
                    load();
                  } catch (e: any) {
                    notify(e.message, true);
                  }
                }}
              >
                保存
              </Button>
            </OGDialogFooter>
          </div>
        </OGDialogContent>
      </OGDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        destructive
        title={deleteTarget?.kind === 'channel' ? '删除上游渠道' : '删除模型计费规则'}
        description={
          deleteTarget?.kind === 'channel'
            ? `确认删除渠道「${deleteTarget.item.name}」？删除后该节点将立即停止服务。`
            : `确认移除模型「${deleteTarget?.model}」的倍率配置？`
        }
        confirmLabel="确认删除"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
