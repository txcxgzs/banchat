const { Readable, Transform } = require('stream');

const MODEL_CACHE_TTL_MS = 60_000;
const modelCache = new Map();

function normalizeMapping(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function resolveUpstreamModel(channel, publicModelId) {
  const mapping = normalizeMapping(channel?.modelMapping);
  return mapping[publicModelId] || publicModelId;
}

function getExposedModels(channel) {
  const mappingKeys = Object.keys(normalizeMapping(channel?.modelMapping));
  const listed = Array.isArray(channel?.models) ? channel.models : [];
  // Expose alias keys + any explicitly listed models; hide mapped real upstream targets
  const targets = new Set(Object.values(normalizeMapping(channel?.modelMapping)));
  const combined = [...mappingKeys, ...listed.filter((m) => !targets.has(m))];
  return Array.from(new Set(combined.filter(Boolean)));
}

function sortChannelsByPriorityAndWeight(channels, rng = Math.random) {
  const byPriority = new Map();
  for (const ch of channels) {
    const p = Number(ch?.priority ?? 10);
    if (!byPriority.has(p)) byPriority.set(p, []);
    byPriority.get(p).push(ch);
  }
  const priorities = Array.from(byPriority.keys()).sort((a, b) => b - a);
  const result = [];
  for (const p of priorities) {
    const pool = [...byPriority.get(p)];
    while (pool.length > 0) {
      const totalWeight = pool.reduce((sum, ch) => sum + Math.max(1, Number(ch?.weight ?? 100)), 0);
      let roll = rng() * totalWeight;
      let pickedIdx = pool.length - 1;
      for (let i = 0; i < pool.length; i += 1) {
        roll -= Math.max(1, Number(pool[i]?.weight ?? 100));
        if (roll <= 0) {
          pickedIdx = i;
          break;
        }
      }
      result.push(pool.splice(pickedIdx, 1)[0]);
    }
  }
  return result;
}

function pickChatChannels(channels, publicModelId, rng = Math.random) {
  const active = channels.filter((c) => c.enabled !== false && c.type !== 'image');
  const exact = active.filter((c) => {
    const mapping = normalizeMapping(c.modelMapping);
    if (mapping[publicModelId]) return true;
    return Array.isArray(c.models) && c.models.includes(publicModelId);
  });
  const wildcard = active.filter((c) => {
    const hasMap = Object.keys(normalizeMapping(c.modelMapping)).length > 0;
    const hasList = Array.isArray(c.models) && c.models.length > 0;
    return !hasMap && !hasList;
  });
  return [
    ...sortChannelsByPriorityAndWeight(exact, rng),
    ...sortChannelsByPriorityAndWeight(wildcard, rng),
  ];
}

async function fetchChannelModels(ch, fetchImpl = fetch) {
  const exposed = getExposedModels(ch);
  if (exposed.length > 0) {
    return exposed;
  }
  const cached = modelCache.get(ch.id);
  if (cached && Date.now() - cached.at < MODEL_CACHE_TTL_MS) {
    return cached.models;
  }
  try {
    const base = String(ch.baseUrl || '').replace(/\/+$/, '');
    const url = base.endsWith('/models') ? base : `${base}/models`;
    const res = await fetchImpl(url, {
      headers: ch.apiKey ? { Authorization: `Bearer ${ch.apiKey}` } : {},
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    // Some upstreams (e.g. Venice) mix image/character/audio models into /models;
    // the chat gateway only routes text models.
    const list = Array.isArray(data.data)
      ? data.data
          .filter((m) => m && m.id && (!m.type || m.type === 'text'))
          .map((m) => m.id)
      : [];
    modelCache.set(ch.id, { at: Date.now(), models: list });
    return list;
  } catch {
    return [];
  }
}

function maskModelInText(text, upstreamModel, publicModel) {
  if (!upstreamModel || !publicModel || upstreamModel === publicModel) {
    return text;
  }
  return text.split(`"model":"${upstreamModel}"`).join(`"model":"${publicModel}"`)
    .split(`"model": "${upstreamModel}"`).join(`"model": "${publicModel}"`);
}

/**
 * SSE-safe model-name masker. Upstream model names must never leak to the client,
 * so masking runs per complete SSE event ("\n\n" delimited) instead of per raw
 * chunk — a chunk boundary can otherwise split the match or a multi-byte UTF-8
 * character in half.
 */
function createSseMaskTransform(upstreamModel, publicModel) {
  let pending = Buffer.alloc(0);
  return new Transform({
    transform(chunk, _enc, cb) {
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      const parts = [];
      let idx;
      while ((idx = pending.indexOf('\n\n')) !== -1) {
        const event = pending.subarray(0, idx);
        const masked = maskModelInText(event.toString('utf8'), upstreamModel, publicModel);
        parts.push(Buffer.from(masked, 'utf8'), Buffer.from('\n\n'));
        pending = pending.subarray(idx + 2);
      }
      cb(null, parts.length ? Buffer.concat(parts) : undefined);
    },
    flush(cb) {
      if (pending.length) {
        cb(null, Buffer.from(maskModelInText(pending.toString('utf8'), upstreamModel, publicModel), 'utf8'));
        pending = Buffer.alloc(0);
      } else {
        cb(null);
      }
    },
  });
}

async function proxyWithFailover({ channels, pathSuffix, method = 'POST', body, fetchImpl = fetch }) {
  let lastError = null;
  let lastStatus = 502;
  let lastText = 'No available upstream channel';
  const publicModel = String(body?.model || '');

  for (const ch of channels) {
    const base = String(ch.baseUrl || '').replace(/\/+$/, '');
    const target = `${base}${pathSuffix}`;
    const upstreamModel = publicModel ? resolveUpstreamModel(ch, publicModel) : '';
    const forwardedBody = body && publicModel ? { ...body, model: upstreamModel } : body;
    try {
      const res = await fetchImpl(target, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(ch.apiKey ? { Authorization: `Bearer ${ch.apiKey}` } : {}),
        },
        body: forwardedBody ? JSON.stringify(forwardedBody) : undefined,
      });

      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        return { res, channel: ch, upstreamModel, publicModel };
      }
      lastStatus = res.status;
      lastText = await res.text().catch(() => `Upstream ${res.status}`);
    } catch (err) {
      lastError = err;
    }
  }

  return {
    res: null,
    status: lastStatus,
    errorText: lastError ? lastError.message : lastText,
  };
}

function registerGatewayRoutes(app, { store, requireAdmin, asyncHandler }) {
  app.get(
    '/billing/v1/models',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const channels = await store.listChannels({ activeOnly: true });
      const chatChannels = channels.filter((c) => c.type !== 'image');
      const seen = new Map();
      const lists = await Promise.all(chatChannels.map((ch) => fetchChannelModels(ch)));
      chatChannels.forEach((ch, idx) => {
        for (const id of lists[idx]) {
          if (!seen.has(id)) {
            seen.set(id, { id, object: 'model', created: 0, owned_by: 'banchat' });
          }
        }
      });
      res.json({ object: 'list', data: Array.from(seen.values()) });
    }),
  );

  // Chat-style proxy only. Image generation is served by the dedicated
  // /billing/images/* routes (with channel failover in imageService), and the
  // channel picker below intentionally excludes image-type channels.
  for (const suffix of ['/chat/completions', '/responses', '/embeddings']) {
    app.post(
      `/billing/v1${suffix}`,
      requireAdmin,
      asyncHandler(async (req, res) => {
        const allChannels = await store.listChannels({ activeOnly: true });
        const modelId = String(req.body?.model || '');
        const candidates = pickChatChannels(allChannels, modelId);
        if (!candidates.length) {
          return res.status(503).json({
            error: {
              message: '未配置可用渠道，请管理员先在 /admin 后台“渠道池与倍率”中添加渠道',
              type: 'no_available_channel',
            },
          });
        }

        const result = await proxyWithFailover({
          channels: candidates,
          pathSuffix: suffix,
          method: 'POST',
          body: req.body,
        });

        if (!result.res) {
          return res.status(result.status || 502).json({
            error: { message: result.errorText, type: 'upstream_error' },
          });
        }

        const upstream = result.res;
        if (typeof store.incrementChannelStats === 'function' && result.channel?.id) {
          store.incrementChannelStats(result.channel.id, { ok: upstream.ok }).catch(() => {});
        }
        res.status(upstream.status);
        const contentType = upstream.headers.get('content-type');
        if (contentType) res.setHeader('Content-Type', contentType);

        if (upstream.body && req.body?.stream) {
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Connection', 'keep-alive');
          const nodeStream = Readable.fromWeb(upstream.body);
          const masker = createSseMaskTransform(result.upstreamModel, result.publicModel);
          nodeStream.on('error', () => res.end());
          return nodeStream.pipe(masker).pipe(res);
        }

        const text = await upstream.text();
        return res.send(maskModelInText(text, result.upstreamModel, result.publicModel));
      }),
    );
  }
}

module.exports = {
  normalizeMapping,
  resolveUpstreamModel,
  getExposedModels,
  sortChannelsByPriorityAndWeight,
  pickChatChannels,
  fetchChannelModels,
  maskModelInText,
  createSseMaskTransform,
  proxyWithFailover,
  registerGatewayRoutes,
};
