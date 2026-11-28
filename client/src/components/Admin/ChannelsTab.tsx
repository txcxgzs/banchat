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
  Spinner,
  Switch,
  Textarea,
} from '@librechat/client';
import {
  Activity,
  Copy,
  Cpu,
  Download,
  Gauge,
  LayoutGrid,
  List,
  MessageSquare,
  MoveRight,
  Network,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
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
  venice: { label: 'Venice AI', tone: 'warning' },
  image: { label: '生图专用', tone: 'neutral' },
  flux: { label: 'Flux / BFL', tone: 'warning' },
};

const TYPE_OPTIONS = [
  { value: 'openai', label: 'OpenAI / NewAPI（对话+生图）' },
  { value: 'venice', label: 'Venice AI（对话+无审查生图）' },
  { value: 'image', label: '仅生图通道' },
  { value: 'flux', label: 'Flux / BFL' },
];

const VENICE_BASE_URL = 'https://api.venice.ai/api/v1';

function successRateLabel(ch: any) {
  const reqs = Number(ch.requestCount || 0);
  const errs = Number(ch.errorCount || 0);
  if (reqs <= 0) return '暂无调用';
  const rate = Math.max(0, Math.round(((reqs - errs) / reqs) * 1000) / 10);
  return `${rate}% (${reqs}次)`;
}

type MappingRow = { from: string; to: string };

type ChannelForm = {
  id: string;
  name: string;
  type: string;
  baseUrl: string;
  apiKey: string;
  models: string;
  extraParams: string;
  priority: string;
  weight: string;
};

type DeleteTarget =
  | { kind: 'channel'; item: any }
  | { kind: 'pricing'; model: string }
  | { kind: 'batch'; ids: string[] };

const EMPTY_FORM: ChannelForm = {
  id: '',
  name: '',
  type: 'openai',
  baseUrl: '',
  apiKey: '',
  models: '',
  extraParams: '',
  priority: '10',
  weight: '100',
};

function rowsFromMapping(mapping: any): MappingRow[] {
  const entries = Object.entries(mapping || {});
  if (entries.length === 0) return [{ from: '', to: '' }];
  return entries.map(([from, to]) => ({ from, to: String(to) }));
}

function mappingStringFromRows(rows: MappingRow[]): string {
  return rows
    .filter((r) => r.from.trim() && r.to.trim())
    .map((r) => `${r.from.trim()}=${r.to.trim()}`)
    .join('\n');
}

function extraParamsFromChannel(ch: any): string {
  const extra = ch?.extraParams;
  if (!extra || typeof extra !== 'object' || Object.keys(extra).length === 0) return '';
  try {
    return JSON.stringify(extra, null, 0);
  } catch {
    return '';
  }
}

function splitModelsList(models: string): string[] {
  return models
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function ChannelsTab({ api, notify }: AdminTabProps) {
  const [channels, setChannels] = useState<any[]>([]);
  const [pricing, setPricing] = useState<any[]>([]);
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  const [testingId, setTestingId] = useState<string | null>(null);
  const [batchTesting, setBatchTesting] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [priceModalOpen, setPriceModalOpen] = useState(false);
  const [batchPricingOpen, setBatchPricingOpen] = useState(false);
  const [batchPricingText, setBatchPricingText] = useState('');
  const [batchPricingBusy, setBatchPricingBusy] = useState(false);
  const [fromChannelOpen, setFromChannelOpen] = useState(false);
  const [fromChannelId, setFromChannelId] = useState('');
  const [fromChannelIn, setFromChannelIn] = useState('0.002');
  const [fromChannelOut, setFromChannelOut] = useState('0.002');
  const [fromChannelBusy, setFromChannelBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [batchText, setBatchText] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [form, setForm] = useState<ChannelForm>(EMPTY_FORM);
  const [mappingRows, setMappingRows] = useState<MappingRow[]>([{ from: '', to: '' }]);
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);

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
    setForm(EMPTY_FORM);
    setMappingRows([{ from: '', to: '' }]);
    setFetchedModels([]);
    setModalOpen(true);
  };

  const openEditChannel = (ch: any) => {
    setForm({
      id: ch.id,
      name: ch.name,
      type: ch.type || 'openai',
      baseUrl: ch.baseUrl,
      apiKey: '',
      models: (ch.models || []).join(','),
      extraParams: extraParamsFromChannel(ch),
      priority: String(ch.priority ?? 10),
      weight: String(ch.weight ?? 100),
    });
    setMappingRows(rowsFromMapping(ch.modelMapping));
    setFetchedModels([]);
    setModalOpen(true);
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/billing/admin/channels', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          models: splitModelsList(form.models),
          modelMapping: mappingStringFromRows(mappingRows),
          extraParams: form.extraParams.trim(),
          priority: Number(form.priority),
          weight: Number(form.weight),
        }),
      });
      notify('渠道已保存，路由策略已即时生效');
      setModalOpen(false);
      load();
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const handleFetchUpstreamModels = async () => {
    if (!form.baseUrl.trim()) {
      notify('请先填写 BaseURL', true);
      return;
    }
    setFetchingModels(true);
    try {
      const res = await api('/billing/admin/channels/upstream-models', {
        method: 'POST',
        body: JSON.stringify({
          baseUrl: form.baseUrl,
          apiKey: form.apiKey,
          channelId: form.id || undefined,
        }),
      });
      const list = res.models || [];
      if (!list.length) {
        notify('上游未返回任何文本模型', true);
      }
      setFetchedModels(list);
    } catch (err: any) {
      notify(`拉取失败：${err.message}`, true);
    } finally {
      setFetchingModels(false);
    }
  };

  const toggleModelInForm = (model: string) => {
    const current = splitModelsList(form.models);
    const next = current.includes(model)
      ? current.filter((m) => m !== model)
      : [...current, model];
    setForm({ ...form, models: next.join(',') });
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

  const handleChatTest = async (id: string) => {
    setTestingId(id);
    try {
      const res = await api(`/billing/admin/channels/${encodeURIComponent(id)}/chat-test`, {
        method: 'POST',
      });
      if (res.ok) {
        notify(`对话测试通过 · ${res.model} · ${res.latencyMs}ms${res.sample ? `：「${res.sample.slice(0, 24)}」` : ''}`);
      } else {
        notify(`对话测试失败：${res.error || '未知错误'}`, true);
      }
      load();
    } catch (err: any) {
      notify(err.message, true);
    } finally {
      setTestingId(null);
    }
  };

  const handleTestAll = async () => {
    const targets = channels.filter((c) => c.enabled !== false);
    if (!targets.length) {
      notify('没有启用中的渠道', true);
      return;
    }
    setBatchTesting(true);
    let okCount = 0;
    try {
      for (const ch of targets) {
        setTestingId(ch.id);
        try {
          const res = await api(`/billing/admin/channels/${encodeURIComponent(ch.id)}/chat-test`, {
            method: 'POST',
          });
          if (res.ok) okCount += 1;
        } catch {
          /* keep probing the rest */
        }
      }
      notify(`批量测试完成：${okCount}/${targets.length} 个渠道对话通过`, okCount < targets.length);
      load();
    } finally {
      setBatchTesting(false);
      setTestingId(null);
    }
  };

  const handleClone = async (ch: any) => {
    try {
      await api('/billing/admin/channels', {
        method: 'POST',
        body: JSON.stringify({
          id: '',
          name: `${ch.name} 副本`,
          type: ch.type || 'openai',
          baseUrl: ch.baseUrl,
          apiKey: '',
          models: ch.models || [],
          modelMapping: ch.modelMapping || {},
          extraParams: extraParamsFromChannel(ch),
          priority: ch.priority ?? 10,
          weight: ch.weight ?? 100,
          enabled: ch.enabled !== false,
          cloneOf: ch.id,
        }),
      });
      notify('渠道已复制，密钥沿用原渠道');
      load();
    } catch (err: any) {
      notify(err.message, true);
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

  // --- Batch selection ---
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      const allSelected = filteredChannels.every((c) => prev.has(c.id));
      if (allSelected) {
        return new Set();
      }
      return new Set(filteredChannels.map((c) => c.id));
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const selectedChannels = useMemo(
    () => channels.filter((c) => selectedIds.has(c.id)),
    [channels, selectedIds],
  );

  const batchSetEnabled = async (enabled: boolean) => {
    const results = await Promise.allSettled(
      selectedChannels.map((ch) =>
        api('/billing/admin/channels', {
          method: 'POST',
          body: JSON.stringify({ ...ch, enabled }),
        }),
      ),
    );
    const ok = results.filter((r) => r.status === 'fulfilled').length;
    notify(`已${enabled ? '启用' : '禁用'} ${ok}/${selectedChannels.length} 个渠道`, ok < selectedChannels.length);
    clearSelection();
    load();
  };

  const batchTest = async () => {
    setBatchTesting(true);
    let okCount = 0;
    try {
      for (const ch of selectedChannels) {
        setTestingId(ch.id);
        try {
          const res = await api(`/billing/admin/channels/${encodeURIComponent(ch.id)}/test`, {
            method: 'POST',
          });
          if (res.ok) okCount += 1;
        } catch {
          /* keep probing */
        }
      }
      notify(`批量测速完成：${okCount}/${selectedChannels.length} 个渠道连通`, okCount < selectedChannels.length);
      clearSelection();
      load();
    } finally {
      setBatchTesting(false);
      setTestingId(null);
    }
  };

  /** Paste-import: whole JSON array, or one rule per line "model, in, out[, fixed]". */
  const parseBatchPricing = (text: string): { model: string; inputMultiplier: number; outputMultiplier: number; fixedCredits: number }[] => {
    const trimmed = text.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) throw new Error('JSON 顶层必须是数组');
      return parsed.map((r: any) => ({
        model: String(r.model ?? '').trim(),
        inputMultiplier: Number(r.inputMultiplier),
        outputMultiplier: Number(r.outputMultiplier),
        fixedCredits: Number(r.fixedCredits ?? 0) || 0,
      }));
    }
    return trimmed
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split(/[,|\t]/).map((s) => s.trim());
        return {
          model: parts[0] ?? '',
          inputMultiplier: Number(parts[1]),
          outputMultiplier: Number(parts[2]),
          fixedCredits: Number(parts[3] ?? 0) || 0,
        };
      });
  };

  const handleBatchPricingImport = async () => {
    let rules: ReturnType<typeof parseBatchPricing>;
    try {
      rules = parseBatchPricing(batchPricingText);
    } catch (err: any) {
      notify(`解析失败：${err.message}`, true);
      return;
    }
    const valid = rules.filter((r) => r.model && Number.isFinite(r.inputMultiplier) && Number.isFinite(r.outputMultiplier));
    if (valid.length === 0) {
      notify('没有可导入的规则（检查模型名和倍率）', true);
      return;
    }
    setBatchPricingBusy(true);
    try {
      const res = await api('/billing/admin/pricing/batch', {
        method: 'POST',
        body: JSON.stringify({ rules: valid }),
      });
      const skippedNote = res.skipped?.length ? `，跳过 ${res.skipped.length} 条` : '';
      notify(`批量导入完成：${res.saved} 条${skippedNote}`);
      setBatchPricingText('');
      setBatchPricingOpen(false);
      load();
    } catch (err: any) {
      notify(err.message, true);
    } finally {
      setBatchPricingBusy(false);
    }
  };

  const handleGenerateFromChannel = async () => {
    if (!fromChannelId) {
      notify('请选择渠道', true);
      return;
    }
    const inputMultiplier = Number(fromChannelIn);
    const outputMultiplier = Number(fromChannelOut);
    if (!Number.isFinite(inputMultiplier) || !Number.isFinite(outputMultiplier)) {
      notify('默认倍率必须是数字', true);
      return;
    }
    setFromChannelBusy(true);
    try {
      const res = await api('/billing/admin/pricing/from-channel', {
        method: 'POST',
        body: JSON.stringify({ channelId: fromChannelId, inputMultiplier, outputMultiplier }),
      });
      notify(
        res.createdCount > 0
          ? `已为 ${res.createdCount} 个新模型生成规则（渠道共 ${res.channelModels} 个模型，已有规则的不动）`
          : `渠道的 ${res.channelModels} 个模型都已有规则，无需生成`,
      );
      setFromChannelOpen(false);
      load();
    } catch (err: any) {
      notify(err.message, true);
    } finally {
      setFromChannelBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.kind === 'channel') {
        await api(`/billing/admin/channels/${encodeURIComponent(deleteTarget.item.id)}`, { method: 'DELETE' });
        notify('渠道已删除');
      } else if (deleteTarget.kind === 'batch') {
        const results = await Promise.allSettled(
          deleteTarget.ids.map((id) =>
            api(`/billing/admin/channels/${encodeURIComponent(id)}`, { method: 'DELETE' }),
          ),
        );
        const ok = results.filter((r) => r.status === 'fulfilled').length;
        notify(`已删除 ${ok}/${deleteTarget.ids.length} 个渠道`);
        clearSelection();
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

  // --- One-click image-store import from an image-type channel ---
  const [storeImportTarget, setStoreImportTarget] = useState<any | null>(null);
  const [storeImportCredits, setStoreImportCredits] = useState('20');
  const [storeImportBusy, setStoreImportBusy] = useState(false);

  const handleImportToStore = async () => {
    if (!storeImportTarget) return;
    setStoreImportBusy(true);
    try {
      const fetched = await api('/billing/admin/channels/upstream-models', {
        method: 'POST',
        body: JSON.stringify({ channelId: storeImportTarget.id, kind: 'image' }),
      });
      const models: string[] = fetched.models || [];
      if (models.length === 0) {
        notify('该渠道未返回生图模型', true);
        return;
      }
      const res = await api('/billing/admin/image-models/import', {
        method: 'POST',
        body: JSON.stringify({
          channelId: storeImportTarget.id,
          models,
          baseCredits: Number(storeImportCredits) || 20,
        }),
      });
      const skippedNote = res.skipped?.length ? `，跳过已存在 ${res.skipped.length} 个` : '';
      notify(`已导入 ${res.imported} 个到生图商店${skippedNote}`);
      setStoreImportTarget(null);
    } catch (err: any) {
      notify(err.message, true);
    } finally {
      setStoreImportBusy(false);
    }
  };

  const renderSelectionBox = (id: string) => (
    <input
      type="checkbox"
      checked={selectedIds.has(id)}
      onChange={() => toggleSelect(id)}
      aria-label={`选择渠道 ${id}`}
      className="border-border-medium size-3.5 shrink-0 cursor-pointer rounded"
    />
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="渠道池与模型计费"
        description="支持优先级分层 + 权重负载均衡、模型别名重定向、Venice 无审查上游及成本配置"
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
            <Button
              size="sm"
              variant="outline"
              disabled={batchTesting}
              onClick={handleTestAll}
              className="gap-1.5 text-xs"
            >
              <Activity className={cn('size-3.5', batchTesting && 'animate-pulse')} />
              批量对话测试
            </Button>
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
            options={[{ value: 'all', label: '全部类型' }, ...TYPE_OPTIONS]}
          />
        </div>
        <div className="text-text-secondary flex items-center gap-3 text-xs tabular-nums">
          <span>
            渠道总数 <strong className="text-text-primary font-semibold">{channels.length}</strong>
          </span>
          <span className="text-border-medium">|</span>
          <span>
            启用中{' '}
            <strong className="text-status-success font-semibold">
              {channels.filter((c) => c.enabled !== false).length}
            </strong>
          </span>
        </div>
      </Panel>

      {/* Batch Selection Toolbar */}
      {selectedIds.size > 0 && (
        <Panel className="flex flex-wrap items-center gap-2 border-dashed p-3">
          <span className="text-text-secondary text-xs">已选 {selectedIds.size} 个渠道</span>
          <div className="flex-1" />
          <Button size="xs" variant="outline" disabled={batchTesting} onClick={() => batchSetEnabled(true)}>
            批量启用
          </Button>
          <Button size="xs" variant="outline" disabled={batchTesting} onClick={() => batchSetEnabled(false)}>
            批量禁用
          </Button>
          <Button size="xs" variant="outline" disabled={batchTesting} onClick={batchTest}>
            <Gauge className={cn('size-3', batchTesting && 'animate-spin')} />
            批量测速
          </Button>
          <Button
            size="xs"
            variant="destructive-soft"
            onClick={() => setDeleteTarget({ kind: 'batch', ids: Array.from(selectedIds) })}
          >
            批量删除
          </Button>
          <Button size="xs" variant="ghost" onClick={clearSelection}>
            <X className="size-3" />
            取消选择
          </Button>
        </Panel>
      )}

      {/* Channel List */}
      {viewMode === 'card' ? (
        filteredChannels.length === 0 ? (
          <Panel>
            <EmptyState
              icon={Network}
              title="暂无匹配渠道"
              description="点击右上角「新增渠道」接入 OpenAI / NewAPI / Venice 兼容上游"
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
                        {renderSelectionBox(ch.id)}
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
                          title="测速（/models）"
                          disabled={testingId === ch.id}
                          onClick={() => handleTest(ch.id)}
                        >
                          <Gauge className={cn('size-3.5', testingId === ch.id && 'animate-spin')} />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          title="对话测试（真实补全）"
                          disabled={testingId === ch.id}
                          onClick={() => handleChatTest(ch.id)}
                        >
                          <MessageSquare className={cn('size-3.5', testingId === ch.id && 'animate-pulse')} />
                        </Button>
                        <Button size="icon-sm" variant="ghost" title="复制渠道" onClick={() => handleClone(ch)}>
                          <Copy className="size-3.5" />
                        </Button>
                        {['image', 'venice', 'flux'].includes(ch.type || 'openai') && (
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            title="一键导入生图商店"
                            onClick={() => setStoreImportTarget(ch)}
                          >
                            <Download className="size-3.5" />
                          </Button>
                        )}
                        <Button size="icon-sm" variant="ghost" title="编辑" onClick={() => openEditChannel(ch)}>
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
                      {ch.autoDisabled === true && ch.enabled === false && (
                        <StatusPill tone="error">已熔断 · 每分钟自动探活</StatusPill>
                      )}
                      {ch.consecutiveFailures > 0 && ch.autoDisabled !== true && (
                        <StatusPill tone="warning">连续失败 {ch.consecutiveFailures}/5</StatusPill>
                      )}
                      {redirectKeys.length > 0 && (
                        <StatusPill tone="info">重定向 {redirectKeys.length}</StatusPill>
                      )}
                      {ch.dialect === 'venice' && <StatusPill tone="warning">原生生图</StatusPill>}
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
                  <th className="w-8 px-3 py-3">
                    <input
                      type="checkbox"
                      checked={filteredChannels.length > 0 && filteredChannels.every((c) => selectedIds.has(c.id))}
                      onChange={toggleSelectAll}
                      aria-label="全选渠道"
                      className="border-border-medium size-3.5 cursor-pointer rounded"
                    />
                  </th>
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
                      <td className="px-3 py-3">{renderSelectionBox(ch.id)}</td>
                      <td className="px-4 py-3">
                        <div className="text-text-primary font-semibold">{ch.name}</div>
                        <div className="text-text-secondary font-mono text-[11px]">{ch.apiKeyMasked || '无密钥'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                        {ch.autoDisabled === true && ch.enabled === false && (
                          <StatusPill tone="error">已熔断</StatusPill>
                        )}
                        {ch.consecutiveFailures > 0 && ch.autoDisabled !== true && (
                          <StatusPill tone="warning">失败 {ch.consecutiveFailures}/5</StatusPill>
                        )}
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
                            <Gauge className="size-3" />
                            测速
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={testingId === ch.id}
                            onClick={() => handleChatTest(ch.id)}
                          >
                            <MessageSquare className="size-3" />
                            对话
                          </Button>
                          <Button size="icon-sm" variant="ghost" title="复制渠道" onClick={() => handleClone(ch)}>
                            <Copy className="size-3.5" />
                          </Button>
                          {['image', 'venice', 'flux'].includes(ch.type || 'openai') && (
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              title="一键导入生图商店"
                              onClick={() => setStoreImportTarget(ch)}
                            >
                              <Download className="size-3.5" />
                            </Button>
                          )}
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
                    <td colSpan={8}>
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
            <h3 className="text-text-primary text-sm font-semibold">
              模型倍率与上游成本基线
              {pricing.length > 0 && (
                <span className="text-text-secondary ms-2 text-xs tabular-nums">已配置 {pricing.length} 条</span>
              )}
            </h3>
            <p className="text-text-secondary text-xs">倍率为积分/token（每 1K 扣 2 = 填 0.002）；扣费与展示共用此表</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setFromChannelOpen(true)} className="gap-1 text-xs">
              <Cpu className="size-3.5" />
              从渠道生成
            </Button>
            <Button size="sm" variant="outline" onClick={() => setBatchPricingOpen(true)} className="gap-1 text-xs">
              <Upload className="size-3.5" />
              批量导入
            </Button>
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
        <OGDialogContent className="w-11/12 max-w-xl p-5">
          <OGDialogHeader>
            <OGDialogTitle>{form.id ? '编辑上游渠道' : '新增上游渠道'}</OGDialogTitle>
            <OGDialogDescription>
              配置兼容 OpenAI / NewAPI / Venice 的节点地址、密钥与模型路由映射
            </OGDialogDescription>
          </OGDialogHeader>
          <form onSubmit={handleSaveChannel} autoComplete="off" className="mt-3 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">渠道名称</label>
                <Input
                  name="channel_name"
                  autoComplete="off"
                  required
                  placeholder="例如：Venice 官方"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">渠道类型</label>
                <Dropdown
                  value={form.type}
                  onChange={(val) =>
                    setForm((f) => ({
                      ...f,
                      type: val,
                      baseUrl: f.baseUrl || (val === 'venice' ? VENICE_BASE_URL : f.baseUrl),
                    }))
                  }
                  variant="field"
                  ariaLabel="选择渠道类型"
                  options={TYPE_OPTIONS}
                />
              </div>
            </div>
            {form.type === 'venice' && (
              <div className="border-border-light bg-surface-secondary/50 text-text-secondary rounded-lg border px-3 py-2 leading-relaxed">
                Venice 渠道：对话走 OpenAI 兼容端点；生图走原生
                <code className="text-text-primary mx-1 font-mono">/image/generate</code>
                （默认关闭 safe_mode，支持 negative_prompt / seed / cfg_scale，可在下方扩展参数覆盖）。
                BaseURL 填 <code className="text-text-primary font-mono">{VENICE_BASE_URL}</code>，模型请用「获取模型」按钮拉取后手动勾选（上游会混入生图模型）。
              </div>
            )}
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
              <div className="mb-1 flex items-center justify-between">
                <label className="text-text-secondary block">绑定模型（留空自动拉取全部）</label>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={fetchingModels}
                  onClick={handleFetchUpstreamModels}
                  className="gap-1"
                >
                  <Gauge className={cn('size-3', fetchingModels && 'animate-spin')} />
                  获取模型列表
                </Button>
              </div>
              <Input
                name="channel_models"
                autoComplete="off"
                placeholder="gpt-4o,claude-3-7-sonnet,flux-pro"
                value={form.models}
                onChange={(e) => setForm({ ...form, models: e.target.value })}
              />
              {fetchedModels.length > 0 && (
                <div className="border-border-light bg-surface-secondary/40 mt-1.5 flex max-h-28 flex-wrap gap-1 overflow-y-auto rounded-lg border p-2">
                  {fetchedModels.map((m) => {
                    const bound = splitModelsList(form.models).includes(m);
                    return (
                      <button
                        type="button"
                        key={m}
                        onClick={() => toggleModelInForm(m)}
                        className={cn(
                          'rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors',
                          bound
                            ? 'border-border-medium bg-surface-primary text-text-primary'
                            : 'border-transparent text-text-secondary hover:bg-surface-hover',
                        )}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">模型重定向映射（对外名称 → 上游真实名称）</label>
              <div className="space-y-1.5">
                {mappingRows.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <Input
                      value={row.from}
                      placeholder="对外名称，如 banchat-pro"
                      className="h-8 flex-1 font-mono"
                      onChange={(e) =>
                        setMappingRows((rows) =>
                          rows.map((r, i) => (i === idx ? { ...r, from: e.target.value } : r)),
                        )
                      }
                    />
                    <MoveRight className="text-text-tertiary size-3.5 shrink-0" />
                    <Input
                      value={row.to}
                      placeholder="上游真实名称"
                      className="h-8 flex-1 font-mono"
                      onChange={(e) =>
                        setMappingRows((rows) =>
                          rows.map((r, i) => (i === idx ? { ...r, to: e.target.value } : r)),
                        )
                      }
                    />
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      title="移除此映射"
                      onClick={() =>
                        setMappingRows((rows) =>
                          rows.length > 1 ? rows.filter((_, i) => i !== idx) : [{ from: '', to: '' }],
                        )
                      }
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
              <Button
                type="button"
                size="xs"
                variant="outline"
                className="mt-1.5 gap-1"
                onClick={() => setMappingRows((rows) => [...rows, { from: '', to: '' }])}
              >
                <Plus className="size-3" />
                添加映射
              </Button>
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">上游扩展参数（JSON，可选）</label>
              <Textarea
                rows={2}
                variant="code"
                value={form.extraParams}
                onChange={(e) => setForm({ ...form, extraParams: e.target.value })}
                placeholder={'例如 {"moderation":"low"}，生图请求会合并这些参数'}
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

      {/* Batch Pricing Import Modal */}
      <OGDialog open={batchPricingOpen} onOpenChange={setBatchPricingOpen}>
        <OGDialogContent className="w-11/12 max-w-lg p-5">
          <OGDialogHeader>
            <OGDialogTitle>批量导入定价规则</OGDialogTitle>
            <OGDialogDescription>每行一条：模型, 输入倍率, 输出倍率[, 固定扣费]；倍率为积分/token</OGDialogDescription>
          </OGDialogHeader>
          <div className="mt-3 space-y-3 text-xs">
            <Textarea
              rows={8}
              variant="code"
              value={batchPricingText}
              onChange={(e) => setBatchPricingText(e.target.value)}
              placeholder={'tvx-claude-sonnet, 0.003, 0.015\nvenice-dolphin, 0.002, 0.009, 0\n也支持整段 JSON 数组：[{"model":"...","inputMultiplier":0.003,"outputMultiplier":0.015}]'}
            />
            <OGDialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setBatchPricingOpen(false)}>
                取消
              </Button>
              <Button type="button" size="sm" disabled={batchPricingBusy} onClick={handleBatchPricingImport}>
                {batchPricingBusy ? '导入中...' : '开始导入'}
              </Button>
            </OGDialogFooter>
          </div>
        </OGDialogContent>
      </OGDialog>

      {/* Generate Pricing From Channel Modal */}
      <OGDialog open={fromChannelOpen} onOpenChange={setFromChannelOpen}>
        <OGDialogContent className="w-11/12 max-w-md p-5">
          <OGDialogHeader>
            <OGDialogTitle>从渠道生成定价规则</OGDialogTitle>
            <OGDialogDescription>
              为渠道绑定的模型批量补建默认倍率；已有规则的模型不会被动
            </OGDialogDescription>
          </OGDialogHeader>
          <div className="mt-3 space-y-3 text-xs">
            <div>
              <label className="text-text-secondary mb-1 block">渠道</label>
              <Dropdown
                value={fromChannelId}
                onChange={setFromChannelId}
                variant="field"
                ariaLabel="选择渠道"
                options={[
                  { value: '', label: '选择渠道...' },
                  ...channels.map((c) => ({ value: c.id, label: `${c.name} · ${c.baseUrl.replace(/^https?:\/\//, '').slice(0, 28)}` })),
                ]}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">默认输入倍率（积分/token）</label>
                <Input type="number" step="0.001" value={fromChannelIn} onChange={(e) => setFromChannelIn(e.target.value)} />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">默认输出倍率（积分/token）</label>
                <Input type="number" step="0.001" value={fromChannelOut} onChange={(e) => setFromChannelOut(e.target.value)} />
              </div>
            </div>
            <p className="text-text-muted text-[11px]">
              例：每 1K tokens 扣 2 积分 = 填 0.002。生成后可在表格里逐条微调。
            </p>
            <OGDialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setFromChannelOpen(false)}>
                取消
              </Button>
              <Button type="button" size="sm" disabled={fromChannelBusy} onClick={handleGenerateFromChannel}>
                {fromChannelBusy ? '生成中...' : '生成规则'}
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

      {/* Image-store import dialog */}
      <OGDialog open={Boolean(storeImportTarget)} onOpenChange={(v) => !v && setStoreImportTarget(null)}>
        <OGDialogContent className="w-11/12 max-w-sm p-5">
          <OGDialogHeader>
            <OGDialogTitle>导入生图商店</OGDialogTitle>
            <OGDialogDescription>
              从「{storeImportTarget?.name}」拉取生图模型并按下方单价导入；已存在的模型会自动跳过。
            </OGDialogDescription>
          </OGDialogHeader>
          <div className="mt-3 space-y-3 text-xs">
            <div>
              <label className="text-text-secondary mb-1 block">默认单张积分</label>
              <Input
                type="number"
                min="1"
                value={storeImportCredits}
                onChange={(e) => setStoreImportCredits(e.target.value)}
              />
            </div>
            <OGDialogFooter>
              <Button variant="outline" size="sm" onClick={() => setStoreImportTarget(null)}>
                取消
              </Button>
              <Button size="sm" disabled={storeImportBusy} onClick={handleImportToStore}>
                {storeImportBusy ? <Spinner className="size-4" /> : '拉取并导入'}
              </Button>
            </OGDialogFooter>
          </div>
        </OGDialogContent>
      </OGDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        destructive
        title={
          deleteTarget?.kind === 'channel'
            ? '删除上游渠道'
            : deleteTarget?.kind === 'batch'
              ? `批量删除 ${deleteTarget.ids.length} 个渠道`
              : '删除模型计费规则'
        }
        description={
          deleteTarget?.kind === 'channel'
            ? `确认删除渠道「${deleteTarget.item.name}」？删除后该节点将立即停止服务。`
            : deleteTarget?.kind === 'batch'
              ? '确认批量删除所选渠道？删除后立即停止服务且不可恢复。'
              : `确认移除模型「${deleteTarget?.model}」的倍率配置？`
        }
        confirmLabel="确认删除"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
