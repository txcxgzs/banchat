import { useCallback, useEffect, useState } from 'react';
import { Button, Input, OGDialog, OGDialogContent, OGDialogHeader, OGDialogTitle } from '@librechat/client';
import { Activity, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import type { AdminTabProps } from './types';

export function ChannelsTab({ api, notify }: AdminTabProps) {
  const [channels, setChannels] = useState<any[]>([]);
  const [pricing, setPricing] = useState<any[]>([]);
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

  const openNewChannel = () => {
    setForm({ id: '', name: '', type: 'openai', baseUrl: '', apiKey: '', models: '', modelMapping: '', priority: '10', weight: '100' });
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">渠道池与模型倍率</h2>
          <p className="text-text-secondary text-xs">在此添加 NewAPI 或 OpenAI 兼容渠道，保存后对话主界面和生图工作台即刻热生效</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setBatchOpen(true)} className="gap-1.5 text-xs">
            <Upload className="h-3.5 w-3.5" />
            批量导入
          </Button>
          <Button size="sm" onClick={openNewChannel} className="gap-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" />
            新增渠道
          </Button>
        </div>
      </div>

      {/* Channels Table */}
      <div className="border-border-light bg-surface-secondary/40 overflow-x-auto rounded-2xl border">
        <table className="w-full text-left text-xs">
          <thead className="border-border-light text-text-secondary border-b bg-surface-secondary/60">
            <tr>
              <th className="px-4 py-3 font-medium">渠道名称</th>
              <th className="px-4 py-3 font-medium">类型 / 上游地址</th>
              <th className="px-4 py-3 font-medium">绑定模型</th>
              <th className="px-4 py-3 font-medium">测速</th>
              <th className="px-4 py-3 font-medium">状态</th>
              <th className="px-4 py-3 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-border-light divide-y">
            {channels.map((ch) => (
              <tr key={ch.id} className="hover:bg-surface-hover/50 transition-colors">
                <td className="px-4 py-3">
                  <div className="font-medium">{ch.name}</div>
                  <div className="text-text-secondary font-mono text-[11px]">{ch.apiKeyMasked || '无密钥'}</div>
                </td>
                <td className="px-4 py-3">
                  <span className="bg-surface-secondary rounded px-1.5 py-0.5 text-[10px] uppercase">{ch.type}</span>
                  <div className="text-text-secondary mt-1 max-w-[220px] truncate">{ch.baseUrl}</div>
                </td>
                <td className="text-text-secondary max-w-[200px] truncate px-4 py-3">
                  {Object.keys(ch.modelMapping || {}).length > 0
                    ? `重定向 ${Object.keys(ch.modelMapping).length} 个: ${Object.keys(ch.modelMapping).join(', ')}`
                    : ch.models?.length
                      ? ch.models.join(', ')
                      : '自动拉取全部模型'}
                </td>
                <td className="px-4 py-3 tabular-nums">
                  {ch.lastLatencyMs != null ? (
                    <span className={ch.lastTestOk ? 'text-emerald-500' : 'text-red-500'}>
                      {ch.lastTestOk ? `${ch.lastLatencyMs}ms` : '失败'}
                    </span>
                  ) : (
                    <span className="text-text-secondary">-</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${ch.enabled !== false ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/10 text-amber-600'}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${ch.enabled !== false ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                    {ch.enabled !== false ? '启用' : '禁用'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex gap-1.5">
                    <Button size="sm" variant="ghost" disabled={testingId === ch.id} onClick={() => handleTest(ch.id)} className="h-7 px-2 text-xs">
                      <Activity className="mr-1 h-3 w-3" />
                      {testingId === ch.id ? '测速中' : '测速'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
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
                      }}
                      className="h-7 px-2 text-xs"
                    >
                      <Pencil className="h-3 w-3" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await api('/billing/admin/channels', { method: 'POST', body: JSON.stringify({ ...ch, enabled: ch.enabled === false }) });
                        load();
                      }}
                      className="h-7 px-2 text-xs"
                    >
                      {ch.enabled !== false ? '禁用' : '启用'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        if (!window.confirm(`确认删除渠道 ${ch.name} ?`)) return;
                        await api(`/billing/admin/channels/${encodeURIComponent(ch.id)}`, { method: 'DELETE' });
                        load();
                      }}
                      className="h-7 px-2 text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {channels.length === 0 && (
              <tr><td colSpan={6} className="text-text-secondary py-10 text-center">暂无渠道，点击右上角「新增渠道」接入你的 NewAPI 或上游 API</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Model Multipliers */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold">模型倍率规则</h3>
            <p className="text-text-secondary text-xs">覆盖特定模型的输入/输出计费倍率</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setPriceModalOpen(true)} className="gap-1 text-xs">
            <Plus className="h-3.5 w-3.5" />
            添加倍率
          </Button>
        </div>
        {pricing.length > 0 && (
          <div className="border-border-light bg-surface-secondary/40 overflow-x-auto rounded-2xl border">
            <table className="w-full text-left text-xs">
              <thead className="border-border-light text-text-secondary border-b bg-surface-secondary/60">
                <tr><th className="px-4 py-2.5">模型</th><th className="px-4 py-2.5">输入倍率</th><th className="px-4 py-2.5">输出倍率</th><th className="px-4 py-2.5">固定扣费</th><th className="px-4 py-2.5 text-right">操作</th></tr>
              </thead>
              <tbody className="divide-border-light divide-y">
                {pricing.map((p) => (
                  <tr key={p.model}>
                    <td className="px-4 py-2.5 font-mono">{p.model}</td>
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
              <label className="text-text-secondary mb-1 block">模型重定向映射（隐藏上游真实模型名，每行或逗号分隔：对外名=上游真实名）</label>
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
              <Button type="submit">保存渠道</Button>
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
              <Button type="button" onClick={handleBatchImport}>开始导入</Button>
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
            <div className="grid grid-cols-3 gap-2">
              <Input type="number" step="0.1" placeholder="输入倍率" value={priceForm.inputMultiplier} onChange={(e) => setPriceForm({ ...priceForm, inputMultiplier: e.target.value })} />
              <Input type="number" step="0.1" placeholder="输出倍率" value={priceForm.outputMultiplier} onChange={(e) => setPriceForm({ ...priceForm, outputMultiplier: e.target.value })} />
              <Input type="number" placeholder="按次固定" value={priceForm.fixedCredits} onChange={(e) => setPriceForm({ ...priceForm, fixedCredits: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setPriceModalOpen(false)}>取消</Button>
              <Button onClick={async () => { await api('/billing/admin/pricing', { method: 'POST', body: JSON.stringify(priceForm) }); notify('倍率已保存'); setPriceModalOpen(false); load(); }}>保存</Button>
            </div>
          </div>
        </OGDialogContent>
      </OGDialog>
    </div>
  );
}
