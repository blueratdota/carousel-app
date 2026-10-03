import assert from 'node:assert';
import { FRAMES } from './frames-v1.js';
import { captureLayout, decodeLayout, encodeLayout } from './customLayouts.js';

const frame = FRAMES.find((f) => f.id === 'vertical-split');
const slide = {
  id: 'slide-1',
  frameId: frame.id,
  images: {},
  texts: {},
  // A move/resize override on one slot, and a pasted tile: both must end up in
  // the saved layout at the box they are actually drawn at.
  imageEdits: { left: { frameOverride: { x: 0.2, y: 0.1 }, zIndex: 0 } },
  extraSlots: [{ id: 'extra-1', x: 0.3, y: 0.3, w: 0.2, h: 0.2, fit: 'cover', extra: true }],
};

const layout = captureLayout(frame, slide, '  My layout  ');
assert.strictEqual(layout.name, 'My layout', 'the name is trimmed');
assert.strictEqual(layout.category, 'custom');
assert.strictEqual(layout.images.length, 3, 'pasted tiles are part of the saved layout');
assert.deepStrictEqual(
  layout.images.map((s) => s.id),
  ['image-1', 'image-2', 'image-3'],
  'slot ids are renumbered, so the layout does not carry where it came from',
);
const moved = layout.images[0];
assert.ok(moved.x === 0.2 && moved.y === 0.1, 'a move/resize override is baked into the saved box');
assert.ok(!('lockedFrame' in layout), 'a saved layout is never locked');

// --- round trip --------------------------------------------------------------
const code = encodeLayout(layout);
assert.ok(code.startsWith('CL1-'), 'codes are recognisable and versioned');
assert.ok(!/[^A-Za-z0-9_-]/.test(code), 'codes survive being pasted into a URL or chat message');

const back = decodeLayout(code);
assert.strictEqual(back.name, layout.name);
assert.deepStrictEqual(back.images, layout.images, 'boxes survive the round trip exactly');
assert.deepStrictEqual(back.text, layout.text);
assert.notStrictEqual(back.id, layout.id, 'an imported layout gets its own id, never the sender’s');

// Non-ASCII names must survive: btoa alone would throw on these.
assert.strictEqual(decodeLayout(encodeLayout({ ...layout, name: 'Café 📸' })).name, 'Café 📸');

// --- a code is hostile input -------------------------------------------------
const rejects = (code, why) =>
  assert.throws(() => decodeLayout(code), Error, `should reject ${why}`);

rejects('', 'an empty code');
rejects('   ', 'blank space');
rejects('hello world', 'something that is not a code at all');
rejects('CL2-abc', 'a version this build does not understand');
rejects('CL1-not-valid-base64!!', 'damaged base64');
rejects(`CL1-${Buffer.from('{"n":"x","i":[]}').toString('base64url')}`, 'a layout with no layers');
rejects(
  `CL1-${Buffer.from('{"n":"x","i":[{"x":0,"y":0,"w":0,"h":1}]}').toString('base64url')}`,
  'a zero-width box',
);
rejects(
  `CL1-${Buffer.from('{"n":"x","i":[{"x":0,"y":0,"w":"1","h":1}]}').toString('base64url')}`,
  'a box whose size is a string',
);
rejects(
  `CL1-${Buffer.from('{"n":"x","i":[{"x":0,"y":0,"w":1e9,"h":1}]}').toString('base64url')}`,
  'a box big enough to hang the renderer',
);
rejects(
  `CL1-${Buffer.from(JSON.stringify({ n: 'x', i: Array(41).fill({ x: 0, y: 0, w: 1, h: 1 }) })).toString('base64url')}`,
  'more layers than any slide could use',
);
rejects(`CL1-${'A'.repeat(20001)}`, 'a code too long to be a layout');

// A long name is cut, not rejected — the layout itself is still fine.
const long = decodeLayout(encodeLayout({ ...layout, name: 'z'.repeat(500) }));
assert.strictEqual(long.name.length, 60, 'a silly name is truncated');

// A bad caption box is dropped, but the photo layers still import.
const oneBadText = `CL1-${Buffer.from(
  JSON.stringify({ n: 'x', i: [{ x: 0, y: 0, w: 1, h: 1 }], t: [{ x: 'no' }] }),
).toString('base64url')}`;
assert.strictEqual(decodeLayout(oneBadText).text.length, 0, 'a bad caption box is dropped');
assert.strictEqual(decodeLayout(oneBadText).images.length, 1, 'but the layout still imports');

console.log('customLayouts: ok');

// --- a mat is layout, so it travels ------------------------------------------
// Without this a photo-over-photo slide saved as a custom layout comes back as
// a card with no border — a hard cut over the backdrop.
{
  const overlay = FRAMES.find((f) => f.id === 'overlay-polaroid');
  const matSlide = { id: 'slide-9', frameId: overlay.id, images: {}, texts: {}, imageEdits: {}, extraSlots: [] };
  const saved = captureLayout(overlay, matSlide, 'Matted');
  const card = saved.images.find((sl) => sl.mat);
  assert.ok(card, 'the mat survives captureLayout');
  assert.ok(card.mat.pad > 0 && card.mat.chin > card.mat.pad, 'pad and chin both come across');

  const round = decodeLayout(encodeLayout(saved));
  assert.deepStrictEqual(
    round.images.map((sl) => sl.mat ?? null),
    saved.images.map((sl) => sl.mat ?? null),
    'and survives the share code intact',
  );

  // A hostile mat drops the mat, not the layout — the boxes are still good.
  const withMat = (mat) =>
    `CL1-${Buffer.from(JSON.stringify({ n: 'x', i: [{ x: 0, y: 0, w: 1, h: 1, mat }] })).toString('base64url')}`;
  for (const bad of [{ pad: 'big' }, { pad: 9 }, { pad: -1 }, { pad: 0.1, chin: 1e9 }, 'nope', 7]) {
    const out = decodeLayout(withMat(bad));
    assert.strictEqual(out.images.length, 1, `layout still imports with mat ${JSON.stringify(bad)}`);
    assert.strictEqual(out.images[0].mat, undefined, `bad mat ${JSON.stringify(bad)} is dropped`);
  }
  assert.ok(decodeLayout(withMat({ pad: 0.05, chin: 0.2 })).images[0].mat, 'a good mat is kept');
}

console.log('customLayouts mat: ok');
