import assert from 'node:assert';
import { FRAMES, bridgeBoxFromFrame } from './frames-v1.js';
import { slotInnerRect } from '../lib/imageEdit.js';

assert.ok(FRAMES.length >= 14, `expected at least 14 frames, got ${FRAMES.length}`);

// Frame ids are used as React keys and persisted in saved projects/templates.
const frameIds = FRAMES.map((f) => f.id);
assert.strictEqual(new Set(frameIds).size, frameIds.length, 'frame ids must be unique');

for (const frame of FRAMES) {
  const boxes = [...frame.images, ...frame.text];

  // Every box is a fraction of the slide, so it must fit inside it — this is
  // what lets one definition work at any aspect ratio with no per-ratio code.
  for (const box of boxes) {
    assert.ok(box.x >= -1e-9 && box.x + box.w <= 1 + 1e-9, `${frame.id}/${box.id} overflows x`);
    assert.ok(box.y >= -1e-9 && box.y + box.h <= 1 + 1e-9, `${frame.id}/${box.id} overflows y`);
    assert.ok(box.w > 0 && box.h > 0, `${frame.id}/${box.id} must have a positive size`);
  }

  // Slot ids key slide.images / slide.imageEdits, so a duplicate would make two
  // boxes share one photo and one crop.
  const slotIds = boxes.map((b) => b.id);
  assert.strictEqual(
    new Set(slotIds).size,
    slotIds.length,
    `${frame.id} has duplicate slot ids: ${slotIds}`,
  );

  // Photo slots must not overlap by default. Overlap is legal once the user
  // drags a layer (that is what the stacking order is for), but a preset that
  // ships overlapping is a layout mistake, and the gap/margin arithmetic in
  // these definitions is easy to get subtly wrong.
  //
  // `allowOverlap` is the opt-out, for the photo-over-photo presets where the
  // overlap IS the layout. It is checked both ways: a frame without it may not
  // overlap, and a frame WITH it must — so the flag can never be copied onto a
  // preset that does not need it, and a typo that pulls the boxes back apart
  // is still caught rather than silently shipping a tiling layout.
  let overlapped = false;
  for (let i = 0; i < frame.images.length; i++) {
    for (let j = i + 1; j < frame.images.length; j++) {
      const a = frame.images[i];
      const b = frame.images[j];
      const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (overlapX > 1e-9 && overlapY > 1e-9) overlapped = true;
      else continue;
      assert.ok(
        frame.allowOverlap,
        `${frame.id}: ${a.id} and ${b.id} overlap by ${overlapX.toFixed(4)} x ${overlapY.toFixed(4)}`,
      );
    }
  }
  assert.ok(
    !frame.allowOverlap || overlapped,
    `${frame.id} declares allowOverlap but nothing in it overlaps`,
  );

  // A mat must leave a usable opening at every project ratio. The widest slide
  // (square, slideAspect 1) is the worst case: the taller the slide, the more
  // box-height a width-derived mat eats.
  for (const slot of frame.images) {
    if (!slot.mat) continue;
    const r = slotInnerRect((slot.w / slot.h) * 1, slot.mat);
    assert.ok(r.w > 0 && r.h > 0, `${frame.id}/${slot.id}: mat leaves no opening`);
    assert.ok(Number.isFinite(r.aspect) && r.aspect > 0, `${frame.id}/${slot.id}: bad opening aspect`);
  }

  assert.ok(frame.category, `${frame.id} needs a category`);
  assert.ok(frame.name, `${frame.id} needs a name`);
}

console.log(`frames-v1: ok (${FRAMES.length} frames)`);

// bridgeBoxFromFrame: a layout preset applied to a bridge.
for (const frame of FRAMES) {
  const box = bridgeBoxFromFrame(frame);
  if (!frame.images.length) {
    assert.strictEqual(box, undefined, `${frame.id} has no photo slot, so it has no bridge box`);
    continue;
  }
  // Spread coords: x spans 0..2, y still 0..1. A box outside that would put the
  // bridge off the pair of slides it is attached to.
  assert.ok(box.x >= -1e-9 && box.x + box.w <= 2 + 1e-9, `${frame.id} bridge box overflows x`);
  assert.ok(box.y >= -1e-9 && box.y + box.h <= 1 + 1e-9, `${frame.id} bridge box overflows y`);
  assert.ok(box.w > 0 && box.h > 0, `${frame.id} bridge box must have a positive size`);
}

// The biggest slot wins, not the first one.
const hero = FRAMES.find((f) => f.id === 'one-big-three-strip');
assert.strictEqual(bridgeBoxFromFrame(hero).w, 2, 'hero should win over the strip of three');

console.log('bridgeBoxFromFrame: ok');
