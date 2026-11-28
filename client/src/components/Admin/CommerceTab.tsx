import { useCallback, useEffect, useState } from 'react';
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
  ArrowRight,
  ChevronDown,
  Copy,
  Download,
  Image as ImageIcon,
  Package,
  Pencil,
  Plus,
  Receipt,
  Search,
  Tag,
  Ticket,
  Trash2,
} from 'lucide-react';
import { cn } from '~/utils';
import {
  ConfirmDialog,
  fmtCurrency,
  fmtDate,
  fmtShortDate,
  PageHeader,
  PaginationBar,
  Panel,
  StatusPill,
  TABLE_HEAD_CLS,
} from './types';
import { ModelIdentityTile } from '~/components/Studio/modelIdentity';
import type { AdminTabProps } from './types';

const EMPTY_IMAGE_MODEL = {
  id: '',
  name: '',
  badge: '通用',
  baseCredits: '20',
  description: '',
  channelId: '',
  upstreamModel: '',
  upstreamUrl: '',
  dialect: 'auto',
  extraParams: '',
  apiKey: '',
};

export function ImageModelsTab({ api, notify }: AdminTabProps) {
  const [models, setModels] = useState<any[]>([]);
  const [channels, setChannels] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [upstreamOptions, setUpstreamOptions] = useState<string[]>([]);
  const [fetchingUpstream, setFetchingUpstream] = useState(false);
  const [form, setForm] = useState(EMPTY_IMAGE_MODEL);

  const load = useCallback(async () => {
    try {
      const [mRes, cRes] = await Promise.all([
        api('/billing/admin/image-models'),
        api('/billing/admin/channels'),
      ]);
      setModels(mRes.models || []);
      setChannels(cRes.channels || []);
    } catch (e: any) {
      notify(e.message, true);
    }
  }, [api, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setForm(EMPTY_IMAGE_MODEL);
    setUpstreamOptions([]);
    setAdvancedOpen(false);
    setModalOpen(true);
  };

  const openEdit = (m: any) => {
    setForm({
      id: m.id,
      name: m.name,
      badge: m.badge || '',
      baseCredits: String(m.baseCredits),
      description: m.description || '',
      channelId: m.channelId || '',
      upstreamModel: m.upstreamModel || '',
      upstreamUrl: m.upstreamUrl || '',
      dialect: m.dialect || 'auto',
      extraParams:
        m.extraParams && typeof m.extraParams === 'object' && Object.keys(m.extraParams).length > 0
          ? JSON.stringify(m.extraParams)
          : '',
      apiKey: '',
    });
    setUpstreamOptions(m.upstreamModel ? [m.upstreamModel] : []);
    setAdvancedOpen(Boolean(m.upstreamUrl));
    setModalOpen(true);
  };

  /** NewAPI-style: pick a channel first, then pull the image models it serves. */
  const handlePickChannel = async (channelId: string) => {
    setForm((f) => ({ ...f, channelId, upstreamModel: '' }));
    if (!channelId) {
      setUpstreamOptions([]);
      return;
    }
    setFetchingUpstream(true);
    try {
      const res = await api('/billing/admin/channels/upstream-models', {
        method: 'POST',
        body: JSON.stringify({ channelId, kind: 'image' }),
      });
      const list: string[] = res.models || [];
      setUpstreamOptions(list);
      if (list.length === 0) {
        notify('该渠道未返回生图模型，可手动填写上游模型名');
      }
    } catch (err: any) {
      notify(`拉取模型失败：${err.message}`, true);
    } finally {
      setFetchingUpstream(false);
    }
  };

  const handlePickUpstream = (model: string) => {
    setForm((f) => ({
      ...f,
      upstreamModel: model,
      id: f.id || model.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, ''),
      name: f.name || model,
    }));
  };

  const [importingAll, setImportingAll] = useState(false);

  const handleImportAll = async () => {
    if (!form.channelId || upstreamOptions.length === 0) return;
    setImportingAll(true);
    try {
      const res = await api('/billing/admin/image-models/import', {
        method: 'POST',
        body: JSON.stringify({
          channelId: form.channelId,
          models: upstreamOptions,
          baseCredits: Number(form.baseCredits) || 20,
          badge: form.badge || '通用',
        }),
      });
      const skippedNote = res.skipped?.length ? `，跳过已存在 ${res.skipped.length} 个` : '';
      notify(`已导入 ${res.imported} 个生图模型${skippedNote}`);
      setModalOpen(false);
      load();
    } catch (err: any) {
      notify(err.message, true);
    } finally {
      setImportingAll(false);
    }
  };

  const channelOptions = [
    { value: '', label: '自动匹配渠道池（按模型名路由）' },
    ...channels.map((c) => ({
      value: c.id,
      label: `${c.name} · ${c.baseUrl.replace(/^https?:\/\//, '').slice(0, 32)}`,
    })),
  ];

  const channelNameOf = (id: string) => channels.find((c) => c.id === id)?.name || '';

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
      <PageHeader
        title="生图模型管理"
        description="从渠道选取生图模型上架销售：选择渠道拉取模型 → 设置对外名称与单张积分"
        actions={
          <Button size="sm" onClick={openNew} className="gap-1.5 text-xs">
            <Plus className="size-3.5" />
            新增模型
          </Button>
        }
      />

      <Panel className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className={TABLE_HEAD_CLS}>
              <tr>
                <th className="px-4 py-3">对外模型</th>
                <th className="px-4 py-3">标签</th>
                <th className="px-4 py-3">单张基础积分</th>
                <th className="px-4 py-3">上游路由 / 重定向</th>
                <th className="px-4 py-3">上架</th>
                <th className="px-4 py-3 text-end">操作</th>
              </tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {models.map((m) => (
                <tr key={m.id} className="hover:bg-surface-hover transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <ModelIdentityTile id={m.id} size="sm" className="rounded-lg" />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-text-primary font-semibold">{m.name}</span>
                          <span className="bg-surface-secondary text-text-secondary rounded px-1.5 py-0.5 font-mono text-[11px]">
                            {m.id}
                          </span>
                        </div>
                        <div className="text-text-secondary mt-0.5 text-[11px]">{m.description}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill tone="info">{m.badge || '通用'}</StatusPill>
                  </td>
                  <td className="px-4 py-3 font-semibold tabular-nums">
                    <StatusPill tone="warning">{m.baseCredits} 积分</StatusPill>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-text-secondary flex flex-wrap items-center gap-1.5">
                      {m.channelId ? (
                        <StatusPill tone="info">
                          {channelNameOf(m.channelId) || m.channelId}
                        </StatusPill>
                      ) : m.upstreamUrl ? (
                        <span className="max-w-[160px] truncate">{m.upstreamUrl}</span>
                      ) : (
                        <span>渠道池自动匹配</span>
                      )}
                      {m.upstreamModel && (
                        <>
                          <ArrowRight className="size-3 shrink-0" />
                          <StatusPill tone="neutral">{m.upstreamModel}</StatusPill>
                        </>
                      )}
                      {m.dialect === 'venice' && <StatusPill tone="warning">Venice 原生</StatusPill>}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Switch
                      checked={m.enabled !== false}
                      onCheckedChange={async () => {
                        await api('/billing/admin/image-models', {
                          method: 'POST',
                          body: JSON.stringify({ ...m, enabled: m.enabled === false }),
                        });
                        load();
                      }}
                      aria-label={`切换模型 ${m.name} 上架状态`}
                    />
                  </td>
                  <td className="px-4 py-3 text-end">
                    <div className="inline-flex gap-1">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => openEdit(m)}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button size="icon-sm" variant="destructive-soft" onClick={() => setDeleteId(m.id)}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {models.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <EmptyState icon={ImageIcon} title="暂无生图模型" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <OGDialog open={modalOpen} onOpenChange={setModalOpen}>
        <OGDialogContent className="w-11/12 max-w-xl p-5">
          <OGDialogHeader>
            <OGDialogTitle>配置生图模型</OGDialogTitle>
          </OGDialogHeader>
          <form onSubmit={handleSave} autoComplete="off" className="mt-3 space-y-3 text-xs">
            <div className="border-border-light bg-surface-secondary/40 space-y-3 rounded-xl border p-3">
              <div className="text-text-primary text-xs font-semibold">第一步 · 选择上游渠道</div>
              <Dropdown
                value={form.channelId}
                onChange={(val) => handlePickChannel(val)}
                variant="field"
                ariaLabel="选择上游渠道"
                options={channelOptions}
              />
              <div className="text-text-primary text-xs font-semibold">第二步 · 选择要上架的模型</div>
              {fetchingUpstream ? (
                <div className="text-text-secondary flex items-center gap-2 text-xs">
                  <Spinner className="size-3.5" />
                  正在从渠道拉取生图模型...
                </div>
              ) : upstreamOptions.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                    {upstreamOptions.map((m) => {
                      const picked = form.upstreamModel === m;
                      return (
                        <button
                          type="button"
                          key={m}
                          onClick={() => handlePickUpstream(m)}
                          className={cn(
                            'rounded-lg border px-2 py-1 font-mono text-xs transition-colors',
                            picked
                              ? 'border-border-heavy bg-surface-primary text-text-primary font-medium shadow-xs'
                              : 'border-border-light text-text-secondary hover:bg-surface-hover hover:text-text-primary',
                          )}
                        >
                          {m}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-text-muted text-xs">
                      点芯片上架单个，或一键导入全部（默认 {form.baseCredits || 20} 积分/张）
                    </span>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={!form.channelId || importingAll}
                      onClick={handleImportAll}
                      className="shrink-0 gap-1"
                    >
                      {importingAll ? <Spinner className="size-3" /> : <Download className="size-3" />}
                      一键导入全部
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-text-muted text-xs">
                  {form.channelId
                    ? '该渠道未返回生图模型列表，请在下方手动填写上游模型名'
                    : '选择渠道后可一键拉取其生图模型；也可以不选渠道、直接填写'}
                </p>
              )}
              <div>
                <label className="text-text-secondary mb-1 block">上游真实模型名</label>
                <Input
                  name="img_upstream_model"
                  autoComplete="off"
                  placeholder="如 lustify-v7 / flux-pro（点上方芯片自动填入）"
                  value={form.upstreamModel}
                  onChange={(e) => setForm({ ...form, upstreamModel: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">对外模型 ID（唯一，用于调用）</label>
                <Input
                  name="img_model_id"
                  autoComplete="off"
                  required
                  placeholder="选中模型后自动预填"
                  value={form.id}
                  onChange={(e) => setForm({ ...form, id: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">展示名称</label>
                <Input
                  name="img_model_name"
                  autoComplete="off"
                  required
                  placeholder="如 Lustify V7（无审查）"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">定位标签</label>
                <Input
                  name="img_model_badge"
                  autoComplete="off"
                  placeholder="商业级"
                  value={form.badge}
                  onChange={(e) => setForm({ ...form, badge: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">基础积分 / 张</label>
                <Input
                  type="number"
                  required
                  value={form.baseCredits}
                  onChange={(e) => setForm({ ...form, baseCredits: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">简介说明</label>
              <Input
                name="img_model_desc"
                autoComplete="off"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="text-text-secondary hover:text-text-primary inline-flex items-center gap-1 text-xs transition-colors"
            >
              <ChevronDown className={cn('size-3.5 transition-transform', advancedOpen && 'rotate-180')} />
              高级设置：独立上游 / 协议 / 扩展参数（一般无需修改，路由自动走所选渠道）
            </button>
            {advancedOpen && (
            <>
            <div>
              <label className="text-text-secondary mb-1 block">独立上游 URL（留空自动匹配渠道池）</label>
              <Input
                name="img_upstream_url"
                autoComplete="off"
                placeholder="https://.../v1"
                value={form.upstreamUrl}
                onChange={(e) => setForm({ ...form, upstreamUrl: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">上游协议</label>
                <Dropdown
                  value={form.dialect}
                  onChange={(val) => setForm((f) => ({ ...f, dialect: val }))}
                  variant="field"
                  ariaLabel="选择上游生图协议"
                  options={[
                    { value: 'auto', label: '自动识别（按 URL）' },
                    { value: 'openai', label: 'OpenAI /images/generations' },
                    { value: 'venice', label: 'Venice 原生 /image/generate' },
                  ]}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">独立 API Key（可选）</label>
                <Input
                  name="img_upstream_key"
                  type="password"
                  autoComplete="new-password"
                  placeholder="留空保持原配置"
                  value={form.apiKey}
                  onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">上游扩展参数（JSON，可选）</label>
              <Textarea
                rows={2}
                variant="code"
                value={form.extraParams}
                onChange={(e) => setForm({ ...form, extraParams: e.target.value })}
                placeholder={'Venice 示例：{"safe_mode": false, "cfg_scale": 7, "seed": 123}；OpenAI 示例：{"moderation": "low"}'}
              />
              <p className="text-text-muted mt-1 text-xs">
                Venice 原生协议默认 safe_mode=false、hide_watermark=true；此处填写可逐模型覆盖。
              </p>
            </div>
            </>
            )}
            <OGDialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                取消
              </Button>
              <Button type="submit" size="sm">
                保存模型
              </Button>
            </OGDialogFooter>
          </form>
        </OGDialogContent>
      </OGDialog>

      <ConfirmDialog
        open={Boolean(deleteId)}
        destructive
        title="删除生图模型"
        description={`确认删除生图模型「${deleteId}」？`}
        confirmLabel="确认删除"
        onConfirm={async () => {
          if (!deleteId) return;
          await api(`/billing/admin/image-models/${encodeURIComponent(deleteId)}`, { method: 'DELETE' });
          notify('模型已删除');
          setDeleteId(null);
          load();
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}

export function PlansTab({ api, notify }: AdminTabProps) {
  const [plans, setPlans] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState({
    id: '',
    name: '',
    type: 'credits',
    priceCny: '19.9',
    originalPriceCny: '',
    credits: '20000',
    grantGroup: '',
    durationDays: '0',
    badge: '',
    features: '',
    description: '',
    sortOrder: '10',
  });

  const load = useCallback(async () => {
    try {
      const [p, g] = await Promise.all([api('/billing/admin/plans'), api('/billing/admin/groups')]);
      setPlans(p.plans || []);
      setGroups(g.groups || []);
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
        body: JSON.stringify({
          ...form,
          priceCny: Number(form.priceCny),
          originalPriceCny: form.originalPriceCny ? Number(form.originalPriceCny) : null,
          credits: Number(form.credits),
          grantGroup: form.grantGroup === 'none' ? '' : form.grantGroup,
          durationDays: Number(form.durationDays || 0),
          sortOrder: Number(form.sortOrder || 10),
          features: form.features
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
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
      <PageHeader
        title="充值套餐与会员订阅"
        description="支持积分充值包与自动升级会员分组的订阅周期商品（购买后自动升组与延期）"
        actions={
          <Button
            size="sm"
            onClick={() => {
              setForm({
                id: '',
                name: '',
                type: 'credits',
                priceCny: '29.9',
                originalPriceCny: '',
                credits: '35000',
                grantGroup: 'none',
                durationDays: '30',
                badge: '',
                features: '',
                description: '',
                sortOrder: '10',
              });
              setModalOpen(true);
            }}
            className="gap-1.5 text-xs"
          >
            <Plus className="size-3.5" />
            新增套餐
          </Button>
        }
      />

      <Panel className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className={TABLE_HEAD_CLS}>
              <tr>
                <th className="px-4 py-3">套餐 / ID</th>
                <th className="px-4 py-3">类型</th>
                <th className="px-4 py-3">售价</th>
                <th className="px-4 py-3">到账积分</th>
                <th className="px-4 py-3">绑定会员权益</th>
                <th className="px-4 py-3">上架</th>
                <th className="px-4 py-3 text-end">操作</th>
              </tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {plans.map((p) => (
                <tr key={p.id} className="hover:bg-surface-hover transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-text-primary font-semibold">{p.name}</span>
                      {p.badge && <StatusPill tone="info">{p.badge}</StatusPill>}
                    </div>
                    <div className="text-text-secondary mt-0.5 font-mono text-[11px]">{p.id}</div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill tone={p.type === 'subscription' ? 'info' : 'neutral'}>
                      {p.type === 'subscription' ? '会员订阅' : '积分包'}
                    </StatusPill>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    <span className="text-status-success font-semibold">{fmtCurrency(p.priceCny)}</span>
                    {p.originalPriceCny && (
                      <span className="text-text-muted ml-1.5 line-through">{fmtCurrency(p.originalPriceCny)}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-semibold tabular-nums">
                    <StatusPill tone="info">{p.credits.toLocaleString()}</StatusPill>
                  </td>
                  <td className="px-4 py-3">
                    {p.grantGroup ? (
                      <StatusPill tone="success">
                        升组 {p.grantGroup} {p.durationDays > 0 ? `· ${p.durationDays}天` : '· 永久'}
                      </StatusPill>
                    ) : (
                      <span className="text-text-muted">-</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Switch
                      checked={p.enabled !== false}
                      onCheckedChange={async () => {
                        await api('/billing/admin/plans', {
                          method: 'POST',
                          body: JSON.stringify({ ...p, enabled: p.enabled === false }),
                        });
                        load();
                      }}
                      aria-label={`切换套餐 ${p.name} 上架状态`}
                    />
                  </td>
                  <td className="px-4 py-3 text-end">
                    <div className="inline-flex gap-1">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => {
                          setForm({
                            id: p.id,
                            name: p.name,
                            type: p.type || 'credits',
                            priceCny: String(p.priceCny),
                            originalPriceCny: p.originalPriceCny ? String(p.originalPriceCny) : '',
                            credits: String(p.credits),
                            grantGroup: p.grantGroup || 'none',
                            durationDays: String(p.durationDays ?? 0),
                            badge: p.badge || '',
                            features: Array.isArray(p.features) ? p.features.join('\n') : '',
                            description: p.description || '',
                            sortOrder: String(p.sortOrder ?? 10),
                          });
                          setModalOpen(true);
                        }}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button size="icon-sm" variant="destructive-soft" onClick={() => setDeleteId(p.id)}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {plans.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState icon={Package} title="暂无充值套餐" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <OGDialog open={modalOpen} onOpenChange={setModalOpen}>
        <OGDialogContent className="w-11/12 max-w-lg p-5">
          <OGDialogHeader>
            <OGDialogTitle>配置套餐与订阅商品</OGDialogTitle>
          </OGDialogHeader>
          <form onSubmit={handleSave} className="mt-3 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">套餐 ID</label>
                <Input
                  required
                  placeholder="如 pack_vip_month"
                  value={form.id}
                  onChange={(e) => setForm({ ...form, id: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">商品类型</label>
                <Dropdown
                  value={form.type}
                  onChange={(val) => setForm({ ...form, type: val })}
                  variant="field"
                  ariaLabel="选择商品类型"
                  options={[
                    { value: 'credits', label: '纯积分充值包' },
                    { value: 'subscription', label: '会员周期订阅' },
                  ]}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">套餐名称</label>
                <Input
                  required
                  placeholder="VIP 月卡"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">角标徽章（可选）</label>
                <Input
                  placeholder="如 热销 / 推荐"
                  value={form.badge}
                  onChange={(e) => setForm({ ...form, badge: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-text-secondary mb-1 block">现价 (¥)</label>
                <Input
                  type="number"
                  step="0.01"
                  required
                  value={form.priceCny}
                  onChange={(e) => setForm({ ...form, priceCny: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">划线原价 (¥)</label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="可选"
                  value={form.originalPriceCny}
                  onChange={(e) => setForm({ ...form, originalPriceCny: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">赠送积分</label>
                <Input
                  type="number"
                  required
                  value={form.credits}
                  onChange={(e) => setForm({ ...form, credits: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">购买后自动升级分组</label>
                <Dropdown
                  value={form.grantGroup || 'none'}
                  onChange={(val) => setForm({ ...form, grantGroup: val })}
                  variant="field"
                  ariaLabel="选择绑定分组"
                  options={[
                    { value: 'none', label: '不变更用户分组' },
                    ...groups.map((g) => ({ value: g.id, label: `${g.name} (${Math.round((g.discount || 1) * 100)}%)` })),
                  ]}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">会员有效期（天，0=永久）</label>
                <Input
                  type="number"
                  min="0"
                  value={form.durationDays}
                  onChange={(e) => setForm({ ...form, durationDays: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">简介说明</label>
              <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">权益亮点列表（每行一条）</label>
              <Textarea
                rows={3}
                value={form.features}
                onChange={(e) => setForm({ ...form, features: e.target.value })}
                placeholder={'全站模型享 8 折计费\n每日免费签到 500 积分'}
              />
            </div>
            <OGDialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                取消
              </Button>
              <Button type="submit" size="sm">
                保存套餐
              </Button>
            </OGDialogFooter>
          </form>
        </OGDialogContent>
      </OGDialog>

      <ConfirmDialog
        open={Boolean(deleteId)}
        destructive
        title="删除充值套餐"
        description={`确认删除套餐「${deleteId}」？`}
        confirmLabel="确认删除"
        onConfirm={async () => {
          if (!deleteId) return;
          await api(`/billing/admin/plans/${encodeURIComponent(deleteId)}`, { method: 'DELETE' });
          notify('套餐已删除');
          setDeleteId(null);
          load();
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}

export function CouponsTab({ api, notify }: AdminTabProps) {
  const [coupons, setCoupons] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteCode, setDeleteCode] = useState<string | null>(null);
  const [form, setForm] = useState({
    code: '',
    discountType: 'percent',
    discountValue: '20',
    minAmountCny: '0',
    maxUses: '100',
    expiresAt: '',
    note: '',
  });

  const load = useCallback(async () => {
    try {
      const data = await api('/billing/admin/coupons');
      setCoupons(data.coupons || []);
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
      await api('/billing/admin/coupons', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          discountValue: Number(form.discountValue),
          minAmountCny: Number(form.minAmountCny || 0),
          maxUses: Number(form.maxUses || 0),
          expiresAt: form.expiresAt || null,
        }),
      });
      notify('优惠券已保存');
      setModalOpen(false);
      load();
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="优惠券与促销"
        description="创建折扣码或立减券，下单结算自动抵扣金额并校验限额与有效期"
        actions={
          <Button
            size="sm"
            onClick={() => {
              setForm({
                code: '',
                discountType: 'percent',
                discountValue: '20',
                minAmountCny: '0',
                maxUses: '100',
                expiresAt: '',
                note: '',
              });
              setModalOpen(true);
            }}
            className="gap-1.5 text-xs"
          >
            <Plus className="size-3.5" />
            新建优惠券
          </Button>
        }
      />

      <Panel className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className={TABLE_HEAD_CLS}>
              <tr>
                <th className="px-4 py-3">优惠码</th>
                <th className="px-4 py-3">优惠力度</th>
                <th className="px-4 py-3">门槛</th>
                <th className="px-4 py-3">已用 / 上限</th>
                <th className="px-4 py-3">过期时间</th>
                <th className="px-4 py-3">启用</th>
                <th className="px-4 py-3 text-end">操作</th>
              </tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {coupons.map((c) => (
                <tr key={c.code} className="hover:bg-surface-hover transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-mono font-semibold">{c.code}</div>
                    {c.note && <div className="text-text-secondary text-[11px]">{c.note}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill tone="success">
                      {c.discountType === 'fixed' ? `立减 ¥${c.discountValue}` : `减 ${c.discountValue}%`}
                    </StatusPill>
                  </td>
                  <td className="text-text-secondary px-4 py-3 tabular-nums">
                    {c.minAmountCny > 0 ? `满 ¥${c.minAmountCny}` : '无门槛'}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {c.usedCount || 0} / {c.maxUses > 0 ? c.maxUses : '∞'}
                  </td>
                  <td className="text-text-secondary px-4 py-3 tabular-nums">
                    {c.expiresAt ? fmtShortDate(c.expiresAt) : '长期有效'}
                  </td>
                  <td className="px-4 py-3">
                    <Switch
                      checked={c.enabled !== false}
                      onCheckedChange={async () => {
                        await api('/billing/admin/coupons', {
                          method: 'POST',
                          body: JSON.stringify({ ...c, enabled: c.enabled === false }),
                        });
                        load();
                      }}
                      aria-label={`切换优惠券 ${c.code} 状态`}
                    />
                  </td>
                  <td className="px-4 py-3 text-end">
                    <Button size="icon-sm" variant="destructive-soft" onClick={() => setDeleteCode(c.code)}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
              {coupons.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState icon={Tag} title="暂无优惠券" description="点击右上角创建营销优惠码" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <OGDialog open={modalOpen} onOpenChange={setModalOpen}>
        <OGDialogContent className="w-11/12 max-w-md p-5">
          <OGDialogHeader>
            <OGDialogTitle>新建优惠券</OGDialogTitle>
          </OGDialogHeader>
          <form onSubmit={handleSave} className="mt-3 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">优惠码（自动大写）</label>
                <Input
                  required
                  placeholder="WELCOME20"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">优惠类型</label>
                <Dropdown
                  value={form.discountType}
                  onChange={(val) => setForm({ ...form, discountType: val })}
                  variant="field"
                  ariaLabel="选择优惠类型"
                  options={[
                    { value: 'percent', label: '百分比折扣 (% OFF)' },
                    { value: 'fixed', label: '固定立减 (¥)' },
                  ]}
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-text-secondary mb-1 block">
                  {form.discountType === 'fixed' ? '立减金额 (¥)' : '折扣力度 (%)'}
                </label>
                <Input
                  type="number"
                  step="0.1"
                  required
                  value={form.discountValue}
                  onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">最低消费 (¥)</label>
                <Input
                  type="number"
                  min="0"
                  value={form.minAmountCny}
                  onChange={(e) => setForm({ ...form, minAmountCny: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">总次数 (0=不限)</label>
                <Input
                  type="number"
                  min="0"
                  value={form.maxUses}
                  onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-text-secondary mb-1 block">到期日期（可选）</label>
                <Input
                  type="date"
                  value={form.expiresAt}
                  onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">活动备注</label>
                <Input
                  placeholder="新客首单活动"
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                />
              </div>
            </div>
            <OGDialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                取消
              </Button>
              <Button type="submit" size="sm">
                保存优惠券
              </Button>
            </OGDialogFooter>
          </form>
        </OGDialogContent>
      </OGDialog>

      <ConfirmDialog
        open={Boolean(deleteCode)}
        destructive
        title="删除优惠券"
        description={`确认删除优惠券「${deleteCode}」？`}
        confirmLabel="确认删除"
        onConfirm={async () => {
          if (!deleteCode) return;
          await api(`/billing/admin/coupons/${encodeURIComponent(deleteCode)}`, { method: 'DELETE' });
          notify('优惠券已删除');
          setDeleteCode(null);
          load();
        }}
        onCancel={() => setDeleteCode(null)}
      />
    </div>
  );
}

export function CodesTab({ api, notify }: AdminTabProps) {
  const [codes, setCodes] = useState<any[]>([]);
  const [batches, setBatches] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [filter, setFilter] = useState('all');
  const [batchFilter, setBatchFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [generated, setGenerated] = useState<string[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [revokeCode, setRevokeCode] = useState<string | null>(null);
  const [form, setForm] = useState({ prefix: 'BC', batch: '', credits: '10000', count: '10', expiresAt: '' });

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        status: filter === 'all' ? '' : filter,
        batch: batchFilter === 'all' ? '' : batchFilter,
        q: query,
        page: String(page),
        limit: '25',
      });
      const data = await api(`/billing/admin/codes?${qs.toString()}`);
      setCodes(data.codes || []);
      setBatches(data.batches || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
    } catch (e: any) {
      notify(e.message, true);
    }
  }, [api, notify, filter, batchFilter, query, page]);

  useEffect(() => {
    load();
  }, [load]);

  const exportCsv = () => {
    const csv = [
      'code,batch,credits,status,usedBy,expiresAt,createdAt',
      ...codes.map(
        (c) =>
          `${c.code},${c.batch || ''},${c.credits},${c.status},${c.usedBy || ''},${c.expiresAt || ''},${c.createdAt || ''}`,
      ),
    ].join('\n');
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
      <PageHeader
        title="兑换码管理"
        description="支持批次管理、过期时间控制与发卡 CSV 导出"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={exportCsv} className="gap-1.5 text-xs">
              <Download className="size-3.5" />
              导出当前页
            </Button>
            <Button size="sm" onClick={() => setModalOpen(true)} className="gap-1.5 text-xs">
              <Plus className="size-3.5" />
              批量生成
            </Button>
          </>
        }
      />

      {generated.length > 0 && (
        <Panel className="space-y-2 p-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-text-primary font-semibold">刚刚生成的 {generated.length} 张卡密</span>
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                navigator.clipboard.writeText(generated.join('\n'));
                notify('已复制到剪贴板');
              }}
              className="gap-1"
            >
              <Copy className="size-3" />
              复制全部
            </Button>
          </div>
          <pre className="bg-surface-secondary border-border-light max-h-40 overflow-y-auto rounded-lg border p-3 font-mono">
            {generated.join('\n')}
          </pre>
        </Panel>
      )}

      <Panel className="overflow-hidden p-0">
        <div className="border-border-light flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="搜索卡密 / 批次 / 使用者..."
                className="h-8 w-52 pl-8 text-xs"
              />
            </div>
            <Dropdown
              value={filter}
              onChange={(val) => {
                setFilter(val);
                setPage(1);
              }}
              variant="compact"
              ariaLabel="按状态筛选卡密"
              options={[
                { value: 'all', label: '全部状态' },
                { value: 'unused', label: '未使用' },
                { value: 'used', label: '已使用' },
              ]}
            />
            {batches.length > 0 && (
              <Dropdown
                value={batchFilter}
                onChange={(val) => {
                  setBatchFilter(val);
                  setPage(1);
                }}
                variant="compact"
                ariaLabel="按批次筛选"
                options={[
                  { value: 'all', label: '全部批次' },
                  ...batches.map((b) => ({ value: b, label: b })),
                ]}
              />
            )}
          </div>
          <span className="text-text-secondary text-xs tabular-nums">共 {total} 张</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className={TABLE_HEAD_CLS}>
              <tr>
                <th className="px-4 py-3">兑换码</th>
                <th className="px-4 py-3">批次</th>
                <th className="px-4 py-3">面额积分</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-4 py-3">使用者</th>
                <th className="px-4 py-3">有效期</th>
                <th className="px-4 py-3">生成时间</th>
                <th className="px-4 py-3 text-end">操作</th>
              </tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {codes.map((c) => {
                const isExpired = c.status === 'unused' && c.expiresAt && new Date(c.expiresAt) <= new Date();
                return (
                  <tr key={c.code} className="hover:bg-surface-hover transition-colors">
                    <td className="px-4 py-3 font-mono font-medium">{c.code}</td>
                    <td className="text-text-secondary px-4 py-3">{c.batch || '-'}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums">{c.credits.toLocaleString()}</td>
                    <td className="px-4 py-3">
                      <StatusPill tone={isExpired ? 'warning' : c.status === 'unused' ? 'success' : 'neutral'} dot>
                        {isExpired ? '已过期' : c.status === 'unused' ? '未使用' : '已使用'}
                      </StatusPill>
                    </td>
                    <td className="text-text-secondary px-4 py-3 font-mono text-[11px]">{c.usedBy || '-'}</td>
                    <td className="text-text-secondary px-4 py-3 tabular-nums">
                      {c.expiresAt ? fmtShortDate(c.expiresAt) : '永久'}
                    </td>
                    <td className="text-text-secondary px-4 py-3 whitespace-nowrap tabular-nums">
                      {fmtDate(c.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-end">
                      {c.status === 'unused' && (
                        <Button size="xs" variant="destructive-soft" onClick={() => setRevokeCode(c.code)}>
                          作废
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {codes.length === 0 && (
                <tr>
                  <td colSpan={8}>
                    <EmptyState icon={Ticket} title="暂无卡密记录" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
      </Panel>

      <OGDialog open={modalOpen} onOpenChange={setModalOpen}>
        <OGDialogContent className="w-11/12 max-w-sm p-5">
          <OGDialogHeader>
            <OGDialogTitle>批量生成卡密</OGDialogTitle>
          </OGDialogHeader>
          <div className="mt-3 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-text-secondary mb-1 block">前缀</label>
                <Input value={form.prefix} onChange={(e) => setForm({ ...form, prefix: e.target.value })} />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">批次标签（可选）</label>
                <Input
                  placeholder="如 双十一活动"
                  value={form.batch}
                  onChange={(e) => setForm({ ...form, batch: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-text-secondary mb-1 block">单张面额积分</label>
                <Input type="number" value={form.credits} onChange={(e) => setForm({ ...form, credits: e.target.value })} />
              </div>
              <div>
                <label className="text-text-secondary mb-1 block">数量（1-100）</label>
                <Input type="number" value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="text-text-secondary mb-1 block">有效期截止日（可选）</label>
              <Input
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              />
            </div>
            <OGDialogFooter className="pt-2">
              <Button variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                取消
              </Button>
              <Button
                size="sm"
                onClick={async () => {
                  try {
                    const d = await api('/billing/admin/codes', {
                      method: 'POST',
                      body: JSON.stringify({
                        prefix: form.prefix,
                        batch: form.batch,
                        credits: Number(form.credits),
                        count: Number(form.count),
                        expiresAt: form.expiresAt || null,
                      }),
                    });
                    setGenerated(d.codes || []);
                    notify(`已生成 ${(d.codes || []).length} 张卡密`);
                    setModalOpen(false);
                    load();
                  } catch (e: any) {
                    notify(e.message, true);
                  }
                }}
              >
                生成
              </Button>
            </OGDialogFooter>
          </div>
        </OGDialogContent>
      </OGDialog>

      <ConfirmDialog
        open={Boolean(revokeCode)}
        destructive
        title="作废兑换码"
        description={`确认作废卡密「${revokeCode}」？作废后将无法再被兑换。`}
        confirmLabel="确认作废"
        onConfirm={async () => {
          if (!revokeCode) return;
          await api(`/billing/admin/codes/${encodeURIComponent(revokeCode)}`, { method: 'DELETE' });
          notify('卡密已作废');
          setRevokeCode(null);
          load();
        }}
        onCancel={() => setRevokeCode(null)}
      />
    </div>
  );
}

export function OrdersTab({ api, notify }: AdminTabProps) {
  const [orders, setOrders] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [actionTarget, setActionTarget] = useState<{ kind: 'fulfill' | 'cancel'; order: any } | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        status: filter === 'all' ? '' : filter,
        q: query,
        page: String(page),
        limit: '25',
      });
      const data = await api(`/billing/admin/orders?${qs.toString()}`);
      setOrders(data.orders || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
    } catch (e: any) {
      notify(e.message, true);
    }
  }, [api, notify, filter, query, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="订单与财务对账"
        description="按订单号或用户邮箱搜索，支持待支付订单手动补单与关闭"
      />

      <Panel className="overflow-hidden p-0">
        <div className="border-border-light flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="搜索订单号 / 用户邮箱 / 套餐..."
                className="h-8 w-60 pl-8 text-xs"
              />
            </div>
            <Dropdown
              value={filter}
              onChange={(val) => {
                setFilter(val);
                setPage(1);
              }}
              variant="compact"
              ariaLabel="按订单状态筛选"
              options={[
                { value: 'all', label: '全部状态' },
                { value: 'pending', label: '待支付' },
                { value: 'paid', label: '已支付' },
                { value: 'cancelled', label: '已关闭' },
              ]}
            />
          </div>
          <span className="text-text-secondary text-xs tabular-nums">共 {total} 笔</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className={TABLE_HEAD_CLS}>
              <tr>
                <th className="px-4 py-3">订单号</th>
                <th className="px-4 py-3">用户</th>
                <th className="px-4 py-3">套餐 / 优惠券</th>
                <th className="px-4 py-3">实付金额</th>
                <th className="px-4 py-3">积分</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-4 py-3">下单时间</th>
                <th className="px-4 py-3 text-end">操作</th>
              </tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {orders.map((o) => {
                const statusTone = o.status === 'paid' ? 'success' : o.status === 'cancelled' ? 'neutral' : 'warning';
                const statusLabel = o.status === 'paid' ? '已支付' : o.status === 'cancelled' ? '已关闭' : '待支付';
                return (
                  <tr key={o.orderId} className="hover:bg-surface-hover transition-colors">
                    <td className="px-4 py-3 font-mono font-medium">{o.orderId}</td>
                    <td className="px-4 py-3">
                      <div className="text-text-primary font-medium">{o.userEmail || o.userName || o.userId}</div>
                      {o.userEmail && (
                        <div className="text-text-muted font-mono text-[10px]">{o.userId}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div>{o.planId}</div>
                      {o.couponCode && <StatusPill tone="info">券 {o.couponCode}</StatusPill>}
                    </td>
                    <td className="text-status-success px-4 py-3 font-semibold tabular-nums">
                      {fmtCurrency(o.amountCny)}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{Number(o.credits || 0).toLocaleString()}</td>
                    <td className="px-4 py-3">
                      <StatusPill tone={statusTone} dot>
                        {statusLabel}
                      </StatusPill>
                    </td>
                    <td className="text-text-secondary px-4 py-3 whitespace-nowrap tabular-nums">
                      {fmtDate(o.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-end">
                      {o.status === 'pending' && (
                        <div className="inline-flex gap-1.5">
                          <Button
                            size="xs"
                            variant="default"
                            onClick={() => setActionTarget({ kind: 'fulfill', order: o })}
                          >
                            补单
                          </Button>
                          <Button
                            size="xs"
                            variant="destructive-soft"
                            onClick={() => setActionTarget({ kind: 'cancel', order: o })}
                          >
                            关闭
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {orders.length === 0 && (
                <tr>
                  <td colSpan={8}>
                    <EmptyState icon={Receipt} title="暂无订单记录" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
      </Panel>

      <ConfirmDialog
        open={Boolean(actionTarget)}
        destructive={actionTarget?.kind === 'cancel'}
        title={actionTarget?.kind === 'fulfill' ? '手动确认收款并补单' : '关闭待支付订单'}
        description={
          actionTarget?.kind === 'fulfill'
            ? `确认向用户发放订单 ${actionTarget?.order.orderId} 的 ${actionTarget?.order.credits?.toLocaleString()} 积分及关联会员权益？`
            : `确认关闭订单 ${actionTarget?.order.orderId}？`
        }
        confirmLabel={actionTarget?.kind === 'fulfill' ? '确认补单' : '确认关闭'}
        onConfirm={async () => {
          if (!actionTarget) return;
          try {
            if (actionTarget.kind === 'fulfill') {
              await api(`/billing/admin/orders/${encodeURIComponent(actionTarget.order.orderId)}/fulfill`, {
                method: 'POST',
              });
              notify('补单成功');
            } else {
              await api(`/billing/admin/orders/${encodeURIComponent(actionTarget.order.orderId)}/cancel`, {
                method: 'POST',
              });
              notify('订单已关闭');
            }
            setActionTarget(null);
            load();
          } catch (e: any) {
            notify(e.message, true);
          }
        }}
        onCancel={() => setActionTarget(null)}
      />
    </div>
  );
}
