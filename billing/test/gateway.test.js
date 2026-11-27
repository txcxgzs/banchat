const test = require('node:test');
const assert = require('node:assert/strict');
const { pickChatChannels, proxyWithFailover } = require('../src/gatewayRoutes');

test('pickChatChannels prioritizes exact model match over wildcard and skips disabled/image channels', () => {
  const channels = [
    { id: 'img', type: 'image', enabled: true, models: ['gpt-4o'] },
    { id: 'off', type: 'openai', enabled: false, models: ['gpt-4o'] },
    { id: 'wild', type: 'openai', enabled: true, models: [] },
    { id: 'exact', type: 'openai', enabled: true, models: ['gpt-4o'] },
  ];
  const picked = pickChatChannels(channels, 'gpt-4o');
  assert.deepEqual(picked.map((c) => c.id), ['exact', 'wild']);
});

test('proxyWithFailover fails over on 502/429 and returns first healthy response', async () => {
  const channels = [
    { id: 'c1', baseUrl: 'https://bad.example.com/v1', apiKey: 'k1' },
    { id: 'c2', baseUrl: 'https://good.example.com/v1', apiKey: 'k2' },
  ];
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    if (url.includes('bad.example.com')) {
      return new Response('rate limit', { status: 429 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const out = await proxyWithFailover({
    channels,
    pathSuffix: '/chat/completions',
    body: { model: 'gpt-4o' },
    fetchImpl: fakeFetch,
  });
  assert.equal(calls.length, 2);
  assert.equal(out.channel.id, 'c2');
  assert.equal(out.res.status, 200);
});
