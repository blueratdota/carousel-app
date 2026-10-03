import assert from 'node:assert';

// renderCarousel talks to the DOM (a canvas and an Image). Stubbing both is
// what lets the ONE thing worth testing here run under plain node: that text
// reaches the exported pixels at all, at the right coordinates, and in the
// right order relative to the photos it stacks against. Getting that wrong is
// invisible in the editor and only shows up in a downloaded file.

const calls = [];
const ctx = {
  set font(v) { calls.push(['font', v]); this._font = v; },
  get font() { return this._font; },
  set fillStyle(v) { calls.push(['fillStyle', v]); },
  set textAlign(v) { calls.push(['textAlign', v]); },
  set textBaseline(v) { calls.push(['textBaseline', v]); },
  set imageSmoothingQuality(v) {},
  save: () => calls.push(['save']),
  restore: () => calls.push(['restore']),
  beginPath: () => calls.push(['beginPath']),
  rect: (...a) => calls.push(['rect', ...a]),
  clip: () => calls.push(['clip']),
  fillRect: (...a) => calls.push(['fillRect', ...a]),
  fillText: (...a) => calls.push(['fillText', ...a]),
  drawImage: (img, ...a) => calls.push(['drawImage', img.tag, ...a]),
  translate: () => {},
  rotate: () => {},
  moveTo: () => {},
  arcTo: () => {},
  closePath: () => {},
  // A fake proportional font: 10px per character, so wrap points are arithmetic.
  measureText: (t) => ({ width: t.length * 10 }),
};

globalThis.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctx }),
};
class FakeImage {
  set src(v) { this.tag = v; this.width = 100; this.height = 100; queueMicrotask(() => this.onload()); }
}
globalThis.Image = FakeImage;

const { renderCarousel } = await import('./renderCarousel.js');
const { DEFAULT_TEXT_STYLE } = await import('./textBox.js');

const SLIDE_W = 1000; // 1:1, so slideH is 1000 too and the numbers stay readable
const PAD = 0.012 * SLIDE_W; // TEXT_PAD
const only = (name) => calls.filter((c) => c[0] === name);
const run = (slide, frame) => {
  calls.length = 0;
  return renderCarousel({
    slides: [slide],
    bridges: [],
    aspectRatio: { w: 1, h: 1 },
    frameById: () => frame,
    slideWidth: SLIDE_W,
  });
};

// --- a text box reaches the export ------------------------------------------
const frame = { images: [{ id: 'image', x: 0, y: 0, w: 1, h: 1, fit: 'cover' }], text: [] };
const textBox = { id: 'extra-1', x: 0.1, y: 0.4, w: 0.8, h: 0.2, extra: true, kind: 'text', ...DEFAULT_TEXT_STYLE };

await run({ id: 's1', frameId: 'f', images: {}, texts: { 'extra-1': 'hello' }, imageEdits: {}, extraSlots: [textBox] }, frame);

const drawn = only('fillText');
assert.strictEqual(drawn.length, 1, 'one line of text was drawn');
assert.strictEqual(drawn[0][1], 'hello');
// left-aligned: box left edge + padding. Top: box top + padding + half-leading,
// the offset that lines canvas `top` baseline up with the DOM's line box.
assert.strictEqual(drawn[0][2], 0.1 * SLIDE_W + PAD, 'x is the padded left edge');
const fontPx = DEFAULT_TEXT_STYLE.fontSize * SLIDE_W;
const halfLeading = ((DEFAULT_TEXT_STYLE.lineHeight - 1) * fontPx) / 2;
assert.strictEqual(drawn[0][3], 0.4 * SLIDE_W + PAD + halfLeading, 'y is padded top plus half-leading');
// The box is clipped, matching the DOM element's overflow-hidden.
assert.ok(calls.some((c) => c[0] === 'clip'), 'the text box clips to its own box');

// --- empty text draws nothing, but a background still paints ----------------
await run({ id: 's1', frameId: 'f', images: {}, texts: {}, imageEdits: {}, extraSlots: [textBox] }, frame);
assert.strictEqual(only('fillText').length, 0, 'an empty text box draws no glyphs');
assert.strictEqual(only('fillRect').length, 1, 'and no background (only the slide-wide white fill)');

const withBg = { ...textBox, background: '#ff0000' };
await run({ id: 's1', frameId: 'f', images: {}, texts: {}, imageEdits: {}, extraSlots: [withBg] }, frame);
assert.strictEqual(only('fillRect').length, 2, 'a coloured box paints its background even with no words');

// --- wrapping uses the padded box width -------------------------------------
// 10px per char, box is 800px wide, so 776px of usable width = 77 chars.
const long = { ...textBox, id: 'extra-1' };
await run(
  { id: 's1', frameId: 'f', images: {}, texts: { 'extra-1': 'a'.repeat(40) + ' ' + 'b'.repeat(40) }, imageEdits: {}, extraSlots: [long] },
  frame,
);
const lines = only('fillText');
assert.strictEqual(lines.length, 2, 'text too wide for the box wraps onto a second line');
assert.strictEqual(lines[1][3] - lines[0][3], DEFAULT_TEXT_STYLE.lineHeight * fontPx, 'lines advance by one line-height');

// --- stacking: the whole reason text had to reach the exporter --------------
const photo = 'data:image/png;base64,PHOTO';
const behind = {
  id: 's1', frameId: 'f', images: { image: photo },
  texts: { 'extra-1': 'hi' }, imageEdits: { 'extra-1': { zIndex: -1 } }, extraSlots: [textBox],
};
await run(behind, frame);
const orderBehind = calls.filter((c) => c[0] === 'fillText' || c[0] === 'drawImage').map((c) => c[0]);
assert.deepStrictEqual(orderBehind, ['fillText', 'drawImage'], 'sent to back, text is painted before the photo');

const infront = { ...behind, imageEdits: { 'extra-1': { zIndex: 1 } } };
await run(infront, frame);
const orderFront = calls.filter((c) => c[0] === 'fillText' || c[0] === 'drawImage').map((c) => c[0]);
assert.deepStrictEqual(orderFront, ['drawImage', 'fillText'], 'brought to front, text is painted after the photo');

// --- a moved text box draws where it was dragged to -------------------------
const moved = {
  id: 's1', frameId: 'f', images: {}, texts: { 'extra-1': 'x' },
  imageEdits: { 'extra-1': { frameOverride: { x: 0.5, y: 0.5, w: 0.4, h: 0.1 } } },
  extraSlots: [textBox],
};
await run(moved, frame);
assert.strictEqual(only('fillText')[0][2], 0.5 * SLIDE_W + PAD, 'the export honours a frameOverride');

// --- the layout's own caption slots export too -------------------------------
// They used to render in the editor and vanish from every downloaded file.
const captionFrame = {
  images: [],
  text: [{ id: 'text', x: 0.1, y: 0.8, w: 0.8, h: 0.1, align: 'center', size: 'large' }],
};
await run({ id: 's1', frameId: 'f', images: {}, texts: { text: 'Caption' }, imageEdits: {}, extraSlots: [] }, captionFrame);
const caption = only('fillText');
assert.strictEqual(caption.length, 1, 'a preset caption is rasterized');
assert.strictEqual(caption[0][1], 'Caption');
assert.strictEqual(caption[0][2], 0.5 * SLIDE_W, 'centre alignment anchors at the box centre');
assert.ok(calls.some((c) => c[0] === 'textAlign' && c[1] === 'center'), 'and sets the canvas textAlign to match');

console.log('renderCarousel text: ok');
