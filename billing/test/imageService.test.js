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
  callUpstreamImageApi,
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
