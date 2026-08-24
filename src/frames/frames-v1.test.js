import assert from 'node:assert';
import { FRAMES } from './frames-v1.js';

assert.strictEqual(FRAMES.length, 14, 'expected exactly 14 frames');

for (const frame of FRAMES) {
  for (const box of [...frame.images, ...frame.text]) {
    assert.ok(box.x >= 0 && box.x + box.w <= 1 + 1e-9, `${frame.id}/${box.id} overflows x`);
    assert.ok(box.y >= 0 && box.y + box.h <= 1 + 1e-9, `${frame.id}/${box.id} overflows y`);
  }
}

console.log('frames-v1: ok');
