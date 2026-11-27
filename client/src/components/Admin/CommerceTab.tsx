import { useCallback, useEffect, useState } from 'react';
import { Button, Input, OGDialog, OGDialogContent, OGDialogHeader, OGDialogTitle } from '@librechat/client';
import { Copy, Download, Pencil, Plus, Trash2 } from 'lucide-react';
import { fmtDate } from './types';
import type { AdminTabProps } from './types';

export function ImageModelsTab({ api, notify }: AdminTabProps) {
  const [models, setModels] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    id: '',
    name: '',
    badge: '通用',
    baseCredits: '20',
    description: '',
    upstreamModel: '',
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/billing/admin/image-models', {
        method: 'POST',
        body: JSON.stringify({ ...form, baseCredits: Number(form.baseCredits) }),
      });
      notify('生图模型已保存');
      setModalOpen(false);
      load();
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">生图模型管理</h2>
          <p className="text-text-secondary text-xs">配置生图工作台展示的模型列表与单张基础积分，可单独指定上游或自动匹配渠道池</p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setForm({ id: '', name: '', badge: '通用', baseCredits: '20', description: '', upstreamModel: '', upstreamUrl: '', apiKey: '' });
            setModalOpen(true);
          }}
          className="gap-1.5 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          新增模型
        </Button>
      </div>

      <div className="border-border-light bg-surface-secondary/40 overflow-x-auto rounded-2xl border">
        <table className="w-full text-left text-xs">
          <thead className="border-border-light text-text-secondary border-b bg-surface-secondary/60">
            <tr>
              <th className="px-4 py-3 font-medium">模型 ID</th>
              <th className="px-4 py-3 font-medium">名称与说明</th>
              <th className="px-4 py-3 font-medium">标签</th>
              <th className="px-4 py-3 font-medium">单张积分</th>
              <th className="px-4 py-3 font-medium">上游路由</th>
              <th className="px-4 py-3 font-medium">状态</th>
              <th className="px-4 py-3 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-border-light divide-y">
            {models.map((m) => (
              <tr key={m.id} className="hover:bg-surface-hover/50 transition-colors">
                <td className="px-4 py-3 font-mono font-medium">{m.id}</td>
                <td className="px-4 py-3">
                  <div className="font-medium">{m.name}</div>
                  <div className="text-text-secondary">{m.description}</div>
                </td>
                <td className="px-4 py-3">
                  <span className="bg-surface-secondary rounded-md px-2 py-0.5 text-[11px]">{m.badge}</span>
                </td>
                <td className="px-4 py-3 font-semibold tabular-nums">{m.baseCredits}</td>
                <td className="text-text-secondary max-w-[180px] truncate px-4 py-3">{m.upstreamUrl || '自动匹配渠道池'}</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${m.enabled !== false ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/10 text-amber-600'}`}>
                    {m.enabled !== false ? '已上架' : '已下架'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setForm({
                          id: m.id,
                          name: m.name,
                          badge: m.badge || '',
                          baseCredits: String(m.baseCredits),
                          description: m.description || '',
                          upstreamModel: m.upstreamModel || '',
                          upstreamUrl: m.upstreamUrl || '',
                          apiKey: '',
                        });
                        setModalOpen(true);
                      }}
                      className="h-7 px-2"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await api('/billing/admin/image-models', { method: 'POST', body: JSON.stringify({ ...m, enabled: m.enabled === false }) });
                        load();
                      }}
                      className="h-7 px-2 text-xs"
                    >
                      {m.enabled !== false ? '下架' : '上架'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        if (!window.confirm(`确认删除 ${m.id}?`)) return;
                        await api(`/billing/admin/image-models/${encodeURIComponent(m.id)}`, { method: 'DELETE' });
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
          </tbody>
        </table>
      </div>

      <OGDialog open={modalOpen} onOpenChange={setModalOpen}>
        <OGDialogContent className="w-11/12 max-w-lg">
          <OGDialogHeader><OGDialogTitle>配置生图模型</OGDialogTitle></OGDialogHeader>
          <form onSubmit={handleSave} autoComplete="off" className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">模型 ID</label>
                <Input name="img_model_id" autoComplete="off" required placeholder="flux-pro" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">展示名称</label>
                <Input name="img_model_name" autoComplete="off" required placeholder="Flux Pro" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">定位标签</label>
                <Input name="img_model_badge" autoComplete="off" placeholder="商业级" value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })} />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">基础积分 / 张</label>
                <Input type="number" required value={form.baseCredits} onChange={(e) => setForm({ ...form, baseCredits: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">简介说明</label>
              <Input name="img_model_desc" autoComplete="off" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">可选：重定向到的上游真实模型名（对外隐藏真实名）</label>
              <Input name="img_upstream_model" autoComplete="off" placeholder="留空则直接使用上方模型 ID，如 flux-pro-1.1" value={form.upstreamModel} onChange={(e) => setForm({ ...form, upstreamModel: e.target.value })} />
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">可选：独立上游 URL（留空则自动匹配渠道池）</label>
              <Input name="img_upstream_url" autoComplete="off" placeholder="https://.../v1" value={form.upstreamUrl} onChange={(e) => setForm({ ...form, upstreamUrl: e.target.value })} />
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">可选：独立 API Key</label>
              <Input name="img_upstream_key" type="password" autoComplete="new-password" placeholder="留空则保持原配置或走渠道池" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>取消</Button>
              <Button type="submit">保存模型</Button>
            </div>
          </form>
        </OGDialogContent>
      </OGDialog>
    </div>
  );
}

export function PlansTab({ api, notify }: AdminTabProps) {
  const [plans, setPlans] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/billing/admin/plans', {
        method: 'POST',
        body: JSON.stringify({ ...form, priceCny: Number(form.priceCny), credits: Number(form.credits) }),
      });
      notify('套餐已保存');
      setModalOpen(false);
      load();
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">充值套餐管理</h2>
          <p className="text-text-secondary text-xs">用户端积分中心实时读取此列表用于在线购买</p>
        </div>
        <Button size="sm" onClick={() => { setForm({ id: '', name: '', priceCny: '19.9', credits: '20000', description: '' }); setModalOpen(true); }} className="gap-1.5 text-xs">
          <Plus className="h-3.5 w-3.5" />
          新增套餐
        </Button>
      </div>

      <div className="border-border-light bg-surface-secondary/40 overflow-x-auto rounded-2xl border">
        <table className="w-full text-left text-xs">
          <thead className="border-border-light text-text-secondary border-b bg-surface-secondary/60">
            <tr><th className="px-4 py-3 font-medium">ID</th><th className="px-4 py-3 font-medium">名称</th><th className="px-4 py-3 font-medium">价格</th><th className="px-4 py-3 font-medium">积分</th><th className="px-4 py-3 font-medium">说明</th><th className="px-4 py-3 text-right font-medium">操作</th></tr>
          </thead>
          <tbody className="divide-border-light divide-y">
            {plans.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 font-mono">{p.id}</td>
                <td className="px-4 py-3 font-medium">{p.name}</td>
                <td className="px-4 py-3 font-semibold">¥{p.priceCny}</td>
                <td className="px-4 py-3 tabular-nums">{p.credits.toLocaleString()}</td>
                <td className="text-text-secondary px-4 py-3">{p.description}</td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => { setForm({ id: p.id, name: p.name, priceCny: String(p.priceCny), credits: String(p.credits), description: p.description || '' }); setModalOpen(true); }} className="h-7 px-2">
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={async () => { await api(`/billing/admin/plans/${encodeURIComponent(p.id)}`, { method: 'DELETE' }); load(); }} className="h-7 px-2 text-red-500">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <OGDialog open={modalOpen} onOpenChange={setModalOpen}>
        <OGDialogContent className="w-11/12 max-w-md">
          <OGDialogHeader><OGDialogTitle>编辑充值套餐</OGDialogTitle></OGDialogHeader>
          <form onSubmit={handleSave} className="space-y-3 text-xs">
            <Input required placeholder="套餐 ID (如 pack_vip)" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} />
            <Input required placeholder="套餐名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <Input type="number" step="0.1" required placeholder="价格 (元)" value={form.priceCny} onChange={(e) => setForm({ ...form, priceCny: e.target.value })} />
              <Input type="number" required placeholder="赠送积分" value={form.credits} onChange={(e) => setForm({ ...form, credits: e.target.value })} />
            </div>
            <Input placeholder="套餐说明" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>取消</Button>
              <Button type="submit">保存套餐</Button>
            </div>
          </form>
        </OGDialogContent>
      </OGDialog>
    </div>
  );
}

export function CodesTab({ api, notify }: AdminTabProps) {
  const [codes, setCodes] = useState<any[]>([]);
  const [filter, setFilter] = useState('');
  const [generated, setGenerated] = useState<string[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ prefix: 'BC', credits: '10000', count: '10' });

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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">兑换码管理</h2>
          <p className="text-text-secondary text-xs">批量生成卡密用于发卡平台或人工售卖</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="bg-surface-secondary border-border-light h-8 rounded-lg border px-2.5 text-xs">
            <option value="">全部状态</option>
            <option value="unused">未使用</option>
            <option value="used">已使用</option>
          </select>
          <Button size="sm" variant="outline" onClick={exportCsv} className="gap-1 text-xs"><Download className="h-3.5 w-3.5" />导出 CSV</Button>
          <Button size="sm" onClick={() => setModalOpen(true)} className="gap-1 text-xs"><Plus className="h-3.5 w-3.5" />批量生成</Button>
        </div>
      </div>

      {generated.length > 0 && (
        <div className="border-border-light bg-surface-secondary/60 space-y-2 rounded-2xl border p-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold">刚刚生成的 {generated.length} 张卡密</span>
            <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(generated.join('\n')); notify('已复制到剪贴板'); }} className="h-7 gap-1 text-xs">
              <Copy className="h-3 w-3" />复制全部
            </Button>
          </div>
          <pre className="bg-surface-primary border-border-light rounded-xl border p-3 font-mono">{generated.join('\n')}</pre>
        </div>
      )}

      <div className="border-border-light bg-surface-secondary/40 overflow-x-auto rounded-2xl border">
        <table className="w-full text-left text-xs">
          <thead className="border-border-light text-text-secondary border-b bg-surface-secondary/60">
            <tr><th className="px-4 py-3 font-medium">兑换码</th><th className="px-4 py-3 font-medium">面额</th><th className="px-4 py-3 font-medium">状态</th><th className="px-4 py-3 font-medium">使用者</th><th className="px-4 py-3 font-medium">时间</th><th className="px-4 py-3 text-right font-medium">操作</th></tr>
          </thead>
          <tbody className="divide-border-light divide-y">
            {codes.map((c) => (
              <tr key={c.code}>
                <td className="px-4 py-3 font-mono">{c.code}</td>
                <td className="px-4 py-3 tabular-nums">{c.credits.toLocaleString()}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${c.status === 'unused' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-surface-secondary text-text-secondary'}`}>
                    {c.status === 'unused' ? '未使用' : '已使用'}
                  </span>
                </td>
                <td className="text-text-secondary px-4 py-3">{c.usedBy || '-'}</td>
                <td className="text-text-secondary px-4 py-3">{fmtDate(c.createdAt)}</td>
                <td className="px-4 py-3 text-right">
                  {c.status === 'unused' && <Button size="sm" variant="ghost" onClick={async () => { await api(`/billing/admin/codes/${encodeURIComponent(c.code)}`, { method: 'DELETE' }); load(); }} className="h-7 px-2 text-xs text-red-500">作废</Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <OGDialog open={modalOpen} onOpenChange={setModalOpen}>
        <OGDialogContent className="w-11/12 max-w-sm">
          <OGDialogHeader><OGDialogTitle>批量生成卡密</OGDialogTitle></OGDialogHeader>
          <div className="space-y-3 text-xs">
            <div><label className="text-text-secondary mb-1 block">前缀</label><Input value={form.prefix} onChange={(e) => setForm({ ...form, prefix: e.target.value })} /></div>
            <div><label className="text-text-secondary mb-1 block">单张面额积分</label><Input type="number" value={form.credits} onChange={(e) => setForm({ ...form, credits: e.target.value })} /></div>
            <div><label className="text-text-secondary mb-1 block">生成数量（1-100）</label><Input type="number" value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setModalOpen(false)}>取消</Button>
              <Button onClick={async () => { try { const d = await api('/billing/admin/codes', { method: 'POST', body: JSON.stringify({ prefix: form.prefix, credits: Number(form.credits), count: Number(form.count) }) }); setGenerated(d.codes || []); notify(`已生成 ${(d.codes || []).length} 张卡密`); setModalOpen(false); load(); } catch (e: any) { notify(e.message, true); } }}>生成</Button>
            </div>
          </div>
        </OGDialogContent>
      </OGDialog>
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
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">订单与财务补单</h2>
          <p className="text-text-secondary text-xs">查看在线充值订单，支持对漏回调的待支付订单手动补单</p>
        </div>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="bg-surface-secondary border-border-light h-8 rounded-lg border px-2.5 text-xs">
          <option value="">全部状态</option>
          <option value="pending">待支付</option>
          <option value="paid">已支付</option>
        </select>
      </div>

      <div className="border-border-light bg-surface-secondary/40 overflow-x-auto rounded-2xl border">
        <table className="w-full text-left text-xs">
          <thead className="border-border-light text-text-secondary border-b bg-surface-secondary/60">
            <tr><th className="px-4 py-3 font-medium">订单号</th><th className="px-4 py-3 font-medium">用户</th><th className="px-4 py-3 font-medium">套餐</th><th className="px-4 py-3 font-medium">金额</th><th className="px-4 py-3 font-medium">积分</th><th className="px-4 py-3 font-medium">状态</th><th className="px-4 py-3 text-right font-medium">操作</th></tr>
          </thead>
          <tbody className="divide-border-light divide-y">
            {orders.map((o) => (
              <tr key={o.orderId}>
                <td className="px-4 py-3 font-mono">{o.orderId}</td>
                <td className="text-text-secondary px-4 py-3">{o.userId}</td>
                <td className="px-4 py-3">{o.planId}</td>
                <td className="px-4 py-3 font-semibold">¥{o.amountCny}</td>
                <td className="px-4 py-3 tabular-nums">{o.credits.toLocaleString()}</td>
                <td className="px-4 py-3">{o.status === 'paid' ? '已支付' : '待支付'}</td>
                <td className="px-4 py-3 text-right">
                  {o.status === 'pending' && <Button size="sm" onClick={async () => { if (!window.confirm(`确认手动补单 ${o.orderId}?`)) return; await api(`/billing/admin/orders/${encodeURIComponent(o.orderId)}/fulfill`, { method: 'POST' }); notify('补单成功'); load(); }}>手动补单</Button>}
                </td>
              </tr>
            ))}
            {orders.length === 0 && <tr><td colSpan={7} className="text-text-secondary py-10 text-center">暂无订单记录</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
