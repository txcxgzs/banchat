const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { BillingError, holdCredits, settleHold, refundHold } = require('./ledger');
const { sortChannelsByPriorityAndWeight } = require('./gatewayRoutes');

const IMAGE_MODELS = [
  {
    id: 'flux-schnell',
    name: 'Flux Schnell',
    badge: '极速',
    description: '秒级出图，适合灵感草图与快速试错',
    baseCredits: 10,
  },
  {
    id: 'gpt-image-1',
    name: 'GPT Image',
    badge: '全能',
    description: '语义理解极强，适合复杂场景与文字排版',
    baseCredits: 40,
  },
  {
    id: 'flux-pro',
    name: 'Flux Pro',
    badge: '商业级',
    description: '高质感摄影与光影细节，适合商业海报',
    baseCredits: 60,
  },
  {
    id: 'imagen-3',
    name: 'Imagen 3',
    badge: '艺术',
    description: '色彩与插画表现突出，适合创意设计',
    baseCredits: 50,
  },
];

const SIZE_MULTIPLIER = {
  '1024x1024': 1.0,
  '1024x1792': 1.25,
  '1792x1024': 1.25,
  '1024x1536': 1.2,
  '1536x1024': 1.2,
};

const QUALITY_MULTIPLIER = {
  standard: 1.0,
  hd: 1.5,
};

function validatePromptSafety(prompt, extraTerms = null) {
  const text = String(prompt || '').trim();
  if (!text) {
    throw new BillingError('INVALID_PROMPT', '请输入画面描述（Prompt）');
  }
  if (text.length > 2000) {
    throw new BillingError('INVALID_PROMPT', 'Prompt 长度不能超过 2000 字符');
  }
  const terms = Array.isArray(extraTerms) ? extraTerms.filter(Boolean) : [];
  const lower = text.toLowerCase();
  if (terms.length > 0 && terms.some((term) => lower.includes(String(term).toLowerCase()))) {
    throw new BillingError('CONTENT_BLOCKED', '提示词包含受限内容，请调整后重试', 400);
  }
  return text;
}

function calculateImageCost({ modelId, size = '1024x1024', quality = 'standard', n = 1, models = IMAGE_MODELS, discount = 1.0 }) {
  const model = models.find((m) => m.id === modelId && m.enabled !== false);
  if (!model) {
    throw new BillingError('INVALID_MODEL', '不支持或已下架的生图模型');
  }
  const sizeMult = SIZE_MULTIPLIER[size];
  if (!sizeMult) {
    throw new BillingError('INVALID_SIZE', '不支持的画面比例');
  }
  const qualityMult = QUALITY_MULTIPLIER[quality];
  if (!qualityMult) {
    throw new BillingError('INVALID_QUALITY', '不支持的画质参数');
  }
  const count = Number(n);
  if (!Number.isInteger(count) || count < 1 || count > 4) {
    throw new BillingError('INVALID_COUNT', '单次生成数量需在 1~4 张之间');
  }
  const safeDiscount = Number.isFinite(discount) && discount > 0 && discount <= 1 ? discount : 1.0;
  const unitCredits = Math.max(1, Math.ceil(model.baseCredits * sizeMult * qualityMult * safeDiscount));
  return {
    model,
    unitCredits,
    totalCredits: unitCredits * count,
    count,
  };
}

function getGeneratedDir() {
  const dir = process.env.GENERATED_IMAGES_DIR || path.join(__dirname, '..', 'generated');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getStagingDir(baseDir = getGeneratedDir()) {
  const dir = path.join(baseDir, '_staging');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function cleanupExpiredStagingFiles(maxAgeMs = 30 * 60 * 1000, baseDir = getGeneratedDir()) {
  const dir = getStagingDir(baseDir);
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;
  try {
    for (const entry of fs.readdirSync(dir)) {
      const target = path.join(dir, entry);
      try {
        const stat = fs.statSync(target);
        if (stat.isFile() && stat.mtimeMs < cutoff) {
          fs.unlinkSync(target);
          removed += 1;
        }
      } catch {
        /* ignore single-file stat/unlink error */
      }
    }
  } catch {
    /* ignore readdir error */
  }
  return removed;
}

async function resolveReferenceBlob(referenceImage, fetchImpl = fetch) {
  const raw = String(referenceImage || '').trim();
  if (!raw) return null;
  const dataMatch = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
  if (dataMatch) {
    const mime = dataMatch[1];
    const ext = mime.split('/')[1] || 'png';
    const buf = Buffer.from(dataMatch[2], 'base64');
    return { blob: new Blob([buf], { type: mime }), filename: `ref.${ext}` };
  }
  if (/^https?:\/\//i.test(raw)) {
    const resp = await fetchImpl(raw);
    if (!resp.ok) {
      throw new Error(`参考图下载失败 (${resp.status})`);
    }
    const contentType = resp.headers.get('content-type') || 'image/png';
    const arr = await resp.arrayBuffer();
    const ext = contentType.split('/')[1]?.split(';')[0] || 'png';
    return { blob: new Blob([arr], { type: contentType }), filename: `ref.${ext}` };
  }
  return null;
}

async function callUpstreamImageApi({
  upstreamUrl,
  apiKey,
  model,
  prompt,
  negativePrompt = '',
  size,
  quality,
  n,
  referenceImage = '',
  fetchImpl = fetch,
}) {
  const base = String(upstreamUrl || '').replace(/\/+$/, '');
  if (!base || !apiKey) {
    throw new Error('未配置生图上游地址或密钥（IMAGE_UPSTREAM_URL / IMAGE_UPSTREAM_KEY）');
  }

  let res = null;
  const ref = referenceImage ? await resolveReferenceBlob(referenceImage, fetchImpl) : null;
  if (ref && !base.endsWith('/images/generations')) {
    const editEndpoint = base.endsWith('/images/edits') ? base : `${base}/images/edits`;
    const form = new FormData();
    form.append('image', ref.blob, ref.filename);
    form.append('model', model);
    form.append('prompt', prompt);
    form.append('size', size);
    form.append('n', String(n));
    if (negativePrompt) form.append('negative_prompt', negativePrompt);
    res = await fetchImpl(editEndpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    if (![404, 405, 501].includes(res.status)) {
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`上游改图失败 (${res.status}): ${errText.slice(0, 200)}`);
      }
      const data = await res.json();
      const items = Array.isArray(data.data) ? data.data : [];
      if (!items.length) throw new Error('上游未返回任何图片');
      return items;
    }
  }

  const endpoint = base.endsWith('/images/generations') ? base : `${base}/images/generations`;
  const bodyPayload = { model, prompt, size, quality, n };
  if (negativePrompt) bodyPayload.negative_prompt = negativePrompt;
  if (referenceImage) bodyPayload.image = referenceImage;

  res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(bodyPayload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`上游生图失败 (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const items = Array.isArray(data.data) ? data.data : [];
  if (!items.length) {
    throw new Error('上游未返回任何图片');
  }
  return items;
}

async function persistImageItemAsync(
  item,
  taskId,
  idx,
  generatedDir,
  { saveToDisk = true, fetchImpl = fetch } = {},
) {
  let buf = null;
  let mime = 'image/png';
  if (item.b64_json) {
    buf = Buffer.from(item.b64_json, 'base64');
  } else if (item.url) {
    try {
      const resp = await fetchImpl(item.url);
      if (resp.ok) {
        mime = (resp.headers.get('content-type') || 'image/png').split(';')[0];
        buf = Buffer.from(await resp.arrayBuffer());
      }
    } catch {
      /* fallback to external URL if fetch fails */
    }
    if (!buf) {
      return {
        url: item.url,
        filename: null,
        sizeBytes: 0,
        revisedPrompt: item.revised_prompt || null,
      };
    }
  } else {
    return null;
  }

  const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
  const filename = `${taskId}_${idx}.${ext}`;
  if (!saveToDisk) {
    const stagingDir = getStagingDir(generatedDir);
    fs.writeFileSync(path.join(stagingDir, filename), buf);
    return {
      url: `/billing/images/staging/${filename}`,
      filename,
      staging: true,
      sizeBytes: buf.length,
      revisedPrompt: item.revised_prompt || null,
    };
  }

  const filePath = path.join(generatedDir, filename);
  fs.writeFileSync(filePath, buf);
  return {
    url: `/billing/images/file/${filename}`,
    filename,
    sizeBytes: buf.length,
    revisedPrompt: item.revised_prompt || null,
  };
}

/**
 * Ordered upstream candidates for failover: model-level override first, then every
 * matching enabled channel (priority tiers, weighted within a tier), then global fallback.
 */
function resolveImageUpstreams({ model, channels = [], settings = {}, env = process.env, rng = Math.random }) {
  const list = [];
  const seen = new Set();
  const push = (c) => {
    if (!c?.upstreamUrl) return;
    const key = `${c.upstreamUrl}|${c.apiKey || ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    list.push(c);
  };
  if (model?.upstreamUrl) {
    push({
      upstreamUrl: model.upstreamUrl,
      apiKey: model.apiKey || settings.imageUpstreamKey || env.IMAGE_UPSTREAM_KEY || env.UPSTREAM_API_KEY || '',
    });
  }
  const matched = channels.filter(
    (c) => c.enabled !== false && (!c.models?.length || c.models.includes(model?.id)),
  );
  for (const c of sortChannelsByPriorityAndWeight(matched, rng)) {
    push({ upstreamUrl: c.baseUrl, apiKey: c.apiKey, channelName: c.name });
  }
  push({
    upstreamUrl: settings.imageUpstreamUrl || env.IMAGE_UPSTREAM_URL || env.UPSTREAM_BASE_URL || '',
    apiKey: settings.imageUpstreamKey || env.IMAGE_UPSTREAM_KEY || env.UPSTREAM_API_KEY || '',
  });
  return list;
}

function resolveImageUpstream({ model, channels = [], settings = {}, env = process.env }) {
  if (model?.upstreamUrl) {
    return { upstreamUrl: model.upstreamUrl, apiKey: model.apiKey || settings.imageUpstreamKey || env.IMAGE_UPSTREAM_KEY || env.UPSTREAM_API_KEY || '' };
  }
  const matched = channels.find(
    (c) => c.enabled !== false && (!c.models?.length || c.models.includes(model?.id)),
  );
  if (matched) {
    return { upstreamUrl: matched.baseUrl, apiKey: matched.apiKey };
  }
  return {
    upstreamUrl: settings.imageUpstreamUrl || env.IMAGE_UPSTREAM_URL || env.UPSTREAM_BASE_URL || '',
    apiKey: settings.imageUpstreamKey || env.IMAGE_UPSTREAM_KEY || env.UPSTREAM_API_KEY || '',
  };
}

async function startImageGeneration(
  store,
  {
    userId,
    prompt,
    negativePrompt = '',
    modelId,
    size = '1024x1024',
    quality = 'standard',
    n = 1,
    style = '',
    referenceImage = '',
    storagePreference = 'auto',
  },
) {
  const settings = typeof store.getSettings === 'function' ? await store.getSettings() : {};
  const cleanPrompt = validatePromptSafety(prompt, settings.blockedTerms);
  const cleanNegative = String(negativePrompt || '').trim().slice(0, 1000);
  const [activeModels, activeChannels, userGroup, activeCount, storageUsage] = await Promise.all([
    typeof store.listImageModels === 'function' ? store.listImageModels({ activeOnly: true }) : [],
    typeof store.listChannels === 'function' ? store.listChannels({ activeOnly: true }) : [],
    typeof store.getUserGroup === 'function'
      ? store.getUserGroup(userId)
      : { discount: 1.0, maxConcurrency: 3, storageQuotaMb: 50 },
    typeof store.countActiveImageTasks === 'function' ? store.countActiveImageTasks(userId) : 0,
    typeof store.getUserStorageUsageBytes === 'function'
      ? store.getUserStorageUsageBytes(userId)
      : { usedBytes: 0, cloudCount: 0 },
  ]);
  const maxConc = Math.max(1, Number(userGroup?.maxConcurrency || 3));
  if (activeCount >= maxConc) {
    throw new BillingError('CONCURRENCY_LIMIT', `当前并发任务已达上限 (${maxConc})，请等待完成后重试`, 429);
  }
  const quotaBytes = Math.max(0, Number(userGroup?.storageQuotaMb ?? 50)) * 1024 * 1024;
  const saveToDisk = storagePreference !== 'local' && Number(storageUsage?.usedBytes || 0) < quotaBytes;
  const models = activeModels;
  if (!models.length) {
    throw new BillingError('NO_IMAGE_MODEL', '管理员尚未配置生图模型，请联系管理员', 400);
  }
  const { model, totalCredits, count } = calculateImageCost({
    modelId,
    size,
    quality,
    n,
    models,
    discount: userGroup?.discount ?? 1.0,
  });

  const taskId = `img_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  await holdCredits(store, {
    userId,
    amount: totalCredits,
    taskId,
    reason: `生图 ${modelId} ×${count} (${size})`,
  });

  const fullPrompt = style ? `${cleanPrompt}, ${style}` : cleanPrompt;
  const taskDoc = {
    taskId,
    userId,
    prompt: cleanPrompt,
    negativePrompt: cleanNegative,
    style,
    hasReferenceImage: Boolean(referenceImage),
    modelId,
    size,
    quality,
    count,
    creditsCost: totalCredits,
    storageMode: saveToDisk ? 'cloud' : 'local',
    totalBytes: 0,
    status: 'processing',
    images: [],
    error: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  await store.createImageTask(taskDoc);

  const upstreams = resolveImageUpstreams({
    model,
    channels: activeChannels,
    settings,
  });
  const generatedDir = getGeneratedDir();

  setImmediate(async () => {
    try {
      if (!upstreams.length) {
        throw new Error('未配置可用的生图上游，请联系管理员在渠道管理中添加渠道');
      }
      let items;
      let lastErr;
      for (const up of upstreams) {
        try {
          items = await callUpstreamImageApi({
            upstreamUrl: up.upstreamUrl,
            apiKey: up.apiKey,
            model: model.upstreamModel || modelId,
            prompt: fullPrompt,
            negativePrompt: cleanNegative,
            size,
            quality,
            n: count,
            referenceImage,
          });
          if (items && items.length) break;
          lastErr = new Error('上游返回为空');
        } catch (e) {
          lastErr = e;
        }
      }
      if (!items || !items.length) {
        throw lastErr || new Error('所有生图上游均失败');
      }

      const images = (
        await Promise.all(
          items.map((item, idx) =>
            persistImageItemAsync(item, taskId, idx, generatedDir, { saveToDisk }),
          ),
        )
      ).filter(Boolean);

      if (!images.length) {
        throw new Error('上游返回的图片格式无效');
      }

      const totalBytes = saveToDisk
        ? images.reduce((sum, img) => sum + Number(img.sizeBytes || 0), 0)
        : 0;

      await settleHold(store, { taskId, actualAmount: totalCredits });
      await store.updateImageTask(taskId, {
        status: 'completed',
        storageMode: saveToDisk ? 'cloud' : 'local',
        totalBytes,
        images,
        updatedAt: new Date(),
      });
    } catch (err) {
      await refundHold(store, { taskId, reason: err.message || 'image_generation_failed' }).catch(() => {});
      await store.updateImageTask(taskId, {
        status: 'failed',
        error: err.message || '生成失败，积分已自动退回',
        updatedAt: new Date(),
      });
    }
  });

  return taskDoc;
}

async function recoverStaleImageTasks(store) {
  if (typeof store.listAllImageTasks !== 'function') return 0;
  const stale = await store.listAllImageTasks({ limit: 200, status: 'processing' });
  let recovered = 0;
  for (const task of stale) {
    await refundHold(store, { taskId: task.taskId, reason: '服务重启，预扣积分已自动退回' }).catch(() => {});
    await store.updateImageTask(task.taskId, {
      status: 'failed',
      error: '服务重启，预扣积分已自动退回',
      updatedAt: new Date(),
    });
    recovered += 1;
  }
  return recovered;
}

module.exports = {
  IMAGE_MODELS,
  SIZE_MULTIPLIER,
  QUALITY_MULTIPLIER,
  validatePromptSafety,
  calculateImageCost,
  resolveImageUpstream,
  resolveImageUpstreams,
  callUpstreamImageApi,
  persistImageItemAsync,
  startImageGeneration,
  recoverStaleImageTasks,
  getGeneratedDir,
  getStagingDir,
  cleanupExpiredStagingFiles,
};
