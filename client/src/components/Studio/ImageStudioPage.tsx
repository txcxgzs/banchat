import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { QueryKeys } from 'librechat-data-provider';
import {
  Button,
  EmptyState,
  Input,
  OGDialog,
  OGDialogContent,
  OGDialogDescription,
  OGDialogFooter,
  OGDialogHeader,
  OGDialogTitle,
  Spinner,
  Textarea,
  useToastContext,
} from '@librechat/client';
import {
  Archive,
  ArrowLeft,
  Cloud,
  Coins,
  Copy,
  Download,
  HardDrive,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Lock,
  Maximize2,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { useAuthContext } from '~/hooks/AuthContext';
import { cn } from '~/utils';
import {
  deleteLocalImageTask,
  listLocalImageTasks,
  saveLocalImageTask,
} from '~/utils/localVault';
import type { LocalImageRecord } from '~/utils/localVault';
import { fmtDate, Panel, StatusPill } from '~/components/Admin/types';
import type { StatusTone } from '~/components/Admin/types';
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
  sizeBytes?: number;
  inlineLocal?: boolean;
};

type ImageTask = {
  taskId: string;
  prompt: string;
  negativePrompt?: string;
  style?: string;
  hasReferenceImage?: boolean;
  modelId: string;
  size: string;
  quality: string;
  count: number;
  creditsCost: number;
  storageMode?: 'cloud' | 'local';
  totalBytes?: number;
  status: 'processing' | 'completed' | 'failed';
  images: GeneratedImage[];
  error?: string | null;
  createdAt: string;
  isLocalOnly?: boolean;
};

const RATIOS = [
  { id: '1024x1024', label: '1:1', desc: '方图', mult: 1.0 },
  { id: '1792x1024', label: '16:9', desc: '横屏', mult: 1.25 },
  { id: '1024x1792', label: '9:16', desc: '竖屏', mult: 1.25 },
  { id: '1536x1024', label: '3:2', desc: '摄影', mult: 1.2 },
  { id: '1024x1536', label: '2:3', desc: '海报', mult: 1.2 },
];

const DEFAULT_TEMPLATES = [
  { label: '电商白底图', prompt: '极简高端护肤品玻璃瓶，纯白影棚背景，柔和商业布光，高清质感，8k' },
  { label: '小红书封面', prompt: '治愈系桌面美学，拿铁咖啡与笔记本，温暖午后阳光，胶片色调' },
  { label: '人像写真', prompt: '高级电影感人像特写，自然柔和逆光，肤质细腻，浅景深，35mm 镜头' },
  { label: '3D 科技图标', prompt: '磨砂玻璃质感 3D 立体图标，渐变光效，干净深色背景，Octane 渲染' },
];

const STYLES = [
  { label: '写实摄影', value: 'photorealistic, cinematic lighting, 8k uhd, sharp focus' },
  { label: '商业产品', value: 'minimalist commercial product photography, studio lighting, clean background' },
  { label: '二次元', value: 'anime illustration, vibrant colors, crisp lineart, makoto shinkai style' },
  { label: '3D 渲染', value: 'octane render, 3d isometric art, soft global illumination, blender' },
  { label: '赛博朋克', value: 'cyberpunk neon lights, futuristic city, atmospheric rain, high contrast' },
];

function fmtMb(bytes: number) {
  return (bytes / (1024 * 1024)).toFixed(1);
}

function sizeToAspect(size: string): string | undefined {
  const match = String(size || '').match(/^(\d+)x(\d+)$/);
  if (!match) return undefined;
  return `${match[1]} / ${match[2]}`;
}

function ratioPreviewStyle(id: string): React.CSSProperties {
  const match = String(id || '').match(/^(\d+)x(\d+)$/);
  if (!match) return {};
  const w = Number(match[1]);
  const h = Number(match[2]);
  const aspect = `${w} / ${h}`;
  return w >= h ? { width: '1.5rem', aspectRatio: aspect } : { height: '1.5rem', aspectRatio: aspect };
}

async function urlToDataUrl(url: string): Promise<{ dataUrl: string; sizeBytes: number }> {
  if (url.startsWith('data:')) {
    return { dataUrl: url, sizeBytes: Math.round((url.length * 3) / 4) };
  }
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`图片文件已过期或不存在 (${resp.status})`);
  }
  const blob = await resp.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return { dataUrl, sizeBytes: blob.size };
}

export default function ImageStudioPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { token, user } = useAuthContext();
  const { showToast } = useToastContext();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [models, setModels] = useState<ImageModel[]>([]);
  const [templates, setTemplates] = useState(DEFAULT_TEMPLATES);
  const [premiumModels, setPremiumModels] = useState<Record<string, string[]>>({});
  const [userGroupId, setUserGroupId] = useState('default');
  const [balance, setBalance] = useState<number | null>(null);
  const [discount, setDiscount] = useState(1.0);
  const [groupName, setGroupName] = useState('');
  const [storageInfo, setStorageInfo] = useState<{ usedBytes: number; quotaBytes: number; quotaMb: number }>({
    usedBytes: 0,
    quotaBytes: 50 * 1024 * 1024,
    quotaMb: 50,
  });

  const [modelId, setModelId] = useState('');
  const [size, setSize] = useState('1024x1024');
  const [quality, setQuality] = useState<'standard' | 'hd'>('standard');
  const [count, setCount] = useState(1);
  const [style, setStyle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [showNegative, setShowNegative] = useState(false);
  const [referenceImage, setReferenceImage] = useState('');
  const [storagePreference, setStoragePreference] = useState<'auto' | 'local'>('auto');

  const [cloudTasks, setCloudTasks] = useState<ImageTask[]>([]);
  const [localTasks, setLocalTasks] = useState<LocalImageRecord[]>([]);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'cloud' | 'local'>('all');
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [lightbox, setLightbox] = useState<{ task: ImageTask; img: GeneratedImage } | null>(null);

  const notify = useCallback(
    (msg: string, err = false) => {
      showToast({ message: msg, status: err ? 'error' : 'success', showIcon: true });
    },
    [showToast],
  );

  const estimatedCost = useMemo(() => {
    const m = models.find((x) => x.id === modelId);
    const r = RATIOS.find((x) => x.id === size);
    const qMult = quality === 'hd' ? 1.5 : 1.0;
    const base = m ? m.baseCredits : 10;
    const unit = Math.max(1, Math.ceil(base * (r ? r.mult : 1.0) * qMult * discount));
    return unit * count;
  }, [models, modelId, size, quality, count, discount]);

  const persistToLocalAndAck = useCallback(
    async (task: ImageTask) => {
      if (!token || !task.images?.length) return;
      const converted = await Promise.all(
        task.images.map(async (img) => {
          const { dataUrl, sizeBytes } = await urlToDataUrl(img.url);
          return { url: dataUrl, revisedPrompt: img.revisedPrompt || null, sizeBytes };
        }),
      );
      const totalBytes = converted.reduce((sum, i) => sum + Number(i.sizeBytes || 0), 0);
      const record: LocalImageRecord = {
        taskId: task.taskId,
        prompt: task.prompt,
        negativePrompt: task.negativePrompt,
        style: task.style,
        modelId: task.modelId,
        size: task.size,
        quality: task.quality,
        count: task.count,
        creditsCost: task.creditsCost,
        hasReferenceImage: task.hasReferenceImage,
        images: converted,
        sizeBytes: totalBytes,
        createdAt: task.createdAt,
        savedAt: new Date().toISOString(),
      };
      await saveLocalImageTask(record);
      await fetch(`/billing/images/${encodeURIComponent(task.taskId)}/ack-local`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setLocalTasks(await listLocalImageTasks());
    },
    [token],
  );

  const loadStudio = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [mRes, gRes, cRes, bRes, sRes, locals] = await Promise.all([
        fetch('/billing/images/models'),
        fetch('/billing/images/gallery?limit=48', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/billing/public-config'),
        fetch('/billing/balance?limit=1', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/billing/storage', { headers: { Authorization: `Bearer ${token}` } }),
        listLocalImageTasks(),
      ]);
      setLocalTasks(locals);
      if (mRes.ok) {
        const data = await mRes.json();
        const list: ImageModel[] = data.models ?? [];
        setModels(list);
        if (
          data.premiumModels &&
          typeof data.premiumModels === 'object' &&
          !Array.isArray(data.premiumModels)
        ) {
          setPremiumModels(data.premiumModels);
        }
        if (list.length > 0 && !list.some((m) => m.id === modelId)) {
          setModelId(list[0].id);
        }
      }
      if (gRes.ok) {
        const list: ImageTask[] = (await gRes.json()).tasks ?? [];
        // Auto-save any pending local-overflow tasks returned inline
        for (const t of list) {
          if (t.status === 'completed' && t.storageMode === 'local' && t.images?.length > 0) {
            await persistToLocalAndAck(t).catch(() => {});
          }
        }
        setCloudTasks(list);
      }
      if (cRes.ok) {
        const data = await cRes.json();
        if (Array.isArray(data.imageTemplates) && data.imageTemplates.length) {
          setTemplates(data.imageTemplates);
        }
      }
      if (bRes.ok) {
        const b = await bRes.json();
        setBalance(b.tokenCredits ?? 0);
        setGroupName(b.group?.name || '');
        const gid = String(b.group?.id || 'default');
        setUserGroupId(gid);
        const d = Number(b.group?.discount ?? 1.0);
        setDiscount(Number.isFinite(d) && d > 0 && d <= 1 ? d : 1.0);
      }
      if (sRes.ok) {
        const s = await sRes.json();
        setStorageInfo({
          usedBytes: Number(s.usedBytes || 0),
          quotaBytes: Number(s.quotaBytes || 50 * 1024 * 1024),
          quotaMb: Number(s.quotaMb ?? 50),
        });
      }
    } catch {
      notify('加载生图工作台数据失败', true);
    } finally {
      setLoading(false);
    }
  }, [token, modelId, notify, persistToLocalAndAck]);

  useEffect(() => {
    loadStudio();
  }, [loadStudio]);

  // Poll processing tasks every 2s
  useEffect(() => {
    if (!token) return;
    const processing = cloudTasks.filter((t) => t.status === 'processing');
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
              const finished = data.task as ImageTask;
              if (finished.status === 'completed' && finished.storageMode === 'local' && finished.images?.length) {
                await persistToLocalAndAck(finished).catch(() => {});
                notify('云端空间已满或设为仅本地，作品已自动存入本地浏览器');
                return { ...finished, images: [] };
              }
              return finished;
            }
          } catch {
            /* ignore transient poll error */
          }
          return t;
        }),
      );
      if (changed) {
        setCloudTasks((prev) => prev.map((item) => updates.find((u) => u.taskId === item.taskId) || item));
        queryClient.invalidateQueries({ queryKey: [QueryKeys.balance] });
        fetch('/billing/storage', { headers: { Authorization: `Bearer ${token}` } })
          .then((r) => (r.ok ? r.json() : null))
          .then((s) => s && setStorageInfo({ usedBytes: s.usedBytes || 0, quotaBytes: s.quotaBytes || 0, quotaMb: s.quotaMb ?? 50 }))
          .catch(() => {});
      }
    }, 2000);

    return () => clearInterval(timer);
  }, [token, cloudTasks, queryClient, persistToLocalAndAck, notify]);

  const handleFilePick = (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      return notify('请选择图片文件（PNG/JPG/WebP）', true);
    }
    if (file.size > 8 * 1024 * 1024) {
      return notify('参考图体积不能超过 8MB', true);
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReferenceImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || !token) return;
    setSubmitting(true);
    try {
      const res = await fetch('/billing/images/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          prompt: prompt.trim(),
          negativePrompt: negativePrompt.trim(),
          modelId,
          size,
          quality,
          n: count,
          style,
          referenceImage: referenceImage.trim(),
          storagePreference,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.message || '提交生图失败', true);
      } else if (data.task) {
        setCloudTasks((prev) => [data.task, ...prev]);
        setBalance((prev) => (prev == null ? prev : Math.max(0, prev - Number(data.task.creditsCost || 0))));
        queryClient.invalidateQueries({ queryKey: [QueryKeys.balance] });
        notify('任务已提交，正在生成中');
      }
    } catch {
      notify('无法连接生图服务', true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleMoveToLocal = async (task: ImageTask) => {
    try {
      await persistToLocalAndAck(task);
      setCloudTasks((prev) =>
        prev.map((t) => (t.taskId === task.taskId ? { ...t, storageMode: 'local', images: [] } : t)),
      );
      notify('已转存至本地浏览器，并释放云端配额');
      loadStudio();
    } catch {
      notify('转存本地失败', true);
    }
  };

  const handleDeleteTask = async (task: ImageTask) => {
    if (task.isLocalOnly) {
      await deleteLocalImageTask(task.taskId);
      setLocalTasks(await listLocalImageTasks());
      if (lightbox?.task.taskId === task.taskId) setLightbox(null);
      notify('已删除本地作品');
      return;
    }
    if (!token) return;
    const res = await fetch(`/billing/images/${task.taskId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setCloudTasks((prev) => prev.filter((t) => t.taskId !== task.taskId));
      if (lightbox?.task.taskId === task.taskId) setLightbox(null);
      notify('已删除作品');
      loadStudio();
    }
  };

  const mergedTasks = useMemo<ImageTask[]>(() => {
    const localIds = new Set(localTasks.map((l) => l.taskId));
    const cloudOnly = cloudTasks.filter(
      (c) => !(c.storageMode === 'local' && localIds.has(c.taskId)) && !(c.storageMode === 'local' && c.images.length === 0),
    );
    const normalizedLocal: ImageTask[] = localTasks.map((l) => ({
      ...l,
      status: 'completed',
      storageMode: 'local',
      totalBytes: l.sizeBytes,
      isLocalOnly: true,
    }));
    let combined = [...normalizedLocal, ...cloudOnly].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    if (sourceFilter === 'cloud') combined = combined.filter((t) => !t.isLocalOnly);
    if (sourceFilter === 'local') combined = combined.filter((t) => t.isLocalOnly);
    return combined;
  }, [cloudTasks, localTasks, sourceFilter]);

  const cloudFull = storageInfo.quotaBytes > 0 && storageInfo.usedBytes >= storageInfo.quotaBytes;
  const usagePct = storageInfo.quotaBytes > 0
    ? Math.min(100, Math.round((storageInfo.usedBytes / storageInfo.quotaBytes) * 100))
    : 100;

  const isModelLocked = useCallback(
    (m: ImageModel) => {
      const allowed = premiumModels[m.id] ?? [];
      return Array.isArray(allowed) && allowed.length > 0 && !allowed.includes(userGroupId);
    },
    [premiumModels, userGroupId],
  );

  const selectedModel = models.find((m) => m.id === modelId) || null;
  const lockedSelected = selectedModel ? isModelLocked(selectedModel) : false;

  return (
    <div className="bg-surface-primary text-text-primary flex h-full w-full min-w-0 flex-col overflow-hidden">
      {/* Top Bar */}
      <header className="border-border-light bg-surface-primary flex h-14 shrink-0 items-center justify-between border-b px-4 md:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('/c/new')} className="text-text-secondary -ml-2 shrink-0 gap-1.5">
            <ArrowLeft className="size-4" />
            <span className="hidden sm:inline">返回对话</span>
          </Button>
          <div className="border-border-light hidden h-5 w-px shrink-0 sm:block" />
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="bg-surface-inverted text-text-inverted flex size-7 shrink-0 items-center justify-center rounded-lg">
              <Sparkles className="size-3.5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold tracking-tight">生图工作台</div>
              <div className="text-text-secondary hidden text-xs sm:block">描述想法，立即生成，作品自动归档</div>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <nav className="hidden items-center gap-1 md:flex">
            <Button variant="ghost" size="sm" onClick={() => navigate('/vault')} className="text-text-secondary gap-1.5">
              <Archive className="size-4" />
              本地档案
            </Button>
            <Button variant="ghost" size="sm" onClick={() => navigate('/wallet')} className="text-text-secondary gap-1.5">
              <Wallet className="size-4" />
              钱包
            </Button>
            {user?.role === 'ADMIN' && (
              <Button variant="ghost" size="sm" onClick={() => navigate('/admin')} className="text-text-secondary gap-1.5">
                <Settings className="size-4" />
                后台
              </Button>
            )}
          </nav>
          <button
            type="button"
            onClick={() => navigate('/wallet')}
            className="border-border-light bg-surface-secondary hover:bg-surface-hover flex items-center gap-2 rounded-xl border px-3 py-1.5 text-sm transition-colors"
          >
            <Coins className="text-status-warning size-4" />
            <span className="font-semibold tabular-nums">{balance == null ? '--' : balance.toLocaleString()}</span>
            <span className="text-text-secondary hidden sm:inline">积分</span>
            {discount < 1 && (
              <StatusPill tone="info">
                {groupName} {Math.round(discount * 10)}折
              </StatusPill>
            )}
          </button>
          <Button variant="outline" size="sm" onClick={loadStudio} disabled={loading} className="gap-1.5">
            <RefreshCw className={cn('size-4', loading && 'animate-spin')} />
            <span className="hidden sm:inline">刷新</span>
          </Button>
        </div>
      </header>

      {/* Main 2-Pane Studio */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        {/* Left Creation Controls */}
        <aside className="border-border-light bg-surface-secondary/40 w-full shrink-0 overflow-y-auto border-b p-4 lg:w-[400px] lg:border-r lg:border-b-0 lg:p-5">
          <form onSubmit={handleGenerate} className="space-y-5">
            {/* Cloud Storage Quota Banner */}
            <div className="border-border-light bg-surface-primary space-y-2 rounded-xl border p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-text-secondary inline-flex items-center gap-1.5">
                  <Cloud className="size-3.5" />
                  云端临时空间
                </span>
                <span className="text-text-primary font-medium tabular-nums">
                  {fmtMb(storageInfo.usedBytes)} / {storageInfo.quotaMb} MB
                </span>
              </div>
              <div className="bg-surface-secondary h-1.5 w-full overflow-hidden rounded-full">
                <div
                  className={cn('h-full rounded-full transition-all', cloudFull ? 'bg-status-warning' : 'bg-status-info')}
                  style={{ width: `${usagePct}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-muted text-xs">
                  {cloudFull ? '云端已满，新图将自动存本地' : '满额后自动转存本地浏览器'}
                </span>
                <div className="border-border-light bg-surface-secondary inline-flex rounded-lg border p-0.5">
                  <button
                    type="button"
                    onClick={() => setStoragePreference('auto')}
                    className={cn(
                      'rounded-md px-2 py-1 text-xs transition-colors',
                      storagePreference === 'auto'
                        ? 'bg-surface-primary text-text-primary shadow-xs font-medium'
                        : 'text-text-secondary hover:text-text-primary',
                    )}
                  >
                    云端优先
                  </button>
                  <button
                    type="button"
                    onClick={() => setStoragePreference('local')}
                    className={cn(
                      'rounded-md px-2 py-1 text-xs transition-colors',
                      storagePreference === 'local'
                        ? 'bg-surface-primary text-text-primary shadow-xs font-medium'
                        : 'text-text-secondary hover:text-text-primary',
                    )}
                  >
                    仅存本地
                  </button>
                </div>
              </div>
            </div>

            {/* Model Picker */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-text-primary text-sm font-semibold">生图模型</span>
                <span className="text-text-muted text-xs tabular-nums">{models.length} 个可用</span>
              </div>
              <div className="space-y-2">
                {models.length === 0 && (
                  <div className="text-text-secondary border-border-light bg-surface-primary rounded-xl border border-dashed p-5 text-center text-sm">
                    管理员尚未配置生图模型
                  </div>
                )}
                {models.map((m) => {
                  const active = modelId === m.id;
                  const unitPreview = Math.max(1, Math.ceil(m.baseCredits * discount));
                  const locked = isModelLocked(m);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setModelId(m.id)}
                      className={cn(
                        'group relative flex w-full items-center gap-3 rounded-xl border p-3 text-start transition-all duration-150',
                        active
                          ? 'border-border-heavy bg-surface-primary shadow-md'
                          : 'border-border-light bg-surface-primary/60 hover:-translate-y-px hover:border-border-medium hover:bg-surface-hover hover:shadow-sm',
                      )}
                    >
                      <ModelIdentityTile id={m.id} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-text-primary truncate text-sm font-semibold">{m.name}</span>
                          <StatusPill tone={active ? 'info' : 'neutral'}>{m.badge}</StatusPill>
                        </div>
                        {m.description && (
                          <div className="text-text-secondary mt-0.5 truncate text-xs">{m.description}</div>
                        )}
                      </div>
                      <div className="relative flex shrink-0 flex-col items-end">
                        {locked ? (
                          <span className="text-text-muted inline-flex items-center gap-1 text-xs font-medium">
                            <Lock className="size-3" />
                            会员
                          </span>
                        ) : (
                          <>
                            <div className="text-text-primary text-sm font-bold tabular-nums">{unitPreview}</div>
                            <div className="text-text-muted text-xs">积分/张</div>
                          </>
                        )}
                        {active && (
                          <span className="bg-surface-inverted text-text-inverted absolute -top-1.5 -right-1 flex size-5 items-center justify-center rounded-full shadow-sm">
                            <svg viewBox="0 0 12 12" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M2 6.5 5 9.5 10 3" />
                            </svg>
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Prompt & Templates */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="studio-prompt" className="text-text-primary text-sm font-semibold">
                  画面描述
                </label>
                <button
                  type="button"
                  onClick={() => setShowNegative((v) => !v)}
                  className="text-text-secondary hover:text-text-primary text-xs transition-colors"
                >
                  {showNegative ? '收起反向词' : '+ 反向提示词'}
                </button>
              </div>
              <Textarea
                id="studio-prompt"
                rows={5}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="描述主体、场景、光影、构图与质感（中英文均可）..."
                className="text-sm"
              />
              {showNegative && (
                <Input
                  value={negativePrompt}
                  onChange={(e) => setNegativePrompt(e.target.value)}
                  placeholder="反向提示词（不想出现的元素）"
                  className="h-9 text-sm"
                />
              )}
              <div className="flex flex-wrap gap-1.5">
                {templates.map((t) => (
                  <button
                    key={t.label}
                    type="button"
                    onClick={() => setPrompt(t.prompt)}
                    className="border-border-light bg-surface-primary text-text-secondary hover:bg-surface-hover hover:text-text-primary rounded-lg border px-2.5 py-1.5 text-xs transition-colors"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Reference Image */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-text-primary text-sm font-semibold">参考图</span>
                {referenceImage && (
                  <button
                    type="button"
                    onClick={() => setReferenceImage('')}
                    className="text-text-destructive inline-flex items-center gap-0.5 text-xs hover:underline"
                  >
                    <X className="size-3" />
                    清除
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFilePick(e.target.files?.[0])}
              />
              {referenceImage ? (
                <div className="border-border-light bg-surface-primary flex items-center gap-3 rounded-xl border p-2.5">
                  <img src={referenceImage} alt="参考图" className="size-14 shrink-0 rounded-lg object-cover" />
                  <div className="min-w-0 flex-1 text-xs">
                    <div className="text-text-primary font-medium">已挂载参考图</div>
                    <div className="text-text-secondary truncate">
                      {referenceImage.startsWith('data:') ? '本地上传图片' : referenceImage}
                    </div>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
                    更换
                  </Button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    className="shrink-0 gap-1.5"
                  >
                    <Upload className="size-4" />
                    上传
                  </Button>
                  <Input
                    value={referenceImage}
                    onChange={(e) => setReferenceImage(e.target.value)}
                    placeholder="或粘贴图片 URL..."
                    className="h-9 flex-1 text-sm"
                  />
                </div>
              )}
            </div>

            {/* Style Presets */}
            <div className="space-y-2.5">
              <div className="text-text-primary text-sm font-semibold">风格增强</div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setStyle('')}
                  className={cn(
                    'rounded-lg border px-2.5 py-1.5 text-xs transition-colors',
                    style === ''
                      ? 'border-border-heavy bg-surface-primary text-text-primary font-medium shadow-xs'
                      : 'border-border-light text-text-secondary hover:bg-surface-hover hover:text-text-primary',
                  )}
                >
                  原汁原味
                </button>
                {STYLES.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => setStyle(s.value)}
                    className={cn(
                      'rounded-lg border px-2.5 py-1.5 text-xs transition-colors',
                      style === s.value
                        ? 'border-border-heavy bg-surface-primary text-text-primary font-medium shadow-xs'
                        : 'border-border-light text-text-secondary hover:bg-surface-hover hover:text-text-primary',
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Aspect Ratio */}
            <div className="space-y-2.5">
              <div className="text-text-primary text-sm font-semibold">画面比例</div>
              <div className="grid grid-cols-5 gap-2">
                {RATIOS.map((r) => {
                  const active = size === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSize(r.id)}
                      className={cn(
                        'flex flex-col items-center gap-1.5 rounded-xl border py-2.5 transition-all',
                        active
                          ? 'border-border-heavy bg-surface-primary shadow-sm'
                          : 'border-border-light bg-surface-primary/60 hover:bg-surface-hover',
                      )}
                    >
                      <span
                        className={cn(
                          'rounded-[3px] border transition-colors',
                          active ? 'border-border-heavy bg-surface-inverted/80' : 'border-border-medium',
                        )}
                        style={ratioPreviewStyle(r.id)}
                      />
                      <span className={cn('text-xs', active ? 'text-text-primary font-semibold' : 'text-text-secondary')}>
                        {r.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quality & Count */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2.5">
                <div className="text-text-primary text-sm font-semibold">画质</div>
                <div className="border-border-light bg-surface-secondary grid grid-cols-2 rounded-lg border p-0.5">
                  {(
                    [
                      ['standard', '标准'],
                      ['hd', '高清'],
                    ] as const
                  ).map(([q, label]) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuality(q)}
                      className={cn(
                        'rounded-md py-1.5 text-xs font-medium transition-colors',
                        quality === q
                          ? 'bg-surface-primary text-text-primary shadow-xs'
                          : 'text-text-secondary hover:text-text-primary',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2.5">
                <div className="text-text-primary text-sm font-semibold">张数</div>
                <div className="border-border-light bg-surface-secondary grid grid-cols-4 rounded-lg border p-0.5">
                  {[1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCount(n)}
                      className={cn(
                        'rounded-md py-1.5 text-xs font-medium tabular-nums transition-colors',
                        count === n
                          ? 'bg-surface-primary text-text-primary shadow-xs'
                          : 'text-text-secondary hover:text-text-primary',
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <Button
              type="submit"
              disabled={!prompt.trim() || submitting || lockedSelected}
              className="h-11 w-full gap-2 text-sm font-semibold"
            >
              {submitting ? <Spinner className="size-4" /> : <Sparkles className="size-4" />}
              <span>
                {submitting
                  ? '正在提交...'
                  : lockedSelected
                    ? '会员专属模型 · 升级后可用'
                    : `立即生成 · 预计 ${estimatedCost} 积分`}
              </span>
            </Button>
            {lockedSelected && (
              <button
                type="button"
                onClick={() => navigate('/wallet')}
                className="text-text-secondary hover:text-text-primary -mt-2 block w-full text-center text-xs transition-colors hover:underline"
              >
                前往钱包升级会员 →
              </button>
            )}
          </form>
        </aside>

        {/* Right Gallery Workspace */}
        <main className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
          <div className="mx-auto max-w-[1440px] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Layers className="text-text-secondary size-4" />
                <h2 className="text-text-primary text-base font-semibold tracking-tight">作品画廊</h2>
                <span className="text-text-secondary text-sm tabular-nums">
                  {mergedTasks.length} 件 · 本地 {localTasks.length}
                </span>
              </div>
              <div className="border-border-light bg-surface-secondary inline-flex rounded-lg border p-0.5">
                {(
                  [
                    ['all', '全部'],
                    ['cloud', '云端'],
                    ['local', '本地'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSourceFilter(k)}
                    className={cn(
                      'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                      sourceFilter === k
                        ? 'bg-surface-primary text-text-primary shadow-xs'
                        : 'text-text-secondary hover:text-text-primary',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {mergedTasks.length === 0 ? (
              <Panel className="py-20">
                <EmptyState
                  icon={ImageIcon}
                  title="还没有生图作品"
                  description="左侧描述想法并生成，作品会出现在这里"
                />
              </Panel>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {mergedTasks.map((task) => {
                  const statusTone: StatusTone =
                    task.status === 'completed'
                      ? 'success'
                      : task.status === 'processing'
                        ? 'info'
                        : 'error';
                  const aspect = sizeToAspect(task.size);
                  return (
                    <Panel
                      key={`${task.isLocalOnly ? 'L' : 'C'}_${task.taskId}`}
                      className="hover:border-border-medium flex flex-col justify-between gap-3 p-3 transition-colors"
                    >
                      <div className="space-y-2">
                        {task.status === 'processing' && (
                          <div
                            className="border-border-light bg-surface-secondary/60 relative flex flex-col items-center justify-center gap-2.5 overflow-hidden rounded-xl border"
                            style={aspect ? { aspectRatio: aspect } : { aspectRatio: '1 / 1' }}
                          >
                            <div className="bg-surface-secondary absolute inset-0 animate-pulse" />
                            <Spinner className="relative size-6" />
                            <span className="text-text-secondary relative text-xs">AI 正在绘制中...</span>
                          </div>
                        )}
                        {task.status === 'failed' && (
                          <div
                            className="border-status-error-border bg-status-error-subtle text-status-error flex flex-col items-center justify-center rounded-xl border p-6 text-center text-sm"
                            style={aspect ? { aspectRatio: aspect } : { aspectRatio: '16 / 9' }}
                          >
                            <div className="font-semibold">生成失败（积分已退回）</div>
                            {task.error && (
                              <div className="text-text-secondary mt-1.5 line-clamp-3 text-xs opacity-85">{task.error}</div>
                            )}
                          </div>
                        )}
                        {task.status === 'completed' && task.images.length > 0 && (
                          <div className={cn('grid gap-2', task.images.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
                            {task.images.map((img, idx) => (
                              <div key={idx} className="group border-border-light relative overflow-hidden rounded-xl border">
                                <img
                                  src={img.url}
                                  alt={task.prompt}
                                  loading="lazy"
                                  onClick={() => setLightbox({ task, img })}
                                  className="bg-surface-secondary w-full cursor-pointer object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                                  style={aspect ? { aspectRatio: aspect } : { aspectRatio: '1 / 1' }}
                                />
                                <div className="absolute top-2 right-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                                  <Button
                                    size="icon-sm"
                                    variant="floating"
                                    title="查看大图"
                                    onClick={() => setLightbox({ task, img })}
                                  >
                                    <Maximize2 className="size-3.5" />
                                  </Button>
                                  <Button
                                    size="icon-sm"
                                    variant="floating"
                                    title="设为参考图"
                                    onClick={() => {
                                      setReferenceImage(img.url);
                                      notify('已设为参考图');
                                    }}
                                  >
                                    <ImagePlus className="size-3.5" />
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusPill tone={task.isLocalOnly ? 'neutral' : statusTone} dot>
                              {task.isLocalOnly ? (
                                <span className="inline-flex items-center gap-1">
                                  <HardDrive className="size-2.5" />
                                  本地永久
                                </span>
                              ) : task.status === 'completed' ? (
                                <span className="inline-flex items-center gap-1">
                                  <Cloud className="size-2.5" />
                                  云端
                                </span>
                              ) : task.status === 'processing' ? (
                                '生成中'
                              ) : (
                                '失败'
                              )}
                            </StatusPill>
                            <span className="bg-surface-secondary text-text-secondary rounded-md px-1.5 py-0.5 text-xs">
                              {task.modelId}
                            </span>
                            {task.hasReferenceImage && <StatusPill tone="info">以图生图</StatusPill>}
                          </div>
                          <span className="text-text-muted text-xs tabular-nums">
                            {task.creditsCost} 积分 · {task.size}
                          </span>
                        </div>
                        <p className="text-text-primary line-clamp-2 text-xs leading-relaxed">{task.prompt}</p>
                        <div className="border-border-light flex items-center justify-between border-t pt-2">
                          <span className="text-text-muted text-xs tabular-nums">{fmtDate(task.createdAt)}</span>
                          <div className="flex items-center gap-1">
                            {!task.isLocalOnly && task.status === 'completed' && task.images.length > 0 && (
                              <Button
                                size="xs"
                                variant="outline"
                                title="转存本地并释放云端配额"
                                onClick={() => handleMoveToLocal(task)}
                              >
                                <HardDrive className="size-3" />
                                存本地
                              </Button>
                            )}
                            <Button
                              size="xs"
                              variant="ghost"
                              title="复用参数"
                              onClick={() => {
                                setPrompt(task.prompt);
                                if (task.negativePrompt) {
                                  setNegativePrompt(task.negativePrompt);
                                  setShowNegative(true);
                                }
                                setModelId(task.modelId);
                                setSize(task.size);
                                notify('已填充该任务参数');
                              }}
                            >
                              <Copy className="size-3" />
                              复用
                            </Button>
                            <Button
                              size="icon-sm"
                              variant="destructive-soft"
                              title="删除"
                              onClick={() => handleDeleteTask(task)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    </Panel>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Lightbox */}
      <OGDialog open={Boolean(lightbox)} onOpenChange={(v) => !v && setLightbox(null)}>
        <OGDialogContent className="w-11/12 max-w-4xl p-5">
          <OGDialogHeader>
            <OGDialogTitle>作品详情 · {lightbox?.task.modelId}</OGDialogTitle>
            <OGDialogDescription>
              {lightbox?.task.size} · {lightbox?.task.quality === 'hd' ? '高清 HD' : '标准'} ·{' '}
              {lightbox?.task.creditsCost} 积分
            </OGDialogDescription>
          </OGDialogHeader>
          {lightbox && (
            <div className="mt-3 space-y-3">
              <div className="border-border-light bg-surface-secondary/40 flex max-h-[65vh] items-center justify-center overflow-hidden rounded-xl border">
                <img src={lightbox.img.url} alt={lightbox.task.prompt} className="max-h-[65vh] w-auto object-contain" />
              </div>
              <p className="text-text-secondary text-sm leading-relaxed">{lightbox.task.prompt}</p>
              <OGDialogFooter className="gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setReferenceImage(lightbox.img.url);
                    setLightbox(null);
                    notify('已设为参考图');
                  }}
                  className="gap-1.5"
                >
                  <ImagePlus className="size-4" />
                  设为参考图继续编辑
                </Button>
                <a href={lightbox.img.url} download={`banchat-${lightbox.task.taskId}.png`} target="_blank" rel="noreferrer">
                  <Button size="sm" className="gap-1.5">
                    <Download className="size-4" />
                    下载原图
                  </Button>
                </a>
              </OGDialogFooter>
            </div>
          )}
        </OGDialogContent>
      </OGDialog>
    </div>
  );
}
