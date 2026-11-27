const test = require('node:test');
const assert = require('node:assert/strict');
const { BillingError } = require('../src/ledger');
const { validatePromptSafety, calculateImageCost, resolveImageUpstream } = require('../src/imageService');

test('validatePromptSafety accepts clean prompt and blocks restricted terms', () => {
  assert.equal(validatePromptSafety('  a cat in space  '), 'a cat in space');
  assert.throws(
    () => validatePromptSafety(''),
    (err) => err instanceof BillingError && err.code === 'INVALID_PROMPT',
  );
  assert.throws(
    () => validatePromptSafety('draw something nsfw'),
    (err) => err instanceof BillingError && err.code === 'CONTENT_BLOCKED',
  );
  assert.throws(
    () => validatePromptSafety('custom forbidden word', ['forbidden']),
    (err) => err instanceof BillingError && err.code === 'CONTENT_BLOCKED',
  );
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
