import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Input, OGDialog, OGDialogContent, OGDialogHeader, OGDialogTitle } from '@librechat/client';
import {
  Activity,
  Cpu,
  Gauge,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Power,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { BTN_PRIMARY_CLS, CARD_CLS, TABLE_HEAD_CLS } from './types';
import type { AdminTabProps } from './types';

function latencyBadgeClass(ch: any) {
  if (ch.lastLatencyMs == null) return 'text-text-secondary bg-surface-secondary';
  if (!ch.lastTestOk) return 'bg-red-500/10 text-red-600 dark:text-red-400';
  if (ch.lastLatencyMs < 1500) return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400';
  if (ch.lastLatencyMs < 3500) return 'bg-amber-500/10 text-amber-600 dark:text-amber-400';
  return 'bg-red-500/10 text-red-600 dark:text-red-400';
}

const TYPE_LABELS: Record<string, { label: string; badge: string }> = {
  openai: { label: 'OpenAI / NewAPI', badge: 'bg-blue-500/10 text-blue-600 dark:text-blue-400' },
  image: { label: '生图专用通道', badge: 'bg-violet-500/10 text-violet-600 dark:text-violet-400' },
  flux: { label: 'Flux / BFL', badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
};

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
      const hay = [
        ch.name,
        ch.baseUrl,
        ...(ch.models || []),
        ...Object.keys(ch.modelMapping || {}),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [channels, searchText, statusFilter, typeFilter]);

  const openNewChannel = () => {
    setForm({ id: '', name: '', type: 'openai', baseUrl: '', apiKey: '', models: '', modelMapping: '', priority: '10', weight: '100' });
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
      notify('渠道已保存，对话与生图已即时生效');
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
    await api('/billing/admin/channels', { method: 'POST', body: JSON.stringify({ ...ch, enabled: ch.enabled === false }) });
    notify(ch.enabled === false ? '渠道已启用' : '渠道已禁用');
    load();
  };

  const deleteChannel = async (ch: any) => {
    if (!window.confirm(`确认删除渠道 ${ch.name} ?`)) return;
    await api(`/billing/admin/channels/${encodeURIComponent(ch.id)}`, { method: 'DELETE' });
    load();
  };

  return (
    <div className="space-y-5">
      {/* Header & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">渠道管理</h2>
          <p className="text-text-secondary text-xs">接入上游 NewAPI / OpenAI 兼容节点，配置模型重定向与多路优先级</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="border-border-light bg-surface-primary flex rounded-lg border p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('card')}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs transition-colors ${viewMode === 'card' ? 'bg-blue-500/10 font-medium text-blue-600 dark:text-blue-400' : 'text-text-secondary'}`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              卡片
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs transition-colors ${viewMode === 'table' ? 'bg-blue-500/10 font-medium text-blue-600 dark:text-blue-400' : 'text-text-secondary'}`}
            >
              <List className="h-3.5 w-3.5" />
              列表
            </button>
          </div>
          <Button size="sm" variant="outline" onClick={() => setBatchOpen(true)} className="h-8 gap-1.5 rounded-lg text-xs">
            <Upload className="h-3.5 w-3.5" />
            批量导入
          </Button>
          <Button size="sm" onClick={openNewChannel} className={`h-8 gap-1.5 rounded-lg text-xs ${BTN_PRIMARY_CLS}`}>
            <Plus className="h-3.5 w-3.5" />
            新增渠道
          </Button>
        </div>
      </div>

      {/* Filter Bar (NewAPI style pills) */}
      <div className={`${CARD_CLS} flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="text-text-secondary pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
            <Input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="按名称、地址或模型筛选..."
              className="h-8 w-56 rounded-lg pl-8 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="border-border-light bg-surface-primary h-8 rounded-lg border px-2.5 text-xs outline-none"
          >
            <option value="all">全部状态</option>
            <option value="enabled">已启用</option>
            <option value="disabled">已禁用</option>
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="border-border-light bg-surface-primary h-8 rounded-lg border px-2.5 text-xs outline-none"
          >
            <option value="all">全部类型</option>
            <option value="openai">OpenAI / NewAPI</option>
            <option value="image">仅生图通道</option>
            <option value="flux">Flux / BFL</option>
          </select>
        </div>
        <div className="text-text-secondary flex items-center gap-3 text-xs">
          <span>渠道总数 <strong className="text-text-primary">{channels.length}</strong></span>
          <span>·</span>
          <span>启用 <strong className="text-emerald-600 dark:text-emerald-400">{channels.filter((c) => c.enabled !== false).length}</strong></span>
        </div>
      </div>

      {/* Card Grid View (Image 3 aesthetic) */}
      {viewMode === 'card' ? (
        filteredChannels.length === 0 ? (
          <div className={`${CARD_CLS} text-text-secondary py-16 text-center text-xs`}>
            暂无匹配渠道，点击右上角「新增渠道」接入你的 NewAPI 或上游 API
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredChannels.map((ch, idx) => {
              const typeMeta = TYPE_LABELS[ch.type || 'openai'] || TYPE_LABELS.openai;
              const redirectKeys = Object.keys(ch.modelMapping || {});
              const boundList = redirectKeys.length > 0 ? redirectKeys : ch.models || [];
              return (
                <div key={ch.id} className={`${CARD_CLS} flex flex-col justify-between p-4 transition-shadow hover:shadow-md`}>
                  <div>
                    {/* Top row: vendor icon + name + quick action bar */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                          <Cpu className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-text-secondary font-mono text-[11px]">#{idx + 1}</span>
                            <span className="truncate text-sm font-semibold">{ch.name}</span>
                          </div>
                          <div className="text-text-secondary truncate text-[11px]">{ch.baseUrl}</div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          title="测速"
                          disabled={testingId === ch.id}
                          onClick={() => handleTest(ch.id)}
                          className="text-text-secondary hover:bg-surface-hover hover:text-blue-600 rounded-md p-1.5 transition-colors"
                        >
                          <Gauge className={`h-3.5 w-3.5 ${testingId === ch.id ? 'animate-spin text-blue-500' : ''}`} />
                        </button>
                        <button
                          type="button"
                          title="编辑"
                          onClick={() => openEditChannel(ch)}
                          className="text-text-secondary hover:bg-surface-hover hover:text-text-primary rounded-md p-1.5 transition-colors"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title={ch.enabled !== false ? '禁用' : '启用'}
                          onClick={() => toggleEnabled(ch)}
                          className={`hover:bg-surface-hover rounded-md p-1.5 transition-colors ${ch.enabled !== false ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'}`}
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="删除"
                          onClick={() => deleteChannel(ch)}
                          className="text-text-secondary hover:bg-surface-hover rounded-md p-1.5 transition-colors hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Inline metrics grid */}
                    <div className="border-border-light bg-surface-secondary/40 mt-3.5 grid grid-cols-3 gap-2 rounded-lg border px-3 py-2 text-xs">
                      <div>
                        <div className="text-text-secondary text-[10px]">优先级</div>
                        <div className="mt-0.5 font-semibold tabular-nums">{ch.priority ?? 10}</div>
                      </div>
                      <div>
                        <div className="text-text-secondary text-[10px]">权重</div>
                        <div className="mt-0.5 font-semibold tabular-nums">{ch.weight ?? 100}</div>
                      </div>
                      <div>
                        <div className="text-text-secondary text-[10px]">响应测速</div>
                        <div className="mt-0.5">
                          <span className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${latencyBadgeClass(ch)}`}>
                            {ch.lastLatencyMs == null ? '未测试' : ch.lastTestOk ? `${ch.lastLatencyMs}ms` : '失败'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Footer badges */}
                  <div className="border-border-light mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-md px-2 py-0.5 font-medium ${typeMeta.badge}`}>{typeMeta.label}</span>
                      {redirectKeys.length > 0 && (
                        <span className="rounded-md bg-violet-500/10 px-2 py-0.5 font-medium text-violet-600 dark:text-violet-400">
                          重定向 {redirectKeys.length} 模型
                        </span>
                      )}
                      {boundList.length === 0 ? (
                        <span className="text-text-secondary">自动拉取全部</span>
                      ) : (
                        <span className="bg-surface-secondary text-text-secondary max-w-[140px] truncate rounded px-1.5 py-0.5 font-mono">
                          {boundList.slice(0, 2).join(', ')}{boundList.length > 2 ? ` +${boundList.length - 2}` : ''}
                        </span>
                      )}
                    </div>
                    <span className={`inline-flex items-center gap-1 font-medium ${ch.enabled !== false ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${ch.enabled !== false ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                      {ch.enabled !== false ? '运行中' : '已停用'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* Table View */
        <div className={`${CARD_CLS} overflow-x-auto`}>
          <table className="w-full text-left text-xs">
            <thead className={TABLE_HEAD_CLS}>
              <tr>
                <th className="px-4 py-3">渠道名称</th>
                <th className="px-4 py-3">类型 / 上游地址</th>
                <th className="px-4 py-3">模型 / 重定向</th>
                <th className="px-4 py-3">优先级 / 权重</th>
                <th className="px-4 py-3">测速</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {filteredChannels.map((ch) => (
                <tr key={ch.id} className="hover:bg-surface-hover/50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-semibold">{ch.name}</div>
                    <div className="text-text-secondary font-mono text-[11px]">{ch.apiKeyMasked || '无密钥'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${(TYPE_LABELS[ch.type || 'openai'] || TYPE_LABELS.openai).badge}`}>
                      {(TYPE_LABELS[ch.type || 'openai'] || TYPE_LABELS.openai).label}
                    </span>
                    <div className="text-text-secondary mt-1 max-w-[260px] truncate">{ch.baseUrl}</div>
                  </td>
                  <td className="text-text-secondary max-w-[240px] truncate px-4 py-3">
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
                    <span className={`rounded px-2 py-0.5 text-[11px] font-medium ${latencyBadgeClass(ch)}`}>
                      {ch.lastLatencyMs == null ? '-' : ch.lastTestOk ? `${ch.lastLatencyMs}ms` : '失败'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${ch.enabled !== false ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/10 text-amber-600'}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${ch.enabled !== false ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                      {ch.enabled !== false ? '启用' : '禁用'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1">
                      <Button size="sm" variant="ghost" disabled={testingId === ch.id} onClick={() => handleTest(ch.id)} className="h-7 px-2 text-xs">
                        <Activity className="mr-1 h-3 w-3" />测速
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => openEditChannel(ch)} className="h-7 px-2 text-xs">
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => toggleEnabled(ch)} className="h-7 px-2 text-xs">
                        {ch.enabled !== false ? '禁用' : '启用'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => deleteChannel(ch)} className="h-7 px-2 text-red-500">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredChannels.length === 0 && (
                <tr><td colSpan={7} className="text-text-secondary py-12 text-center">暂无匹配渠道</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Model Multipliers */}
      <div className={`${CARD_CLS} overflow-hidden`}>
        <div className="border-border-light flex items-center justify-between border-b px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold">模型倍率与固定扣费规则</h3>
            <p className="text-text-secondary text-[11px]">按模型覆盖输入/输出计费倍率或单次固定积分</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setPriceModalOpen(true)} className="h-8 gap-1 rounded-lg text-xs">
            <Plus className="h-3.5 w-3.5" />
            添加倍率
          </Button>
        </div>
        {pricing.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className={TABLE_HEAD_CLS}>
                <tr><th className="px-4 py-2.5">模型</th><th className="px-4 py-2.5">输入倍率</th><th className="px-4 py-2.5">输出倍率</th><th className="px-4 py-2.5">固定扣费</th><th className="px-4 py-2.5 text-right">操作</th></tr>
              </thead>
              <tbody className="divide-border-light divide-y">
                {pricing.map((p) => (
                  <tr key={p.model} className="hover:bg-surface-hover/40">
                    <td className="px-4 py-2.5 font-mono font-medium">{p.model}</td>
                    <td className="px-4 py-2.5">{p.inputMultiplier}x</td>
                    <td className="px-4 py-2.5">{p.outputMultiplier}x</td>
                    <td className="px-4 py-2.5">{p.fixedCredits || '-'}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Button size="sm" variant="ghost" onClick={async () => { await api(`/billing/admin/pricing/${encodeURIComponent(p.model)}`, { method: 'DELETE' }); load(); }} className="h-7 px-2 text-red-500">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-text-secondary py-6 text-center text-xs">未配置覆盖规则，所有模型按默认基础倍率计费</div>
        )}
      </div>

      {/* Add/Edit Channel Modal */}
      <OGDialog open={modalOpen} onOpenChange={setModalOpen}>
        <OGDialogContent className="w-11/12 max-w-lg">
          <OGDialogHeader><OGDialogTitle>{form.id ? '编辑渠道' : '新增上游渠道'}</OGDialogTitle></OGDialogHeader>
          <form onSubmit={handleSaveChannel} autoComplete="off" className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">渠道名称</label>
                <Input name="channel_name" autoComplete="off" required placeholder="例如：主站 NewAPI" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">渠道类型</label>
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="bg-surface-primary border-border-light h-9 w-full rounded-lg border px-2.5">
                  <option value="openai">OpenAI 兼容 / NewAPI（对话+生图）</option>
                  <option value="image">仅生图通道</option>
                  <option value="flux">Flux / BFL</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">BaseURL（包含 /v1）</label>
              <Input name="channel_base_url" autoComplete="off" required placeholder="https://your-newapi/v1" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} />
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">API Key</label>
              <Input name="channel_api_key" type="password" autoComplete="new-password" placeholder={form.id ? '留空表示保留原密钥，或输入新密钥' : 'sk-...'} value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">绑定模型（英文逗号分隔；留空则自动拉取上游全部模型）</label>
              <Input name="channel_models" autoComplete="off" placeholder="gpt-4o,claude-3-7-sonnet,flux-pro" value={form.models} onChange={(e) => setForm({ ...form, models: e.target.value })} />
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">模型重定向映射（对外隐藏上游真实模型名：对外名=上游真实名）</label>
              <textarea
                rows={3}
                value={form.modelMapping}
                onChange={(e) => setForm({ ...form, modelMapping: e.target.value })}
                placeholder={'banchat-pro=claude-3-7-sonnet-20250219\nbanchat-fast=gpt-4o-mini'}
                className="bg-surface-secondary border-border-light w-full rounded-lg border p-2 font-mono text-xs outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">优先级（越大越优先）</label>
                <Input type="number" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">权重</label>
                <Input type="number" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>取消</Button>
              <Button type="submit" className={BTN_PRIMARY_CLS}>保存渠道</Button>
            </div>
          </form>
        </OGDialogContent>
      </OGDialog>

      {/* Batch Import Modal */}
      <OGDialog open={batchOpen} onOpenChange={setBatchOpen}>
        <OGDialogContent className="w-11/12 max-w-lg">
          <OGDialogHeader><OGDialogTitle>批量导入渠道</OGDialogTitle></OGDialogHeader>
          <div className="space-y-3 text-xs">
            <p className="text-text-secondary">每行一条，用竖线分隔：<code className="font-mono">名称 | BaseURL | API Key | 模型(可选)</code></p>
            <textarea rows={6} value={batchText} onChange={(e) => setBatchText(e.target.value)} placeholder="NewAPI主节点 | https://api.example.com/v1 | sk-xxx | gpt-4o,flux-pro" className="bg-surface-secondary border-border-light w-full rounded-xl border p-3 font-mono outline-none" />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setBatchOpen(false)}>取消</Button>
              <Button type="button" className={BTN_PRIMARY_CLS} onClick={handleBatchImport}>开始导入</Button>
            </div>
          </div>
        </OGDialogContent>
      </OGDialog>

      {/* Pricing Modal */}
      <OGDialog open={priceModalOpen} onOpenChange={setPriceModalOpen}>
        <OGDialogContent className="w-11/12 max-w-md">
          <OGDialogHeader><OGDialogTitle>设置模型倍率</OGDialogTitle></OGDialogHeader>
          <div className="space-y-3 text-xs">
            <Input placeholder="模型 ID (如 gpt-4o)" value={priceForm.model} onChange={(e) => setPriceForm({ ...priceForm, model: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <div><label className="text-text-secondary mb-1 block">输入倍率</label><Input type="number" step="0.1" value={priceForm.inputMultiplier} onChange={(e) => setPriceForm({ ...priceForm, inputMultiplier: e.target.value })} /></div>
              <div><label className="text-text-secondary mb-1 block">输出倍率</label><Input type="number" step="0.1" value={priceForm.outputMultiplier} onChange={(e) => setPriceForm({ ...priceForm, outputMultiplier: e.target.value })} /></div>
            </div>
            <div><label className="text-text-secondary mb-1 block">固定扣费（可选，0=按 token）</label><Input type="number" value={priceForm.fixedCredits} onChange={(e) => setPriceForm({ ...priceForm, fixedCredits: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setPriceModalOpen(false)}>取消</Button>
              <Button
                className={BTN_PRIMARY_CLS}
                onClick={async () => {
                  try {
                    await api('/billing/admin/pricing', {
                      method: 'POST',
                      body: JSON.stringify({
                        model: priceForm.model,
                        inputMultiplier: Number(priceForm.inputMultiplier),
                        outputMultiplier: Number(priceForm.outputMultiplier),
                        fixedCredits: Number(priceForm.fixedCredits),
                      }),
                    });
                    notify('模型倍率已保存');
                    setPriceModalOpen(false);
                    load();
                  } catch (e: any) {
                    notify(e.message, true);
                  }
                }}
              >
                保存
              </Button>
            </div>
          </div>
        </OGDialogContent>
      </OGDialog>
    </div>
  );
}
