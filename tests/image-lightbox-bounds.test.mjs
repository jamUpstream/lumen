import assert from 'node:assert/strict';
import test from 'node:test';
import { clampLightboxOffset, lightboxZoomLimit, validPinch } from '../src/image-lightbox-bounds.ts';

test('maximum Android zoom respects both pixel limits on high-density screens', () => {
  for (const [width, height, density] of [[360, 720, 3], [840, 600, 2.5], [420, 800, 4]]) {
    const zoom = lightboxZoomLimit(width, height, density, true);
    assert.ok(zoom > 1 && zoom < 5);
    assert.ok(Math.max(width, height) * density * zoom <= 4096.001);
    assert.ok(width * height * (density * zoom) ** 2 <= 12 * 1024 * 1024 + 1);
  }
  assert.equal(lightboxZoomLimit(200, 200, 1, true), 5);
  assert.equal(lightboxZoomLimit(0, 0, 3, true), 1);
  assert.equal(lightboxZoomLimit(420, 800, 4, false), 5);
});

test('invalid pinch samples and extreme offsets cannot propagate unsafe transforms', () => {
  assert.equal(validPinch(1, 160, 300), true);
  assert.equal(validPinch(Infinity, 160, 300), false);
  assert.equal(validPinch(0, 160, 300), false);
  assert.equal(validPinch(1, NaN, 300), false);
  assert.equal(clampLightboxOffset(NaN, 400, 400, 3), 0);
  assert.equal(clampLightboxOffset(Number.MAX_VALUE, 400, 400, 3, 0.22), 424);
  assert.equal(clampLightboxOffset(-999, 400, 400, 3), -400);
  assert.equal(clampLightboxOffset(800, 200, 400, 1), 0);
});
