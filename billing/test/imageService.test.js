const test = require('node:test');
const assert = require('node:assert/strict');
const { BillingError } = require('../src/ledger');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  validatePromptSafety,
  calculateImageCost,
  resolveImageUpstream,
  resolveImageUpstreams,
  callUpstreamImageApi,
  callVeniceImageApi,
  veniceImageEndpoint,
  isVeniceDialect,
  assertPublicHttpUrl,
  recoverStaleImageTasks,
  startImageGeneration,
  persistImageItemAsync,
  cleanupExpiredStagingFiles,
} = require('../src/imageService');

test('validatePromptSafety allows uncensored prompts by default and blocks configured admin terms', () => {
  assert.equal(validatePromptSafety('  a cat in space  '), 'a cat in space');
  assert.equal(validatePromptSafety('artistic nude study'), 'artistic nude study');
  assert.throws(
    () => validatePromptSafety(''),
    (err) => err instanceof BillingError && err.code === 'INVALID_PROMPT',
  );
  assert.throws(
    () => validatePromptSafety('custom forbidden word', ['forbidden']),
    (err) => err instanceof BillingError && err.code === 'CONTENT_BLOCKED',
  );
});

test('callUpstreamImageApi uses /images/edits multipart when referenceImage is provided and falls back on 404', async () => {
  const calls = [];
  const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
  const fakeFetch = async (url, opts) => {
    calls.push({ url, isForm: opts.body instanceof FormData });
    if (url.endsWith('/images/edits')) {
      return new Response('not supported', { status: 404 });
    }
    return new Response(JSON.stringify({ data: [{ url: 'https://cdn.example.com/out.png' }] }), { status: 200 });
  };
  const items = await callUpstreamImageApi({
    upstreamUrl: 'https://api.example.com/v1',
    apiKey: 'sk-test',
    model: 'flux-pro',
    prompt: 'keep composition',
    size: '1024x1024',
    quality: 'standard',
    n: 1,
    referenceImage: dataUrl,
    fetchImpl: fakeFetch,
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://api.example.com/v1/images/edits');
  assert.equal(calls[0].isForm, true);
  assert.equal(calls[1].url, 'https://api.example.com/v1/images/generations');
  assert.equal(items[0].url, 'https://cdn.example.com/out.png');
});

test('calculateImageCost applies size, quality, and count multipliers', () => {
  const std = calculateImageCost({ modelId: 'flux-schnell', size: '1024x1024', quality: 'standard', n: 1 });
  assert.equal(std.totalCredits, 10);

  const hdWide = calculateImageCost({ modelId: 'flux-pro', size: '1792x1024', quality: 'hd', n: 2 });
  // 60 * 1.25 * 1.5 = 112.5 -> ceil 113 per image, * 2 = 226
  assert.equal(hdWide.unitCredits, 113);
  assert.equal(hdWide.totalCredits, 226);

  assert.throws(
    () => calculateImageCost({ modelId: 'unknown-model' }),
    (err) => err instanceof BillingError && err.code === 'INVALID_MODEL',
  );

  // Disabled or custom dynamic models
  const customModels = [{ id: 'my-flux', baseCredits: 25, enabled: false }];
  assert.throws(
    () => calculateImageCost({ modelId: 'my-flux', models: customModels }),
    (err) => err instanceof BillingError && err.code === 'INVALID_MODEL',
  );
  const enabledCustom = calculateImageCost({
    modelId: 'my-flux',
    models: [{ id: 'my-flux', baseCredits: 25, enabled: true }],
  });
  assert.equal(enabledCustom.totalCredits, 25);

  const vipDiscount = calculateImageCost({
    modelId: 'flux-pro',
    size: '1024x1024',
    quality: 'standard',
    n: 1,
    discount: 0.8,
  });
  assert.equal(vipDiscount.totalCredits, 48); // 60 * 0.8
});

test('resolveImageUpstream prioritizes model override, then matching channel, then global settings', () => {
  const channels = [
    { id: 'c1', baseUrl: 'https://ch1.example.com/v1', apiKey: 'k1', models: ['flux-pro'], enabled: true },
    { id: 'c2', baseUrl: 'https://ch2.example.com/v1', apiKey: 'k2', models: [], enabled: true },
  ];
  const settings = { imageUpstreamUrl: 'https://global.example.com/v1', imageUpstreamKey: 'kg' };

  const fromModel = resolveImageUpstream({
    model: { id: 'flux-pro', upstreamUrl: 'https://override.example.com/v1', apiKey: 'km' },
    channels,
    settings,
  });
  assert.equal(fromModel.upstreamUrl, 'https://override.example.com/v1');

  const fromChannel = resolveImageUpstream({ model: { id: 'flux-pro' }, channels, settings });
  assert.equal(fromChannel.upstreamUrl, 'https://ch1.example.com/v1');

  const fromGlobal = resolveImageUpstream({ model: { id: 'flux-schnell' }, channels: [], settings });
  assert.equal(fromGlobal.upstreamUrl, 'https://global.example.com/v1');
});

test('persistImageItemAsync writes to disk in cloud mode, _staging in local mode, and cleanupExpiredStagingFiles purges stale files', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'banchat-img-'));
  const fakePng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const fakeFetch = async () =>
    new Response(fakePng, { status: 200, headers: { 'content-type': 'image/png' } });

  const cloudItem = await persistImageItemAsync(
    { url: 'https://temp.upstream.example/img.png' },
    'task_cloud',
    0,
    tmpDir,
    { saveToDisk: true, fetchImpl: fakeFetch },
  );
  assert.equal(cloudItem.filename, 'task_cloud_0.png');
  assert.equal(cloudItem.sizeBytes, fakePng.length);
  assert.equal(fs.existsSync(path.join(tmpDir, 'task_cloud_0.png')), true);

  const localItem = await persistImageItemAsync(
    { url: 'https://temp.upstream.example/img.png' },
    'task_local',
    0,
    tmpDir,
    { saveToDisk: false, fetchImpl: fakeFetch },
  );
  assert.equal(localItem.filename, 'task_local_0.png');
  assert.equal(localItem.staging, true);
  assert.equal(localItem.url, '/billing/images/staging/task_local_0.png');
  assert.equal(fs.existsSync(path.join(tmpDir, '_staging', 'task_local_0.png')), true);
  assert.equal(fs.existsSync(path.join(tmpDir, 'task_local_0.png')), false);

  const stagedPath = path.join(tmpDir, '_staging', 'task_local_0.png');
  const past = new Date(Date.now() - 60 * 60 * 1000);
  fs.utimesSync(stagedPath, past, past);
  const removed = cleanupExpiredStagingFiles(30 * 60 * 1000, tmpDir);
  assert.equal(removed, 1);
  assert.equal(fs.existsSync(stagedPath), false);
});

test('veniceImageEndpoint derives the native /image/generate path from common baseUrl shapes', () => {
  assert.equal(
    veniceImageEndpoint('https://api.venice.ai'),
    'https://api.venice.ai/api/v1/image/generate',
  );
  assert.equal(
    veniceImageEndpoint('https://api.venice.ai/api/v1'),
    'https://api.venice.ai/api/v1/image/generate',
  );
  assert.equal(
    veniceImageEndpoint('https://api.venice.ai/api/v1/images/generations'),
    'https://api.venice.ai/api/v1/image/generate',
  );
  // Relay without venice.ai in the URL: admin must include the /api/v1 prefix
  assert.equal(
    veniceImageEndpoint('https://relay.example.com/api/v1'),
    'https://relay.example.com/api/v1/image/generate',
  );
});

test('callVeniceImageApi posts the native payload and normalizes images[] to b64_json items', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return new Response(JSON.stringify({ images: ['aGVsbG8='], seed: 42 }), { status: 200 });
  };
  const items = await callVeniceImageApi({
    upstreamUrl: 'https://api.venice.ai/api/v1',
    apiKey: 'vk',
    model: 'lustify-v7',
    prompt: 'uncensored prompt',
    negativePrompt: 'blurry',
    size: '1024x1792',
    extraParams: { cfg_scale: 7, seed: 123 },
    fetchImpl: fakeFetch,
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.venice.ai/api/v1/image/generate');
  const body = calls[0].body;
  assert.equal(body.model, 'lustify-v7');
  assert.equal(body.prompt, 'uncensored prompt');
  assert.equal(body.safe_mode, false); // uncensored platform default
  assert.equal(body.hide_watermark, true);
  assert.equal(body.format, 'png');
  assert.equal(body.width, 1024);
  assert.equal(body.height, 1792);
  assert.equal(body.negative_prompt, 'blurry');
  assert.equal(body.cfg_scale, 7);
  assert.equal(body.seed, 123);
  assert.equal(body.size, undefined); // no OpenAI-style size
  assert.equal(body.n, undefined);
  assert.equal(body.quality, undefined);
  assert.deepEqual(items, [{ b64_json: 'aGVsbG8=' }]);
});

test('callUpstreamImageApi venice dialect splits n into sequential single-image requests', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ images: [Buffer.from(`img${calls}`).toString('base64')] }), {
      status: 200,
    });
  };
  const items = await callUpstreamImageApi({
    upstreamUrl: 'https://api.venice.ai/api/v1',
    apiKey: 'vk',
    model: 'lustify-v7',
    prompt: 'p',
    size: '1024x1024',
    n: 3,
    dialect: 'venice',
    fetchImpl: fakeFetch,
  });
  assert.equal(calls, 3);
  assert.equal(items.length, 3);
});

test('callUpstreamImageApi venice dialect keeps partial success and stops on first failure', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    if (calls === 2) {
      return new Response('boom', { status: 500 });
    }
    return new Response(JSON.stringify({ images: [Buffer.from(`img${calls}`).toString('base64')] }), {
      status: 200,
    });
  };
  const items = await callUpstreamImageApi({
    upstreamUrl: 'https://api.venice.ai/api/v1',
    apiKey: 'vk',
    model: 'lustify-v7',
    prompt: 'p',
    size: '1024x1024',
    n: 3,
    dialect: 'venice',
    fetchImpl: fakeFetch,
  });
  assert.equal(calls, 2);
  assert.equal(items.length, 1);
});

test('callUpstreamImageApi venice dialect honors extraParams safe_mode override and fails fast on first error', async () => {
  const bodies = [];
  const fakeFetch = async (_url, opts) => {
    bodies.push(JSON.parse(opts.body));
    return new Response('invalid prompt', { status: 422 });
  };
  await assert.rejects(
    callUpstreamImageApi({
      upstreamUrl: 'https://api.venice.ai/api/v1',
      apiKey: 'vk',
      model: 'm',
      prompt: 'p',
      size: '1024x1024',
      n: 2,
      dialect: 'venice',
      extraParams: { safe_mode: true },
      fetchImpl: fakeFetch,
    }),
  );
  assert.equal(bodies.length, 1); // fail fast, no second request
  assert.equal(bodies[0].safe_mode, true); // admin override respected
});

test('callVeniceImageApi surfaces content-violation as an error', async () => {
  const fakeFetch = async () =>
    new Response(JSON.stringify({ images: ['aGk='] }), {
      status: 200,
      headers: { 'x-venice-is-content-violation': 'true' },
    });
  await assert.rejects(
    callVeniceImageApi({
      upstreamUrl: 'https://api.venice.ai/api/v1',
      apiKey: 'vk',
      model: 'm',
      prompt: 'p',
      size: '1024x1024',
      fetchImpl: fakeFetch,
    }),
    /违规/,
  );
});

test('callUpstreamImageApi openai dialect merges extraParams (moderation) into the payload', async () => {
  const bodies = [];
  const fakeFetch = async (_url, opts) => {
    bodies.push(JSON.parse(opts.body));
    return new Response(JSON.stringify({ data: [{ b64_json: 'aGk=' }] }), { status: 200 });
  };
  await callUpstreamImageApi({
    upstreamUrl: 'https://relay.example.com/v1',
    apiKey: 'k',
    model: 'm',
    prompt: 'p',
    size: '1024x1024',
    quality: 'standard',
    n: 1,
    dialect: 'openai',
    extraParams: { moderation: 'low' },
    fetchImpl: fakeFetch,
  });
  assert.equal(bodies[0].moderation, 'low');
  assert.equal(bodies[0].size, '1024x1024');
});

test('isVeniceDialect auto-detects venice.ai URLs when dialect is unset', () => {
  assert.equal(isVeniceDialect('', 'https://api.venice.ai/api/v1'), true);
  assert.equal(isVeniceDialect('', 'https://relay.example.com/v1'), false);
  assert.equal(isVeniceDialect('openai', 'https://api.venice.ai/api/v1'), false);
});

test('resolveImageUpstreams carries dialect and extraParams from model override and channels', () => {
  const channels = [
    {
      id: 'c1',
      type: 'venice',
      dialect: 'venice',
      baseUrl: 'https://api.venice.ai/api/v1',
      apiKey: 'kv',
      models: ['lustify-v7'],
      extraParams: { hide_watermark: false },
      enabled: true,
    },
    { id: 'c2', baseUrl: 'https://relay.example.com/v1', apiKey: 'kr', models: ['other'], enabled: true },
  ];
  const list = resolveImageUpstreams({ model: { id: 'lustify-v7' }, channels, settings: {} });
  assert.equal(list.length, 1);
  assert.equal(list[0].dialect, 'venice');
  assert.deepEqual(list[0].extraParams, { hide_watermark: false });

  const withModelOverride = resolveImageUpstreams({
    model: { id: 'x', upstreamUrl: 'https://api.venice.ai/api/v1', extraParams: { safe_mode: true } },
    channels: [],
    settings: {},
  });
  assert.equal(withModelOverride[0].dialect, '');
  assert.deepEqual(withModelOverride[0].extraParams, { safe_mode: true });
});

test('resolveImageUpstreams pins a bound channelId first and skips it in the general pool', () => {
  const channels = [
    {
      id: 'bound',
      baseUrl: 'https://bound.example.com/v1',
      apiKey: 'kb',
      dialect: 'venice',
      extraParams: { seed: 7 },
      enabled: true,
    },
    {
      id: 'listed',
      baseUrl: 'https://listed.example.com/v1',
      apiKey: 'kl',
      models: ['flux-pro'],
      enabled: true,
    },
    { id: 'wild', baseUrl: 'https://wild.example.com/v1', apiKey: 'kw', models: [], enabled: true },
    { id: 'off', baseUrl: 'https://off.example.com/v1', apiKey: 'ko', models: ['flux-pro'], enabled: false },
  ];
  const list = resolveImageUpstreams({
    model: { id: 'flux-pro', channelId: 'bound' },
    channels,
    settings: {},
    rng: () => 0.5, // deterministic weighted pick: bound first, then listed, then wildcard
  });
  // Bound channel first, then the model-listed channel, then wildcard; disabled never appears.
  assert.deepEqual(
    list.map((u) => u.upstreamUrl),
    [
      'https://bound.example.com/v1',
      'https://listed.example.com/v1',
      'https://wild.example.com/v1',
    ],
  );
  assert.equal(list[0].dialect, 'venice');
  assert.deepEqual(list[0].extraParams, { seed: 7 });

  // A disabled bound channel is skipped entirely.
  const offList = resolveImageUpstreams({
    model: { id: 'flux-pro', channelId: 'off' },
    channels,
    settings: {},
  });
  assert.equal(offList.some((u) => u.upstreamUrl === 'https://off.example.com/v1'), false);
});

test('recoverStaleImageTasks only refunds tasks older than the threshold', async () => {
  const now = Date.now();
  const tasks = [
    { taskId: 'fresh', createdAt: new Date(now - 60 * 1000), status: 'processing' },
    { taskId: 'stale', createdAt: new Date(now - 20 * 60 * 1000), status: 'processing' },
  ];
  const refunded = [];
  // recoverStaleImageTasks refunds through ledger.refundHold, which calls
  // store.transitionHold / credit / appendLedger underneath.
  const recovered = await recoverStaleImageTasks(
    {
      listAllImageTasks: async () => tasks,
      updateImageTask: async (taskId, patch) => ({ taskId, ...patch }),
      transitionHold: async (taskId) => {
        refunded.push(taskId);
        return { taskId, userId: 'u1', amount: 10 };
      },
      credit: async () => 10,
      appendLedger: async () => ({}),
    },
    { maxAgeMs: 10 * 60 * 1000 },
  );
  assert.equal(recovered, 1);
  assert.deepEqual(refunded, ['stale']);
});

function premiumGateStore(group) {
  return {
    getSettings: async () => ({
      premiumModels: { 'luxify-v7': ['vip', 'svip'] },
    }),
    listImageModels: async () => [
      { id: 'luxify-v7', name: 'Lustify V7', baseCredits: 20, enabled: true },
      { id: 'flux-pro', name: 'Flux Pro', baseCredits: 20, enabled: true },
    ],
    listChannels: async () => [],
    getUserGroup: async () => ({
      id: group,
      name: group,
      discount: 1.0,
      maxConcurrency: 3,
      storageQuotaMb: 50,
    }),
    countActiveImageTasks: async () => 0,
    getUserStorageUsageBytes: async () => ({ usedBytes: 0 }),
    createImageTask: async (doc) => doc,
    updateImageTask: async (taskId, patch) => ({ taskId, ...patch }),
    findHold: async () => null,
    debitIfSufficient: async () => 500,
    createHold: async (hold) => hold,
    transitionHold: async (taskId) => ({ taskId, userId: 'u1', amount: 20 }),
    credit: async () => 20,
    appendLedger: async () => ({}),
  };
}

test('startImageGeneration rejects members-out users for premium image models', async () => {
  await assert.rejects(
    startImageGeneration(premiumGateStore('default'), {
      userId: 'u1',
      prompt: 'test',
      modelId: 'luxify-v7',
      size: '1024x1024',
      quality: 'standard',
      n: 1,
    }),
    (err) => err.code === 'PREMIUM_MODEL_LOCKED',
  );
});

test('startImageGeneration admits member groups for premium image models', async () => {
  const task = await startImageGeneration(premiumGateStore('vip'), {
    userId: 'u1',
    prompt: 'test',
    modelId: 'luxify-v7',
    size: '1024x1024',
    quality: 'standard',
    n: 1,
  });
  assert.equal(task.status, 'processing');
  assert.equal(task.modelId, 'luxify-v7');
});

test('assertPublicHttpUrl rejects non-http, loopback, and private targets', async () => {
  await assert.rejects(() => assertPublicHttpUrl('ftp://example.com/a.png'), /http\/https/);
  await assert.rejects(() => assertPublicHttpUrl('file:///etc/passwd'), /http\/https/);
  await assert.rejects(() => assertPublicHttpUrl('http://localhost/a.png'), /内网/);
  await assert.rejects(() => assertPublicHttpUrl('http://127.0.0.1:8080/a.png'), /内网/);
  await assert.rejects(() => assertPublicHttpUrl('http://[::1]/a.png'), /内网/);
  await assert.rejects(() => assertPublicHttpUrl('http://169.254.169.254/latest/meta-data'), /内网/);
  await assert.rejects(() => assertPublicHttpUrl('http://10.1.2.3/a.png'), /内网/);
  await assert.rejects(() => assertPublicHttpUrl('http://192.168.1.10/a.png'), /内网/);
  await assert.rejects(() => assertPublicHttpUrl('not-a-url'), /无效/);
});

test('assertPublicHttpUrl admits public http(s) targets', async () => {
  // IP literal in public space: deterministic without DNS.
  await assert.doesNotReject(() => assertPublicHttpUrl('https://93.184.216.34/a.png'));
  await assert.doesNotReject(() => assertPublicHttpUrl('https://8.8.8.8/a.png'));
});
