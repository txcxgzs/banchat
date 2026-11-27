import { useCallback, useEffect, useState } from 'react';
import { Button, Input } from '@librechat/client';
import { Activity, Plus, Trash2, Upload } from 'lucide-react';
import type { AdminTabProps } from './types';

export function ChannelsTab({ api, notify }: AdminTabProps) {
  const [channels, setChannels] = useState<any[]>([]);
  const [pricing, setPricing] = useState<any[]>([]);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [batchText, setBatchText] = useState('');
  const [showBatch, setShowBatch] = useState(false);

  const [form, setForm] = useState({
    id: '',
    name: '',
    type: 'openai',
    baseUrl: '',
    apiKey: '',
    models: '',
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
      const [c, p] = await Promise.all([
        api('/billing/admin/channels'),
        api('/billing/admin/pricing'),
      ]);
      setChannels(c.channels || []);
      setPricing(p.pricing || []);
    } catch (e: any) {
      notify(e.message, true);
    }
  }, [api, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveChannel = async () => {
    try {
      await api('/billing/admin/channels', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          priority: Number(form.priority),
          weight: Number(form.weight),
        }),
      });
      notify('渠道已保存');
      setForm({ id: '', name: '', type: 'openai', baseUrl: '', apiKey: '', models: '', priority: '10', weight: '100' });
      load();
    } catch (e: any) {
      notify(e.message, true);
    }
  };

  const handleBatchImport = async () => {
    const lines = batchText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const items = lines.map((line) => {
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
      setShowBatch(false);
      load();
    } catch (e: any) {
      notify(e.message, true);
    }
  };

  const handleTest = async (id: string) => {
    setTestingId(id);
    try {
      const res = await api(`/billing/admin/channels/${encodeURIComponent(id)}/test`, { method: 'POST' });
      notify(res.ok ? `测速成功：${res.latencyMs}ms` : `测速失败：${res.error || res.status}`, !res.ok);
      load();
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Add / Edit Channel */}
      <div className="border-border-light bg-surface-secondary rounded-xl border p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">渠道池管理（支持 NewAPI / OpenAI 兼容 / 生图上游）</span>
          <Button size="sm" variant="outline" onClick={() => setShowBatch(!showBatch)} className="gap-1.5">
            <Upload className="h-3.5 w-3.5" />
            {showBatch ? '收起批量导入' : '批量导入渠道'}
          </Button>
        </div>

        {showBatch && (
          <div className="bg-surface-primary border-border-light space-y-2 rounded-lg border p-3">
            <div className="text-text-secondary text-xs">
              每行一条，格式：<code className="font-mono">渠道名称 | BaseURL | API Key | 支持模型(逗号分隔)</code>
            </div>
            <textarea
              rows={4}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              placeholder="主渠道NewAPI | https://api.example.com/v1 | sk-xxx | gpt-4o,flux-pro,flux-schnell"
              className="bg-surface-secondary border-border-light w-full rounded-lg border p-2 text-xs font-mono outline-none"
            />
            <Button size="sm" onClick={handleBatchImport}>开始批量导入</Button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <Input placeholder="渠道名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <select
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value })}
            className="bg-surface-primary border-border-light rounded-lg border px-2.5 py-1.5 text-xs"
          >
            <option value="openai">OpenAI 兼容 / NewAPI</option>
            <option value="image">专用生图通道</option>
            <option value="flux">Flux / BFL</option>
          </select>
          <Input placeholder="BaseURL (https://.../v1)" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} />
          <Input type="password" placeholder="API Key (sk-...)" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Input className="flex-1" placeholder="绑定模型（逗号分隔，留空匹配全部）" value={form.models} onChange={(e) => setForm({ ...form, models: e.target.value })} />
          <Input className="w-24" type="number" placeholder="优先级" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
          <Input className="w-24" type="number" placeholder="权重" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} />
          <Button onClick={handleSaveChannel} className="gap-1">
            <Plus className="h-3.5 w-3.5" />
            保存渠道
          </Button>
        </div>
      </div>

      {/* Channels Table */}
      <div className="border-border-light bg-surface-secondary rounded-xl border p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-text-secondary border-border-light border-b">
            <tr>
              <th className="py-2">渠道名称</th>
              <th className="py-2">类型 / 地址</th>
              <th className="py-2">绑定模型</th>
              <th className="py-2">优先级/权重</th>
              <th className="py-2">测速延迟</th>
              <th className="py-2">状态</th>
              <th className="py-2">操作</th>
            </tr>
          </thead>
          <tbody className="divide-border-light divide-y">
            {channels.map((ch) => (
              <tr key={ch.id}>
                <td className="py-2.5">
                  <div className="font-medium">{ch.name}</div>
                  <div className="text-text-secondary font-mono text-[11px]">{ch.apiKeyMasked || '无 Key'}</div>
                </td>
                <td className="py-2.5">
                  <div>{ch.type}</div>
                  <div className="text-text-secondary max-w-xs truncate">{ch.baseUrl}</div>
                </td>
                <td className="text-text-secondary max-w-xs truncate py-2.5">
                  {ch.models?.length ? ch.models.join(', ') : '全部模型'}
                </td>
                <td className="py-2.5">{ch.priority} / {ch.weight}</td>
                <td className="py-2.5">
                  {ch.lastLatencyMs != null ? (
                    <span className={ch.lastTestOk ? 'text-emerald-500' : 'text-red-500'}>
                      {ch.lastTestOk ? `${ch.lastLatencyMs}ms` : `失败 (${ch.lastTestError || 'err'})`}
                    </span>
                  ) : (
                    <span className="text-text-secondary">未测试</span>
                  )}
                </td>
                <td className="py-2.5">
                  <span className={`rounded-full px-2 py-0.5 ${ch.enabled !== false ? 'bg-emerald-500/15 text-emerald-500' : 'bg-amber-500/15 text-amber-500'}`}>
                    {ch.enabled !== false ? '启用' : '禁用'}
                  </span>
                </td>
                <td className="py-2.5">
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="outline" disabled={testingId === ch.id} onClick={() => handleTest(ch.id)}>
                      <Activity className="mr-1 h-3 w-3" />
                      {testingId === ch.id ? '测速中' : '测速'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await api('/billing/admin/channels', {
                          method: 'POST',
                          body: JSON.stringify({ ...ch, enabled: ch.enabled === false }),
                        });
                        load();
                      }}
                    >
                      {ch.enabled !== false ? '禁用' : '启用'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        if (!window.confirm(`确认删除渠道 ${ch.name} ?`)) return;
                        await api(`/billing/admin/channels/${encodeURIComponent(ch.id)}`, { method: 'DELETE' });
                        load();
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-500" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {channels.length === 0 && (
              <tr><td colSpan={7} className="text-text-secondary py-6 text-center">暂无渠道，请上方添加或批量导入</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Model Multipliers */}
      <div className="border-border-light bg-surface-secondary rounded-xl border p-4 space-y-3">
        <div className="text-sm font-semibold">模型倍率与计费规则表</div>
        <div className="flex flex-wrap gap-2">
          <Input className="w-48" placeholder="模型 ID (如 gpt-4o)" value={priceForm.model} onChange={(e) => setPriceForm({ ...priceForm, model: e.target.value })} />
          <Input className="w-28" type="number" step="0.1" placeholder="输入倍率" value={priceForm.inputMultiplier} onChange={(e) => setPriceForm({ ...priceForm, inputMultiplier: e.target.value })} />
          <Input className="w-28" type="number" step="0.1" placeholder="输出倍率" value={priceForm.outputMultiplier} onChange={(e) => setPriceForm({ ...priceForm, outputMultiplier: e.target.value })} />
          <Input className="w-28" type="number" placeholder="按次固定积分" value={priceForm.fixedCredits} onChange={(e) => setPriceForm({ ...priceForm, fixedCredits: e.target.value })} />
          <Button
            onClick={async () => {
              try {
                await api('/billing/admin/pricing', {
                  method: 'POST',
                  body: JSON.stringify(priceForm),
                });
                notify('模型倍率已保存');
                setPriceForm({ model: '', inputMultiplier: '1', outputMultiplier: '1', fixedCredits: '0' });
                load();
              } catch (e: any) {
                notify(e.message, true);
              }
            }}
          >
            保存倍率
          </Button>
        </div>
        {pricing.length > 0 && (
          <table className="w-full text-left text-xs">
            <thead className="text-text-secondary border-border-light border-b">
              <tr><th className="py-2">模型</th><th className="py-2">输入倍率</th><th className="py-2">输出倍率</th><th className="py-2">按次固定</th><th className="py-2">操作</th></tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {pricing.map((p) => (
                <tr key={p.model}>
                  <td className="py-2 font-mono">{p.model}</td>
                  <td className="py-2">{p.inputMultiplier}x</td>
                  <td className="py-2">{p.outputMultiplier}x</td>
                  <td className="py-2">{p.fixedCredits || '-'}</td>
                  <td className="py-2">
                    <Button size="sm" variant="outline" onClick={async () => { await api(`/billing/admin/pricing/${encodeURIComponent(p.model)}`, { method: 'DELETE' }); load(); }}>
                      <Trash2 className="h-3.5 w-3.5 text-red-500" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
