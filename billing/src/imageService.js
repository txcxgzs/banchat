const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const net = require('net');
const dns = require('dns').promises;
const { BillingError, holdCredits, settleHold, refundHold } = require('./ledger');
const { sortChannelsByPriorityAndWeight } = require('./gatewayRoutes');

// Reference images are fetched server-side from user-supplied URLs, so every
// request must target a public host: http(s) only, and loopback / private /
// link-local / reserved ranges (v4 and v6) are refused before any fetch.
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true; // CGNAT
    if (parts[0] === 169 && parts[1] === 254) return true; // link-local (incl. cloud metadata)
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 192 && parts[1] === 0 && parts[2] === 2) return true; // TEST-NET-1
    if (parts[0] === 198 && (parts[1] === 18 || parts[1] === 19)) return true; // benchmark
    if (parts[0] === 198 && parts[1] === 51 && parts[2] === 100) return true; // TEST-NET-2
    if (parts[0] === 203 && parts[1] === 0 && parts[2] === 113) return true; // TEST-NET-3
    if (parts[0] >= 224) return true; // multicast + reserved
    return false;
  }
  const v6 = String(ip).toLowerCase().replace(/^\[|\]$/g, '');
  if (v6 === '::' || v6 === '::1') return true;
  if (/^f[cd]/.test(v6)) return true; // fc00::/7 unique local
  if (/^fe[89ab]/.test(v6)) return true; // fe80::/10 link-local
  if (v6.startsWith('::ffff:')) return isPrivateIp(v6.slice(7)); // v4-mapped
  return false;
}

async function assertPublicHttpUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || ''));
  } catch {
    throw new Error('参考图 URL 无效');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('参考图 URL 仅支持 http/https');
  }
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('参考图 URL 不允许指向内网地址');
  }
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('参考图 URL 不允许指向内网地址');
    }
    return;
  }
  let addresses;
  try {
    addresses = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error('参考图地址无法解析，请检查链接');
  }
  for (const { address } of addresses) {
    if (isPrivateIp(address)) {
      throw new Error('参考图 URL 不允许指向内网地址');
    }
  }
}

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

// Upstream API dialects: 'openai' (OpenAI /images/generations compatible)
// and 'venice' (Venice native POST /image/generate).
function normalizeExtraParams(raw) {
  if (!raw) return {};
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  return obj;
}

function parseSizeToDimensions(size) {
  const match = String(size || '').match(/^(\d{2,5})x(\d{2,5})$/);
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  return width > 0 && height > 0 ? { width, height } : null;
}

function isVeniceDialect(dialect, upstreamUrl) {
  if (dialect === 'venice') return true;
  if (dialect && dialect !== 'venice') return false;
  // Auto-detect when the channel points straight at api.venice.ai
  return /venice\.ai/i.test(String(upstreamUrl || ''));
}

function veniceImageEndpoint(baseUrl) {
  let base = String(baseUrl || '').trim().replace(/\/+$/, '');
  base = base.replace(/\/images\/generations$/, '').replace(/\/image\/generate$/, '');
  if (!/\/api\/v1$/.test(base) && /venice\.ai/i.test(base)) {
    base = `${base}/api/v1`;
  }
  return `${base}/image/generate`;
}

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
    await assertPublicHttpUrl(raw);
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

async function callVeniceImageApi({
  upstreamUrl,
  apiKey,
  model,
  prompt,
  negativePrompt = '',
  size,
  extraParams = {},
  fetchImpl = fetch,
}) {
  const base = String(upstreamUrl || '').replace(/\/+$/, '');
  if (!base || !apiKey) {
    throw new Error('未配置生图上游地址或密钥（渠道 BaseURL / API Key）');
  }
  const endpoint = veniceImageEndpoint(base);
  const extra = normalizeExtraParams(extraParams);
  const body = {
    model,
    prompt,
    // Banchat ships uncensored generation: default to safe_mode off unless the
    // admin explicitly forces it via channel/model extraParams.
    safe_mode: extra.safe_mode !== undefined ? Boolean(extra.safe_mode) : false,
    hide_watermark: extra.hide_watermark !== undefined ? Boolean(extra.hide_watermark) : true,
    format: extra.format || 'png',
  };
  const dims = parseSizeToDimensions(size);
  if (dims) {
    body.width = dims.width;
    body.height = dims.height;
  }
  if (negativePrompt) {
    body.negative_prompt = negativePrompt;
  }
  const reserved = new Set([
    'safe_mode',
    'hide_watermark',
    'format',
    'model',
    'prompt',
    'negative_prompt',
    'width',
    'height',
    'moderation',
    'n',
    'quality',
    'size',
    'image',
    'response_format',
  ]);
  for (const [key, value] of Object.entries(extra)) {
    if (reserved.has(key) || value === undefined || value === null || value === '') continue;
    body[key] = value;
  }

  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (String(res.headers.get('x-venice-is-content-violation') || '').toLowerCase() === 'true') {
    throw new Error('上游判定内容违规，已终止生成');
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Venice 生图失败 (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const rawImages = Array.isArray(data.images) ? data.images : [];
  const items = rawImages
    .map((img) => (typeof img === 'string' && img ? { b64_json: img } : null))
    .filter(Boolean);
  if (!items.length) {
    throw new Error('Venice 未返回任何图片');
  }
  return items;
}

async function callUpstreamImageApi({
  upstreamUrl,
  apiKey,
  model,
  prompt,
  negativePrompt = '',
  size,
  quality,
  n = 1,
  referenceImage = '',
  dialect = '',
  extraParams = {},
  fetchImpl = fetch,
}) {
  // Venice native endpoint returns exactly one image per request; split n into
  // sequential single-image calls and keep partial successes.
  if (isVeniceDialect(dialect, upstreamUrl)) {
    const count = Math.max(1, Math.min(Number(n) || 1, 4));
    const results = [];
    for (let i = 0; i < count; i += 1) {
      try {
        const items = await callVeniceImageApi({
          upstreamUrl,
          apiKey,
          model,
          prompt,
          negativePrompt,
          size,
          extraParams,
          fetchImpl,
        });
        results.push(...items);
      } catch (err) {
        if (results.length === 0) throw err;
        break; // keep the partial batch, stop issuing further requests
      }
    }
    return results;
  }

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
  const extra = normalizeExtraParams(extraParams);
  for (const [key, value] of Object.entries(extra)) {
    if (key === 'safe_mode' || value === undefined || value === null || value === '') continue;
    bodyPayload[key] = value;
  }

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
      dialect: model.dialect || '',
      extraParams: normalizeExtraParams(model.extraParams),
    });
  }
  // Channel pinned by the admin for this model (NewAPI-style binding) wins over
  // the general by-models matching below.
  if (model?.channelId) {
    const bound = channels.find((c) => c.id === model.channelId && c.enabled !== false);
    if (bound) {
      push({
        upstreamUrl: bound.baseUrl,
        apiKey: bound.apiKey,
        dialect: bound.dialect,
        extraParams: normalizeExtraParams(bound.extraParams),
        channelName: bound.name,
      });
    }
  }
  const matched = channels.filter(
    (c) =>
      c.enabled !== false &&
      c.id !== model?.channelId &&
      (!c.models?.length || c.models.includes(model?.id)),
  );
  for (const c of sortChannelsByPriorityAndWeight(matched, rng)) {
    push({
      upstreamUrl: c.baseUrl,
      apiKey: c.apiKey,
      dialect: c.dialect,
      extraParams: normalizeExtraParams(c.extraParams),
      channelName: c.name,
    });
  }
  push({
    upstreamUrl: settings.imageUpstreamUrl || env.IMAGE_UPSTREAM_URL || env.UPSTREAM_BASE_URL || '',
    apiKey: settings.imageUpstreamKey || env.IMAGE_UPSTREAM_KEY || env.UPSTREAM_API_KEY || '',
  });
  return list;
}

function resolveImageUpstream({ model, channels = [], settings = {}, env = process.env }) {
  if (model?.upstreamUrl) {
    return {
      upstreamUrl: model.upstreamUrl,
      apiKey: model.apiKey || settings.imageUpstreamKey || env.IMAGE_UPSTREAM_KEY || env.UPSTREAM_API_KEY || '',
      dialect: model.dialect || '',
      extraParams: normalizeExtraParams(model.extraParams),
    };
  }
  if (model?.channelId) {
    const bound = channels.find((c) => c.id === model.channelId && c.enabled !== false);
    if (bound) {
      return {
        upstreamUrl: bound.baseUrl,
        apiKey: bound.apiKey,
        dialect: bound.dialect,
        extraParams: normalizeExtraParams(bound.extraParams),
      };
    }
  }
  const matched = channels.find(
    (c) => c.enabled !== false && (!c.models?.length || c.models.includes(model?.id)),
  );
  if (matched) {
    return {
      upstreamUrl: matched.baseUrl,
      apiKey: matched.apiKey,
      dialect: matched.dialect,
      extraParams: normalizeExtraParams(matched.extraParams),
    };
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
  const { model, unitCredits, totalCredits, count } = calculateImageCost({
    modelId,
    size,
    quality,
    n,
    models,
    discount: userGroup?.discount ?? 1.0,
  });

  // Membership gate (parity with the chat-side billingGate): storefront image
  // models can be mapped to member groups in billing settings. The lookup
  // matches the public model id or the upstream model name; group expiry is
  // already resolved by store.getUserGroup (falls back to 'default').
  const premiumModels =
    settings.premiumModels && typeof settings.premiumModels === 'object' && !Array.isArray(settings.premiumModels)
      ? settings.premiumModels
      : {};
  const allowedGroups = premiumModels[modelId] ?? premiumModels[model.upstreamModel || ''];
  if (Array.isArray(allowedGroups) && allowedGroups.length > 0) {
    const groupId = userGroup?.id || 'default';
    if (!allowedGroups.map(String).includes(groupId)) {
      throw new BillingError('PREMIUM_MODEL_LOCKED', '该模型为会员专属，请升级会员后使用', 403);
    }
  }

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
            dialect: up.dialect,
            extraParams: up.extraParams,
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

      // Partial delivery (e.g. Venice n-split where some requests failed) settles
      // by the number of images actually produced; the ledger refunds the rest.
      const actualAmount = Math.max(0, Math.min(totalCredits, unitCredits * images.length));
      await settleHold(store, { taskId, actualAmount });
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

async function recoverStaleImageTasks(store, { maxAgeMs = 10 * 60 * 1000 } = {}) {
  if (typeof store.listAllImageTasks !== 'function') return 0;
  const stale = await store.listAllImageTasks({ limit: 200, status: 'processing' });
  const cutoff = Date.now() - maxAgeMs;
  let recovered = 0;
  for (const task of stale) {
    // Only recover tasks that have been stuck long enough; recent ones may still
    // be generating (e.g. right after a rolling update or on a second replica).
    if (new Date(task.createdAt || 0).getTime() >= cutoff) continue;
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
  isPrivateIp,
  assertPublicHttpUrl,
  normalizeExtraParams,
  parseSizeToDimensions,
  isVeniceDialect,
  veniceImageEndpoint,
  validatePromptSafety,
  calculateImageCost,
  resolveImageUpstream,
  resolveImageUpstreams,
  callUpstreamImageApi,
  callVeniceImageApi,
  persistImageItemAsync,
  startImageGeneration,
  recoverStaleImageTasks,
  getGeneratedDir,
  getStagingDir,
  cleanupExpiredStagingFiles,
};
