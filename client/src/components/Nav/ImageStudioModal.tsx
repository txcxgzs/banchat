import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { QueryKeys } from 'librechat-data-provider';
import { Button, OGDialog, OGDialogContent, OGDialogHeader, OGDialogTitle } from '@librechat/client';
import { Copy, Download, Loader2, Maximize2, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import type { RefObject } from 'react';
import { useAuthContext } from '~/hooks/AuthContext';
import { cn } from '~/utils';
import { StatusPill } from '~/components/Admin/types';
import { ModelIdentityTile } from '~/components/Studio/modelIdentity';

type ImageModel = {
  id: string;
  name: string;
  badge: string;
  description: string;
  baseCredits: number;
};

type GeneratedImage = {
  url: string;
  revisedPrompt?: string | null;
};

type ImageTask = {
  taskId: string;
  prompt: string;
  style?: string;
  modelId: string;
  size: string;
  quality: string;
  count: number;
  creditsCost: number;
  status: 'processing' | 'completed' | 'failed';
  images: GeneratedImage[];
  error?: string | null;
  createdAt: string;
};

const RATIOS = [
  { id: '1024x1024', label: '1:1', desc: '方图', mult: 1.0 },
  { id: '1792x1024', label: '16:9', desc: '横屏', mult: 1.25 },
  { id: '1024x1792', label: '9:16', desc: '竖屏', mult: 1.25 },
  { id: '1536x1024', label: '3:2', desc: '摄影', mult: 1.2 },
  { id: '1024x1536', label: '2:3', desc: '海报', mult: 1.2 },
];

const TEMPLATES = [
  { label: '电商白底图', prompt: '极简高端护肤品玻璃瓶，纯白影棚背景，柔和商业布光，高清质感，8k' },
  { label: '小红书封面', prompt: '治愈系桌面美学，拿铁咖啡与笔记本，温暖午后阳光，胶片色调' },
  { label: '二次元头像', prompt: '精致日系二次元少女半身像，樱花飘落，通透光影，新海诚画风' },
  { label: '3D 科技图标', prompt: '磨砂玻璃质感 3D 立体图标，渐变蓝紫色光效，深色干净背景，Octane 渲染' },
];

const STYLES = [
  { label: '写实摄影', value: 'photorealistic, cinematic lighting, 8k uhd, sharp focus' },
  { label: '商业产品', value: 'minimalist commercial product photography, studio lighting, clean background' },
  { label: '二次元', value: 'anime illustration, vibrant colors, crisp lineart, makoto shinkai style' },
  { label: '3D 渲染', value: 'octane render, 3d isometric art, soft global illumination, blender' },
  { label: '赛博朋克', value: 'cyberpunk neon lights, futuristic city, atmospheric rain, high contrast' },
];

export function ImageStudioModal({
  open,
  onOpenChange,
  triggerRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef?: RefObject<HTMLButtonElement | HTMLDivElement | null>;
}) {
  const { token } = useAuthContext();
  const queryClient = useQueryClient();

  const [models, setModels] = useState<ImageModel[]>([]);
  const [templates, setTemplates] = useState(TEMPLATES);
  const [modelId, setModelId] = useState('');
  const [size, setSize] = useState('1024x1024');
  const [quality, setQuality] = useState<'standard' | 'hd'>('standard');
  const [count, setCount] = useState(1);
  const [style, setStyle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [referenceImage, setReferenceImage] = useState('');

  const [tasks, setTasks] = useState<ImageTask[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const estimatedCost = useMemo(() => {
    const m = models.find((x) => x.id === modelId);
    const r = RATIOS.find((x) => x.id === size);
    const qMult = quality === 'hd' ? 1.5 : 1.0;
    const base = m ? m.baseCredits : 10;
    const unit = Math.ceil(base * (r ? r.mult : 1.0) * qMult);
    return unit * count;
  }, [models, modelId, size, quality, count]);

  const loadStudio = useCallback(async () => {
    if (!token) return;
    try {
      const [mRes, gRes, cRes] = await Promise.all([
        fetch('/billing/images/models'),
        fetch('/billing/images/gallery?limit=24', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/billing/public-config'),
      ]);
      if (mRes.ok) {
        const data = await mRes.json();
        const list: ImageModel[] = data.models ?? [];
        setModels(list);
        if (list.length > 0 && !list.some((m) => m.id === modelId)) {
          setModelId(list[0].id);
        }
      }
      if (gRes.ok) {
        const data = await gRes.json();
        setTasks(data.tasks ?? []);
      }
      if (cRes.ok) {
        const data = await cRes.json();
        if (Array.isArray(data.imageTemplates) && data.imageTemplates.length) {
          setTemplates(data.imageTemplates);
        }
      }
    } catch {
      /* Billing service may be offline in local dev */
    }
  }, [token]);

  useEffect(() => {
    if (open) {
      setErrorMsg('');
      loadStudio();
    }
  }, [open, loadStudio]);

  // Poll any processing tasks every 2s
  useEffect(() => {
    if (!open || !token) return;
    const processing = tasks.filter((t) => t.status === 'processing');
    if (processing.length === 0) return;

    const timer = setInterval(async () => {
      let changed = false;
      const updates = await Promise.all(
        processing.map(async (t) => {
          try {
            const res = await fetch(`/billing/images/tasks/${t.taskId}`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (!res.ok) return t;
            const data = await res.json();
            if (data.task && data.task.status !== t.status) {
              changed = true;
              return data.task as ImageTask;
            }
          } catch {
            /* ignore transient poll error */
          }
          return t;
        }),
      );
      if (changed) {
        setTasks((prev) =>
          prev.map((item) => updates.find((u) => u.taskId === item.taskId) || item),
        );
        queryClient.invalidateQueries({ queryKey: [QueryKeys.balance] });
      }
    }, 2000);

    return () => clearInterval(timer);
  }, [open, token, tasks, queryClient]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || !token) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch('/billing/images/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          prompt: prompt.trim(),
          modelId,
          size,
          quality,
          n: count,
          style,
          referenceImage: referenceImage.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || '提交生图失败');
      } else if (data.task) {
        setTasks((prev) => [data.task, ...prev]);
        queryClient.invalidateQueries({ queryKey: [QueryKeys.balance] });
      }
    } catch {
      setErrorMsg('无法连接生图服务，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (taskId: string) => {
    if (!token) return;
    try {
      const res = await fetch(`/billing/images/${taskId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setTasks((prev) => prev.filter((t) => t.taskId !== taskId));
      }
    } catch {
      /* ignore */
    }
  };

  const applyPreset = (t: ImageTask) => {
    setPrompt(t.prompt);
    setModelId(t.modelId);
    setSize(t.size);
    setStyle(t.style || '');
    setQuality(t.quality === 'hd' ? 'hd' : 'standard');
  };

  return (
    <OGDialog open={open} onOpenChange={onOpenChange} triggerRef={triggerRef}>
      <OGDialogContent className="flex h-[85vh] w-11/12 max-w-5xl flex-col overflow-hidden shadow-2xl">
        <OGDialogHeader className="shrink-0">
          <OGDialogTitle className="flex items-center gap-2">
            <Sparkles className="text-status-warning h-4 w-4" />
            AI 生图工作台
          </OGDialogTitle>
        </OGDialogHeader>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden lg:grid-cols-12">
          {/* Left: Controls */}
          <form
            onSubmit={handleGenerate}
            className="border-border-light flex flex-col gap-3 overflow-y-auto pr-1 lg:col-span-5 lg:border-r lg:pr-4"
          >
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-text-secondary text-xs font-medium">画面描述 (Prompt)</label>
                <div className="flex gap-1">
                  {templates.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => setPrompt(tpl.prompt)}
                      className="bg-surface-secondary text-text-secondary hover:text-text-primary rounded px-1.5 py-0.5 text-xs"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="描述你想生成的画面，或点击右上角一键套用商业模板..."
                className="bg-surface-secondary border-border-light text-text-primary w-full resize-none rounded-xl border p-3 text-sm outline-none focus:ring-1 focus:ring-border-heavy"
              />
            </div>

            <div>
              <label className="text-text-secondary mb-1 block text-xs font-medium">可选：参考垫图 URL（图生图参考）</label>
              <input
                type="url"
                value={referenceImage}
                onChange={(e) => setReferenceImage(e.target.value)}
                placeholder="https://... (留空为纯文生图)"
                className="bg-surface-secondary border-border-light text-text-primary w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:ring-1 focus:ring-border-heavy"
              />
            </div>

            <div>
              <label className="text-text-secondary mb-1.5 block text-xs font-medium">风格预设</label>
              <div className="flex flex-wrap gap-1.5">
                {STYLES.map((s) => {
                  const active = style === s.value;
                  return (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => setStyle(active ? '' : s.value)}
                      className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                        active
                          ? 'border-border-heavy bg-surface-primary text-text-primary font-medium shadow-xs'
                          : 'border-border-light text-text-secondary hover:bg-surface-hover'
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-text-secondary mb-1.5 block text-xs font-medium">选择模型</label>
              <div className="space-y-2">
                {models.length === 0 && (
                  <div className="text-text-secondary border-border-light bg-surface-secondary rounded-lg border border-dashed p-4 text-center text-xs">
                    管理员尚未配置生图模型
                  </div>
                )}
                {models.map((m) => {
                  const active = modelId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setModelId(m.id)}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all',
                        active
                          ? 'border-border-heavy bg-surface-primary shadow-md'
                          : 'border-border-light bg-surface-primary/60 hover:border-border-medium hover:bg-surface-hover',
                      )}
                    >
                      <ModelIdentityTile id={m.id} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-text-primary truncate text-xs font-semibold">{m.name}</span>
                          <StatusPill tone={active ? 'info' : 'neutral'}>{m.badge}</StatusPill>
                        </div>
                        <div className="text-text-secondary mt-0.5 flex items-center justify-between text-xs">
                          <span className="truncate">{m.description}</span>
                          <span className="text-text-muted ms-2 shrink-0 tabular-nums">{m.baseCredits} 起</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-text-secondary mb-1.5 block text-xs font-medium">画面比例</label>
              <div className="grid grid-cols-5 gap-1.5">
                {RATIOS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSize(r.id)}
                    className={`rounded-lg border py-1.5 text-center text-xs transition-colors ${
                      size === r.id
                        ? 'border-border-heavy bg-surface-primary text-text-primary font-medium shadow-xs'
                        : 'border-border-light text-text-secondary hover:bg-surface-hover'
                    }`}
                  >
                    <div>{r.label}</div>
                    <div className="text-xs opacity-75">{r.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-text-secondary mb-1 block text-xs font-medium">画质</label>
                <div className="flex gap-1.5">
                  {(['standard', 'hd'] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuality(q)}
                      className={`flex-1 rounded-lg border py-1.5 text-xs ${
                        quality === q
                          ? 'border-border-heavy bg-surface-primary text-text-primary font-medium shadow-xs'
                          : 'border-border-light text-text-secondary hover:bg-surface-hover'
                      }`}
                    >
                      {q === 'standard' ? '标准' : '高清 1.5x'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-text-secondary mb-1 block text-xs font-medium">数量</label>
                <div className="flex gap-1.5">
                  {[1, 2, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCount(n)}
                      className={`flex-1 rounded-lg border py-1.5 text-xs ${
                        count === n
                          ? 'border-border-heavy bg-surface-primary text-text-primary font-medium shadow-xs'
                          : 'border-border-light text-text-secondary hover:bg-surface-hover'
                      }`}
                    >
                      {n} 张
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {errorMsg && <p className="text-status-error text-xs">{errorMsg}</p>}

            <Button type="submit" disabled={submitting || !prompt.trim()} className="mt-auto w-full py-2.5">
              {submitting ? '提交中...' : `立即生成 · 预扣 ${estimatedCost} 积分`}
            </Button>
          </form>

          {/* Right: Gallery & Live Tasks */}
          <div className="flex min-h-0 flex-col lg:col-span-7">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-text-secondary text-xs font-medium">我的作品库 ({tasks.length})</span>
              <button
                type="button"
                onClick={loadStudio}
                className="text-text-secondary hover:text-text-primary flex items-center gap-1 text-xs"
              >
                <RefreshCw className="h-3 w-3" />
                刷新
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
              {tasks.length === 0 ? (
                <div className="border-border-light text-text-secondary flex h-64 flex-col items-center justify-center rounded-xl border border-dashed text-xs">
                  <Sparkles className="mb-2 h-6 w-6 opacity-40" />
                  还没有生成过作品，在左侧输入描述开始创作吧
                </div>
              ) : (
                tasks.map((task) => (
                  <div key={task.taskId} className="border-border-light bg-surface-secondary/50 rounded-xl border p-3">
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-text-primary line-clamp-2 text-xs font-medium">{task.prompt}</p>
                        <div className="text-text-secondary mt-1 flex flex-wrap gap-2 text-xs">
                          <span>{task.modelId}</span>
                          <span>·</span>
                          <span>{task.size}</span>
                          <span>·</span>
                          <span>{task.creditsCost} 积分</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          title="做同款"
                          onClick={() => applyPreset(task)}
                          className="text-text-secondary hover:bg-surface-hover rounded p-1 text-xs"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="删除"
                          onClick={() => handleDelete(task.taskId)}
                          className="text-text-secondary hover:bg-surface-hover rounded p-1 text-xs hover:text-status-error"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {task.status === 'processing' && (
                      <div className="bg-surface-secondary flex h-36 items-center justify-center gap-2 rounded-lg text-xs text-status-info">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        正在云端绘制中，请稍候...
                      </div>
                    )}

                    {task.status === 'failed' && (
                      <div className="bg-status-error-subtle text-status-error rounded-lg p-2.5 text-xs">
                        生成失败：{task.error || '未知错误'}（积分已自动退回）
                      </div>
                    )}

                    {task.status === 'completed' && task.images.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-2">
                        {task.images.map((img, i) => (
                          <div key={i} className="group relative overflow-hidden rounded-lg">
                            <img
                              src={img.url}
                              alt={task.prompt}
                              className="h-44 w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                            <div className="absolute inset-0 flex items-end justify-end gap-1.5 bg-gradient-to-t from-black/60 via-transparent to-transparent p-2 opacity-0 transition-opacity group-hover:opacity-100">
                              <button
                                type="button"
                                onClick={() => setPreviewUrl(img.url)}
                                className="rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
                                title="查看大图"
                              >
                                <Maximize2 className="h-3.5 w-3.5" />
                              </button>
                              <a
                                href={img.url}
                                download={`banchat-${task.taskId}-${i}.png`}
                                className="rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
                                title="下载原图"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {previewUrl && (
          <div
            className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4"
            onClick={() => setPreviewUrl(null)}
          >
            <button
              type="button"
              onClick={() => setPreviewUrl(null)}
              className="absolute top-4 right-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={previewUrl}
              alt="Preview"
              className="max-h-[90vh] max-w-[90vw] rounded-xl object-contain shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        )}
      </OGDialogContent>
    </OGDialog>
  );
}
