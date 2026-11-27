const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { BillingError, holdCredits, settleHold, refundHold } = require('./ledger');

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

const BLOCKED_TERMS = ['nsfw', 'nude', 'porn', 'hentai', 'gore', 'bloodshed'];

function validatePromptSafety(prompt, extraTerms = null) {
  const text = String(prompt || '').trim();
  if (!text) {
    throw new BillingError('INVALID_PROMPT', '请输入画面描述（Prompt）');
  }
  if (text.length > 2000) {
    throw new BillingError('INVALID_PROMPT', 'Prompt 长度不能超过 2000 字符');
  }
  const terms = Array.isArray(extraTerms) && extraTerms.length ? extraTerms : BLOCKED_TERMS;
  const lower = text.toLowerCase();
  if (terms.some((term) => term && lower.includes(String(term).toLowerCase()))) {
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

async function callUpstreamImageApi({ upstreamUrl, apiKey, model, prompt, size, quality, n, fetchImpl = fetch }) {
  const base = String(upstreamUrl || '').replace(/\/+$/, '');
  if (!base || !apiKey) {
    throw new Error('未配置生图上游地址或密钥（IMAGE_UPSTREAM_URL / IMAGE_UPSTREAM_KEY）');
  }
  const endpoint = base.endsWith('/images/generations') ? base : `${base}/images/generations`;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model, prompt, size, quality, n }),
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

function persistImageItem(item, taskId, idx, generatedDir) {
  if (item.b64_json) {
    const filename = `${taskId}_${idx}.png`;
    const filePath = path.join(generatedDir, filename);
    fs.writeFileSync(filePath, Buffer.from(item.b64_json, 'base64'));
    return {
      url: `/billing/images/file/${filename}`,
      filename,
      revisedPrompt: item.revised_prompt || null,
    };
  }
  if (item.url) {
    return {
      url: item.url,
      filename: null,
      revisedPrompt: item.revised_prompt || null,
    };
  }
  return null;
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

async function startImageGeneration(store, { userId, prompt, modelId, size = '1024x1024', quality = 'standard', n = 1, style = '', referenceImage = '' }) {
  const settings = typeof store.getSettings === 'function' ? await store.getSettings() : {};
  const cleanPrompt = validatePromptSafety(prompt, settings.blockedTerms);
  const [activeModels, activeChannels, userGroup] = await Promise.all([
    typeof store.listImageModels === 'function' ? store.listImageModels({ activeOnly: true }) : IMAGE_MODELS,
    typeof store.listChannels === 'function' ? store.listChannels({ activeOnly: true }) : [],
    typeof store.getUserGroup === 'function' ? store.getUserGroup(userId) : { discount: 1.0 },
  ]);
  const models = activeModels.length ? activeModels : IMAGE_MODELS;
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

  const refHint = referenceImage ? `, reference image: ${String(referenceImage).slice(0, 300)}` : '';
  const fullPrompt = `${style ? `${cleanPrompt}, ${style}` : cleanPrompt}${refHint}`;
  const taskDoc = {
    taskId,
    userId,
    prompt: cleanPrompt,
    style,
    modelId,
    size,
    quality,
    count,
    creditsCost: totalCredits,
    status: 'processing',
    images: [],
    error: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  await store.createImageTask(taskDoc);

  const { upstreamUrl, apiKey } = resolveImageUpstream({
    model,
    channels: activeChannels,
    settings,
  });
  const generatedDir = getGeneratedDir();

  setImmediate(async () => {
    try {
      const items = await callUpstreamImageApi({
        upstreamUrl,
        apiKey,
        model: model.upstreamModel || modelId,
        prompt: fullPrompt,
        size,
        quality,
        n: count,
      });

      const images = items
        .map((item, idx) => persistImageItem(item, taskId, idx, generatedDir))
        .filter(Boolean);

      if (!images.length) {
        throw new Error('上游返回的图片格式无效');
      }

      await settleHold(store, { taskId, actualAmount: totalCredits });
      await store.updateImageTask(taskId, {
        status: 'completed',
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

module.exports = {
  IMAGE_MODELS,
  SIZE_MULTIPLIER,
  QUALITY_MULTIPLIER,
  validatePromptSafety,
  calculateImageCost,
  resolveImageUpstream,
  startImageGeneration,
  getGeneratedDir,
};
