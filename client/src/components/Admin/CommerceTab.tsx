import { useCallback, useEffect, useState } from 'react';
import { Button, Input } from '@librechat/client';
import { Copy, Download, Trash2 } from 'lucide-react';
import { fmtDate } from './types';
import type { AdminTabProps } from './types';

export function ImageModelsTab({ api, notify }: AdminTabProps) {
  const [models, setModels] = useState<any[]>([]);
  const [form, setForm] = useState({
    id: '',
    name: '',
    badge: '通用',
    baseCredits: '20',
    description: '',
    upstreamUrl: '',
    apiKey: '',
  });

  const load = useCallback(async () => {
    try {
      const data = await api('/billing/admin/image-models');
      setModels(data.models || []);
    } catch (e: any) {
      notify(e.message, true);
    }
  }, [api, notify]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="border-border-light bg-surface-secondary rounded-xl border p-4 space-y-2">
        <div className="text-sm font-semibold">新增 / 编辑生图模型（可单独指定上游或自动匹配渠道池）</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
          <Input placeholder="模型 ID (flux-pro)" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} />
          <Input placeholder="展示名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input placeholder="标签" value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })} />
          <Input type="number" placeholder="基础积分" value={form.baseCredits} onChange={(e) => setForm({ ...form, baseCredits: e.target.value })} />
          <Input placeholder="说明" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Input className="flex-1" placeholder="可选：独立上游 URL" value={form.upstreamUrl} onChange={(e) => setForm({ ...form, upstreamUrl: e.target.value })} />
          <Input className="flex-1" type="password" placeholder="可选：独立 API Key" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />
          <Button
            onClick={async () => {
              try {
                await api('/billing/admin/image-models', {
                  method: 'POST',
                  body: JSON.stringify({ ...form, baseCredits: Number(form.baseCredits) }),
                });
                notify('模型已保存');
                load();
              } catch (e: any) {
                notify(e.message, true);
              }
            }}
          >
            保存模型
          </Button>
        </div>
      </div>

      <div className="border-border-light bg-surface-secondary rounded-xl border p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-text-secondary border-border-light border-b">
            <tr><th className="py-2">ID</th><th className="py-2">名称</th><th className="py-2">标签</th><th className="py-2">积分</th><th className="py-2">状态</th><th className="py-2">操作</th></tr>
          </thead>
          <tbody className="divide-border-light divide-y">
            {models.map((m) => (
              <tr key={m.id}>
                <td className="py-2 font-mono">{m.id}</td>
                <td className="py-2"><div className="font-medium">{m.name}</div><div className="text-text-secondary">{m.description}</div></td>
                <td className="py-2">{m.badge}</td>
                <td className="py-2 font-semibold">{m.baseCredits}</td>
                <td className="py-2">{m.enabled !== false ? '启用' : '下架'}</td>
                <td className="py-2">
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => setForm({ id: m.id, name: m.name, badge: m.badge || '', baseCredits: String(m.baseCredits), description: m.description || '', upstreamUrl: m.upstreamUrl || '', apiKey: m.apiKey || '' })}>编辑</Button>
                    <Button size="sm" variant="outline" onClick={async () => { await api('/billing/admin/image-models', { method: 'POST', body: JSON.stringify({ ...m, enabled: m.enabled === false }) }); load(); }}>
                      {m.enabled !== false ? '下架' : '上架'}
                    </Button>
                    <Button size="sm" variant="outline" onClick={async () => { if (!window.confirm(`确认删除 ${m.id}?`)) return; await api(`/billing/admin/image-models/${encodeURIComponent(m.id)}`, { method: 'DELETE' }); load(); }}>
                      <Trash2 className="h-3.5 w-3.5 text-red-500" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PlansTab({ api, notify }: AdminTabProps) {
  const [plans, setPlans] = useState<any[]>([]);
  const [form, setForm] = useState({ id: '', name: '', priceCny: '19.9', credits: '20000', description: '' });

  const load = useCallback(async () => {
    try {
      const data = await api('/billing/admin/plans');
      setPlans(data.plans || []);
    } catch (e: any) {
      notify(e.message, true);
    }
  }, [api, notify]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="border-border-light bg-surface-secondary rounded-xl border p-4">
        <div className="mb-3 text-sm font-semibold">新增 / 编辑充值套餐</div>
        <div className="flex flex-wrap gap-2">
          <Input className="w-32" placeholder="ID (pack_vip)" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} />
          <Input className="w-32" placeholder="名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input className="w-24" type="number" step="0.1" placeholder="价格(元)" value={form.priceCny} onChange={(e) => setForm({ ...form, priceCny: e.target.value })} />
          <Input className="w-28" type="number" placeholder="积分" value={form.credits} onChange={(e) => setForm({ ...form, credits: e.target.value })} />
          <Input className="flex-1" placeholder="说明" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <Button onClick={async () => { try { await api('/billing/admin/plans', { method: 'POST', body: JSON.stringify({ ...form, priceCny: Number(form.priceCny), credits: Number(form.credits) }) }); notify('套餐已保存'); load(); } catch (e: any) { notify(e.message, true); } }}>保存套餐</Button>
        </div>
      </div>
      <div className="border-border-light bg-surface-secondary rounded-xl border p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-text-secondary border-border-light border-b">
            <tr><th className="py-2">ID</th><th className="py-2">名称</th><th className="py-2">价格</th><th className="py-2">积分</th><th className="py-2">说明</th><th className="py-2">操作</th></tr>
          </thead>
          <tbody className="divide-border-light divide-y">
            {plans.map((p) => (
              <tr key={p.id}>
                <td className="py-2 font-mono">{p.id}</td>
                <td className="py-2 font-medium">{p.name}</td>
                <td className="py-2">¥{p.priceCny}</td>
                <td className="py-2">{p.credits.toLocaleString()}</td>
                <td className="text-text-secondary py-2">{p.description}</td>
                <td className="py-2">
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => setForm({ id: p.id, name: p.name, priceCny: String(p.priceCny), credits: String(p.credits), description: p.description || '' })}>编辑</Button>
                    <Button size="sm" variant="outline" onClick={async () => { await api(`/billing/admin/plans/${encodeURIComponent(p.id)}`, { method: 'DELETE' }); load(); }}><Trash2 className="h-3.5 w-3.5 text-red-500" /></Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function CodesTab({ api, notify }: AdminTabProps) {
  const [codes, setCodes] = useState<any[]>([]);
  const [filter, setFilter] = useState('');
  const [generated, setGenerated] = useState<string[]>([]);
  const [form, setForm] = useState({ prefix: 'BC', credits: '10000', count: '5' });

  const load = useCallback(async () => {
    try {
      const data = await api(`/billing/admin/codes?status=${encodeURIComponent(filter)}`);
      setCodes(data.codes || []);
    } catch (e: any) {
      notify(e.message, true);
    }
  }, [api, notify, filter]);

  useEffect(() => {
    load();
  }, [load]);

  const exportCsv = () => {
    const csv = ['code,credits,status,usedBy,createdAt', ...codes.map((c) => `${c.code},${c.credits},${c.status},${c.usedBy || ''},${c.createdAt || ''}`)].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `banchat-codes-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="border-border-light bg-surface-secondary rounded-xl border p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Input className="w-20" value={form.prefix} onChange={(e) => setForm({ ...form, prefix: e.target.value })} placeholder="前缀" />
          <Input className="w-28" type="number" value={form.credits} onChange={(e) => setForm({ ...form, credits: e.target.value })} placeholder="面额" />
          <Input className="w-24" type="number" value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} placeholder="数量" />
          <Button onClick={async () => { try { const d = await api('/billing/admin/codes', { method: 'POST', body: JSON.stringify({ prefix: form.prefix, credits: Number(form.credits), count: Number(form.count) }) }); setGenerated(d.codes || []); notify(`已生成 ${(d.codes || []).length} 张卡密`); load(); } catch (e: any) { notify(e.message, true); } }}>批量生成</Button>
          {generated.length > 0 && (
            <Button variant="outline" onClick={() => { navigator.clipboard.writeText(generated.join('\n')); notify('已复制新卡密'); }}><Copy className="mr-1 h-3.5 w-3.5" />复制</Button>
          )}
          <Button variant="outline" onClick={exportCsv}><Download className="mr-1 h-3.5 w-3.5" />导出 CSV</Button>
        </div>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="bg-surface-primary border-border-light rounded-lg border px-2.5 py-1.5 text-xs">
          <option value="">全部状态</option>
          <option value="unused">未使用</option>
          <option value="used">已使用</option>
        </select>
      </div>
      {generated.length > 0 && <pre className="bg-surface-primary border-border-light rounded-lg border p-3 text-xs">{generated.join('\n')}</pre>}
      <table className="w-full text-left text-xs">
        <thead className="text-text-secondary border-border-light border-b">
          <tr><th className="py-2">兑换码</th><th className="py-2">面额</th><th className="py-2">状态</th><th className="py-2">使用者</th><th className="py-2">时间</th><th className="py-2">操作</th></tr>
        </thead>
        <tbody className="divide-border-light divide-y">
          {codes.map((c) => (
            <tr key={c.code}>
              <td className="py-2 font-mono">{c.code}</td>
              <td className="py-2">{c.credits.toLocaleString()}</td>
              <td className="py-2">{c.status === 'unused' ? '未使用' : '已使用'}</td>
              <td className="text-text-secondary py-2">{c.usedBy || '-'}</td>
              <td className="text-text-secondary py-2">{fmtDate(c.createdAt)}</td>
              <td className="py-2">{c.status === 'unused' && <Button size="sm" variant="outline" onClick={async () => { await api(`/billing/admin/codes/${encodeURIComponent(c.code)}`, { method: 'DELETE' }); load(); }}>作废</Button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function OrdersTab({ api, notify }: AdminTabProps) {
  const [orders, setOrders] = useState<any[]>([]);
  const [filter, setFilter] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await api(`/billing/admin/orders?status=${encodeURIComponent(filter)}`);
      setOrders(data.orders || []);
    } catch (e: any) {
      notify(e.message, true);
    }
  }, [api, notify, filter]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="border-border-light bg-surface-secondary rounded-xl border p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm font-semibold">订单与财务补单</span>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="bg-surface-primary border-border-light rounded-lg border px-2.5 py-1.5 text-xs">
          <option value="">全部状态</option>
          <option value="pending">待支付</option>
          <option value="paid">已支付</option>
        </select>
      </div>
      <table className="w-full text-left text-xs">
        <thead className="text-text-secondary border-border-light border-b">
          <tr><th className="py-2">订单号</th><th className="py-2">用户</th><th className="py-2">套餐</th><th className="py-2">金额</th><th className="py-2">积分</th><th className="py-2">状态</th><th className="py-2">操作</th></tr>
        </thead>
        <tbody className="divide-border-light divide-y">
          {orders.map((o) => (
            <tr key={o.orderId}>
              <td className="py-2 font-mono">{o.orderId}</td>
              <td className="text-text-secondary py-2">{o.userId}</td>
              <td className="py-2">{o.planId}</td>
              <td className="py-2">¥{o.amountCny}</td>
              <td className="py-2">{o.credits.toLocaleString()}</td>
              <td className="py-2">{o.status === 'paid' ? '已支付' : '待支付'}</td>
              <td className="py-2">{o.status === 'pending' && <Button size="sm" onClick={async () => { if (!window.confirm(`确认手动补单 ${o.orderId}?`)) return; await api(`/billing/admin/orders/${encodeURIComponent(o.orderId)}/fulfill`, { method: 'POST' }); notify('补单成功'); load(); }}>手动补单</Button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
