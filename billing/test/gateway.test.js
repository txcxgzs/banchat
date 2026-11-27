const test = require('node:test');
const assert = require('node:assert/strict');
const {
  pickChatChannels,
  proxyWithFailover,
  resolveUpstreamModel,
  getExposedModels,
  maskModelInText,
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
