const { Readable } = require('stream');

const MODEL_CACHE_TTL_MS = 60_000;
const modelCache = new Map();

function pickChatChannels(channels, modelId) {
  const active = channels.filter((c) => c.enabled !== false && c.type !== 'image');
  const exact = active.filter((c) => Array.isArray(c.models) && c.models.includes(modelId));
  const wildcard = active.filter((c) => !c.models || c.models.length === 0);
  return [...exact, ...wildcard];
}

async function fetchChannelModels(ch, fetchImpl = fetch) {
  if (Array.isArray(ch.models) && ch.models.length > 0) {
    return ch.models;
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
    const list = Array.isArray(data.data) ? data.data.map((m) => m.id).filter(Boolean) : [];
    modelCache.set(ch.id, { at: Date.now(), models: list });
    return list;
  } catch {
    return [];
  }
}

async function proxyWithFailover({ channels, pathSuffix, method = 'POST', body, fetchImpl = fetch }) {
  let lastError = null;
  let lastStatus = 502;
  let lastText = 'No available upstream channel';

  for (const ch of channels) {
    const base = String(ch.baseUrl || '').replace(/\/+$/, '');
    const target = `${base}${pathSuffix}`;
    try {
      const res = await fetchImpl(target, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(ch.apiKey ? { Authorization: `Bearer ${ch.apiKey}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });

      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        return { res, channel: ch };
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
  // OpenAI-compatible model listing backed by active channels in MongoDB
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
            seen.set(id, { id, object: 'model', created: 0, owned_by: ch.name || 'banchat' });
          }
        }
      });
      res.json({ object: 'list', data: Array.from(seen.values()) });
    }),
  );

  // OpenAI-compatible chat/completions, responses, embeddings, images forwarding
  for (const suffix of ['/chat/completions', '/responses', '/embeddings', '/images/generations']) {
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
              message: '未配置可用渠道，请管理员先在 /admin 后台“渠道与倍率”中添加渠道',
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
        res.status(upstream.status);
        const contentType = upstream.headers.get('content-type');
        if (contentType) res.setHeader('Content-Type', contentType);

        if (upstream.body && req.body?.stream) {
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Connection', 'keep-alive');
          const nodeStream = Readable.fromWeb(upstream.body);
          nodeStream.on('error', () => res.end());
          return nodeStream.pipe(res);
        }

        const text = await upstream.text();
        return res.send(text);
      }),
    );
  }
}

module.exports = {
  pickChatChannels,
  fetchChannelModels,
  proxyWithFailover,
  registerGatewayRoutes,
};
