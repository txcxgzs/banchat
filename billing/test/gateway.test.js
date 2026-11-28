const test = require('node:test');
const assert = require('node:assert/strict');
const {
  pickChatChannels,
  sortChannelsByPriorityAndWeight,
  proxyWithFailover,
  resolveUpstreamModel,
  getExposedModels,
  maskModelInText,
  createSseMaskTransform,
} = require('../src/gatewayRoutes');

test('pickChatChannels prioritizes exact model match or alias over wildcard and skips disabled/image channels', () => {
  const channels = [
    { id: 'img', type: 'image', enabled: true, models: ['gpt-4o'] },
    { id: 'off', type: 'openai', enabled: false, models: ['gpt-4o'] },
    { id: 'wild', type: 'openai', enabled: true, models: [] },
    { id: 'mapped', type: 'openai', enabled: true, models: [], modelMapping: { 'banchat-pro': 'claude-3-7-sonnet' } },
  ];
  const picked = pickChatChannels(channels, 'banchat-pro');
  assert.deepEqual(picked.map((c) => c.id), ['mapped', 'wild']);
  assert.equal(resolveUpstreamModel(channels[3], 'banchat-pro'), 'claude-3-7-sonnet');
  assert.deepEqual(getExposedModels(channels[3]), ['banchat-pro']);
});

test('proxyWithFailover rewrites model to upstream target and maskModelInText hides upstream name', async () => {
  const channels = [
    { id: 'c1', baseUrl: 'https://bad.example.com/v1', apiKey: 'k1', modelMapping: { 'banchat-pro': 'secret-upstream-1' } },
    { id: 'c2', baseUrl: 'https://good.example.com/v1', apiKey: 'k2', modelMapping: { 'banchat-pro': 'secret-upstream-2' } },
  ];
  const sentBodies = [];
  const fakeFetch = async (url, opts) => {
    sentBodies.push(JSON.parse(opts.body));
    if (url.includes('bad.example.com')) {
      return new Response('rate limit', { status: 429 });
    }
    return new Response(JSON.stringify({ model: 'secret-upstream-2', choices: [] }), { status: 200 });
  };

  const out = await proxyWithFailover({
    channels,
    pathSuffix: '/chat/completions',
    body: { model: 'banchat-pro' },
    fetchImpl: fakeFetch,
  });
  assert.equal(sentBodies[0].model, 'secret-upstream-1');
  assert.equal(sentBodies[1].model, 'secret-upstream-2');
  assert.equal(out.channel.id, 'c2');

  const raw = await out.res.text();
  const masked = maskModelInText(raw, out.upstreamModel, out.publicModel);
  assert.equal(masked.includes('secret-upstream-2'), false);
  assert.equal(masked.includes('banchat-pro'), true);
});

test('sortChannelsByPriorityAndWeight respects priority tiers and weighted selection', () => {
  const channels = [
    { id: 'low', priority: 5, weight: 999 },
    { id: 'high-light', priority: 10, weight: 10 },
    { id: 'high-heavy', priority: 10, weight: 90 },
  ];
  // With rng returning 0.5, roll on priority=10 pool is 0.5 * 100 = 50 -> picks high-heavy (weight 90) after high-light (10)
  const sorted = sortChannelsByPriorityAndWeight(channels, () => 0.5);
  assert.deepEqual(sorted.map((c) => c.id), ['high-heavy', 'high-light', 'low']);

  // With rng returning 0.05, roll is 5 -> picks high-light first
  const sortedLightFirst = sortChannelsByPriorityAndWeight(channels, () => 0.05);
  assert.deepEqual(sortedLightFirst.map((c) => c.id), ['high-light', 'high-heavy', 'low']);
});

async function pushAll(masker, chunks) {
  const out = [];
  return new Promise((resolve, reject) => {
    masker.on('data', (d) => out.push(d));
    masker.on('end', () => resolve(Buffer.concat(out).toString('utf8')));
    masker.on('error', reject);
    for (const chunk of chunks) {
      masker.write(Buffer.from(chunk));
    }
    masker.end();
  });
}

test('createSseMaskTransform masks model names split across SSE chunk boundaries', async () => {
  const event = 'data: {"model":"secret-upstream-1","choices":[{"delta":{"content":"hi"}}]}\n\n';
  // Cut the event in the middle of the model name string
  const cutAt = event.indexOf('secret-upstream-1') + 6;
  const out = await pushAll(createSseMaskTransform('secret-upstream-1', 'banchat-pro'), [
    event.slice(0, cutAt),
    event.slice(cutAt),
    'data: [DONE]\n\n',
  ]);
  assert.equal(out.includes('secret-upstream-1'), false);
  assert.equal(out.includes('"model":"banchat-pro"'), true);
  assert.equal(out.includes('data: [DONE]'), true);
});

test('createSseMaskTransform keeps multi-byte UTF-8 intact across chunk boundaries', async () => {
  const payload = 'data: {"choices":[{"delta":{"content":"生成成功🎉"}}]}\n\n';
  const buf = Buffer.from(payload, 'utf8');
  // Split inside the emoji's 4-byte UTF-8 sequence
  const emojiStart = buf.indexOf(Buffer.from('🎉', 'utf8'));
  const chunks = [buf.subarray(0, emojiStart + 2), buf.subarray(emojiStart + 2)];
  const out = await pushAll(createSseMaskTransform('', 'banchat-pro'), chunks);
  assert.equal(out, payload);
});

test('createSseMaskTransform flushes trailing incomplete event', async () => {
  const out = await pushAll(createSseMaskTransform('secret-1', 'public-1'), [
    'data: {"model":"secret-1"}\n\n',
    'data: {"model":"secret-1"}', // no trailing \n\n
  ]);
  assert.equal(out.includes('secret-1'), false);
  assert.equal(out.includes('public-1'), true);
});
