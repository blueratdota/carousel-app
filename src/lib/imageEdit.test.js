import assert from 'node:assert';
import { clampFrameBox, slotInnerRect, MIN_FRAME_VISIBLE as MIN } from './imageEdit.js';

// A frame may bleed off the slide, but a drag must never leave it fully
// outside — overflow-hidden would make it invisible and unrecoverable.
const box = { w: 0.5, h: 0.4 };

// Dragged far off each edge, a sliver always survives on-slide.
for (const [x, y] of [[-99, -99], [99, 99], [-99, 99], [99, -99]]) {
  const c = clampFrameBox({ x, y, ...box });
  assert.ok(c.x + c.w >= MIN - 1e-9, `left edge lost the box: ${c.x}`);
  assert.ok(c.x <= 1 - MIN + 1e-9, `right edge lost the box: ${c.x}`);
  assert.ok(c.y + c.h >= MIN - 1e-9, `top edge lost the box: ${c.y}`);
  assert.ok(c.y <= 1 - MIN + 1e-9, `bottom edge lost the box: ${c.y}`);
}

// A box already inside the slide is passed through untouched, and partial
// bleed off an edge stays allowed.
assert.deepStrictEqual(clampFrameBox({ x: 0.2, y: 0.3, ...box }), { x: 0.2, y: 0.3, ...box });
assert.deepStrictEqual(clampFrameBox({ x: -0.1, y: 0.3, ...box }), { x: -0.1, y: 0.3, ...box });

// Size is never altered by a move clamp.
const big = clampFrameBox({ x: 5, y: 5, w: 1.5, h: 1.2 });
assert.strictEqual(big.w, 1.5);
assert.strictEqual(big.h, 1.2);

console.log('imageEdit: ok');

// --- photo stacking ---------------------------------------------------------
import { stackedImageSlots } from './imageEdit.js';

const frame = { images: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
const ids = (slide) => stackedImageSlots(frame, slide).map((s) => s.id);

// Untouched slides keep frame-definition order (sort must be stable).
assert.deepStrictEqual(ids({ imageEdits: {} }), ['a', 'b', 'c']);
assert.deepStrictEqual(ids({}), ['a', 'b', 'c']);

// Back is drawn first, front last.
assert.deepStrictEqual(ids({ imageEdits: { a: { zIndex: 1 } } }), ['b', 'c', 'a']);
assert.deepStrictEqual(ids({ imageEdits: { c: { zIndex: -1 } } }), ['c', 'a', 'b']);

// The store's front = max+1 / back = min-1 rule reaches any order. Bring 'b'
// to front then 'a' to front and the result is c, b, a.
let edits = {};
const zs = () => frame.images.map((s) => edits[s.id]?.zIndex ?? 0);
const front = (id) => (edits = { ...edits, [id]: { zIndex: Math.max(...zs()) + 1 } });
front('b');
front('a');
assert.deepStrictEqual(ids({ imageEdits: edits }), ['c', 'b', 'a']);

console.log('stacking: ok');

// --- resize handles ---------------------------------------------------------
import { resizeFrameBox, MIN_FRAME_SIZE } from './imageEdit.js';

const start = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 };
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} vs ${b}`);

// Each handle pins the opposite edge.
let r = resizeFrameBox(start, 0.1, 0.1, 'nw');
near(r.x + r.w, start.x + start.w, 'nw must pin the east edge');
near(r.y + r.h, start.y + start.h, 'nw must pin the south edge');

r = resizeFrameBox(start, -0.1, -0.1, 'se');
near(r.x, start.x, 'se must pin the west edge');
near(r.y, start.y, 'se must pin the north edge');

r = resizeFrameBox(start, 0.1, 0.1, 'ne');
near(r.x, start.x, 'ne must pin the west edge');
near(r.y + r.h, start.y + start.h, 'ne must pin the south edge');

r = resizeFrameBox(start, 0.1, 0.1, 'sw');
near(r.x + r.w, start.x + start.w, 'sw must pin the east edge');
near(r.y, start.y, 'sw must pin the north edge');

// Edge handles move ONE axis only — this is the "adjust x/y axis" control.
r = resizeFrameBox(start, 0.1, 0.1, 'e');
near(r.h, start.h, 'east handle must not change height');
near(r.y, start.y, 'east handle must not change y');
near(r.w, 0.5, 'east handle must widen');

r = resizeFrameBox(start, 0.1, 0.1, 's');
near(r.w, start.w, 'south handle must not change width');
near(r.x, start.x, 'south handle must not change x');

r = resizeFrameBox(start, 0.1, 0.1, 'n');
near(r.w, start.w, 'north handle must not change width');
near(r.y + r.h, start.y + start.h, 'north handle must pin the south edge');

r = resizeFrameBox(start, 0.1, 0.1, 'w');
near(r.h, start.h, 'west handle must not change height');
near(r.x + r.w, start.x + start.w, 'west handle must pin the east edge');

// Dragging a west/north handle far past the minimum clamps the SIZE without
// letting the pinned edge slide — the bug that made resize feel slippery.
r = resizeFrameBox(start, 99, 99, 'nw');
near(r.w, MIN_FRAME_SIZE, 'nw over-drag clamps width');
near(r.h, MIN_FRAME_SIZE, 'nw over-drag clamps height');
near(r.x + r.w, start.x + start.w, 'nw over-drag must STILL pin the east edge');
near(r.y + r.h, start.y + start.h, 'nw over-drag must STILL pin the south edge');

// Every result stays grabbable (resize now runs through clampFrameBox too).
for (const h of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
  const big = resizeFrameBox(start, 5, 5, h);
  assert.deepStrictEqual(clampFrameBox(big), big, `${h} result must already be clamped`);
}

console.log('resizeFrameBox: ok');

// --- the Fit / Fill model ---------------------------------------------------
import { coverZoom, computeImageRect, DEFAULT_IMAGE_EDIT, clampZoom, MAX_ZOOM } from './imageEdit.js';

// Photos are stored as fitMode 'fit' with zoom carrying the meaning, so `zoom`
// is magnification relative to the whole photo: 1 = all of it, cover factor =
// fills the box. Both buttons are zoom presets on that one scale.
const ASPECTS = [0.4, 0.5625, 0.75, 0.8, 1, 1.25, 1.5, 2, 2.5];
for (const imgAspect of ASPECTS) {
  for (const boxAspect of ASPECTS) {
    const cover = coverZoom(boxAspect, imgAspect);
    const base = { ...DEFAULT_IMAGE_EDIT, fitMode: 'fit' };

    // FIT (zoom 1) shows the whole photo: never spills out of the box, and
    // touches exactly one edge, so it is genuinely scaled to fit.
    const fit = computeImageRect(boxAspect, imgAspect, { ...base, zoom: 1 });
    assert.ok(
      fit.w <= 1 + 1e-9 && fit.h <= 1 + 1e-9,
      `fit crops at img ${imgAspect} / box ${boxAspect}`,
    );
    assert.ok(
      Math.abs(fit.w - 1) < 1e-9 || Math.abs(fit.h - 1) < 1e-9,
      `fit should touch one edge at img ${imgAspect} / box ${boxAspect}`,
    );

    // FILL (zoom = cover) fills the box with nothing left over: covers it, and
    // still touches exactly one edge, i.e. crops as little as possible.
    const fill = computeImageRect(boxAspect, imgAspect, { ...base, zoom: cover });
    assert.ok(
      fill.w >= 1 - 1e-9 && fill.h >= 1 - 1e-9,
      `fill leaves whitespace at img ${imgAspect} / box ${boxAspect}: ${fill.w.toFixed(3)} x ${fill.h.toFixed(3)}`,
    );
    assert.ok(
      Math.abs(fill.w - 1) < 1e-9 || Math.abs(fill.h - 1) < 1e-9,
      `fill should over-crop as little as possible at img ${imgAspect} / box ${boxAspect}`,
    );

    // Fill is reachable: the cover factor must survive clampZoom, or the slider
    // could never express it and the photo would letterbox.
    assert.ok(cover <= MAX_ZOOM, `cover ${cover.toFixed(2)} exceeds MAX_ZOOM`);
    assert.ok(Math.abs(clampZoom(cover) - cover) < 1e-9, 'clampZoom must not clip the cover factor');

    // Expressing fill as fit+coverZoom must be pixel-identical to the old
    // fitMode 'fill' at zoom 1, so the change is invisible in the export.
    const legacy = computeImageRect(boxAspect, imgAspect, { ...DEFAULT_IMAGE_EDIT, fitMode: 'fill', zoom: 1 });
    assert.ok(
      Math.abs(legacy.w - fill.w) < 1e-9 && Math.abs(legacy.h - fill.h) < 1e-9,
      `fit+coverZoom must match fill@1 at img ${imgAspect} / box ${boxAspect}`,
    );

    // At or above cover, ANY pan keeps the box covered — this is what the DOM
    // renderer broke by panning an object-fit element instead of the rect.
    for (const panX of [-1, -0.37, 0, 0.5, 1]) {
      for (const panY of [-1, 0, 1]) {
        const r = computeImageRect(boxAspect, imgAspect, { ...base, zoom: cover, panX, panY });
        assert.ok(
          r.x <= 1e-9 && r.x + r.w >= 1 - 1e-9 && r.y <= 1e-9 && r.y + r.h >= 1 - 1e-9,
          `panning at fill exposed background: img ${imgAspect} box ${boxAspect} pan ${panX},${panY}`,
        );
      }
    }
  }
}

console.log('fit/fill model: ok');

// --- a freshly loaded photo must fill its box and be pannable ---------------
// Regression guard: uploads used to be seeded to 'fit', which letterboxes. That
// leaves whitespace AND zero overflow on both axes, so "drag to pan" in reframe
// mode had nothing to move.
for (const imgAspect of ASPECTS) {
  for (const boxAspect of ASPECTS) {
    const fresh = computeImageRect(boxAspect, imgAspect, DEFAULT_IMAGE_EDIT);
    assert.ok(
      fresh.w >= 1 - 1e-9 && fresh.h >= 1 - 1e-9,
      `a new photo must cover its box (no whitespace) at img ${imgAspect} / box ${boxAspect}: ${fresh.w.toFixed(3)} x ${fresh.h.toFixed(3)}`,
    );
    // Square-in-square is the one case with nothing to pan, and that is correct.
    if (Math.abs(imgAspect - boxAspect) > 1e-9) {
      assert.ok(
        fresh.overflowX > 0 || fresh.overflowY > 0,
        `a new photo must have somewhere to pan at img ${imgAspect} / box ${boxAspect}`,
      );
    }
  }
}
assert.strictEqual(DEFAULT_IMAGE_EDIT.fitMode, 'fill', 'the default must be cover, not letterbox');
assert.strictEqual(DEFAULT_IMAGE_EDIT.zoom, 1);

console.log('fresh upload fills: ok');

// --- resizeFrameBox with lockAspect --------------------------------------
{
  const start = { x: 0.2, y: 0.2, w: 0.4, h: 0.2 }; // 2:1
  const ratio = (b) => b.w / b.h;
  const close = (a, b) => Math.abs(a - b) < 1e-9;

  // Corner: the axis dragged further drives, the other follows the ratio.
  let b = resizeFrameBox(start, 0.2, 0, 'se', true);
  assert.ok(close(ratio(b), 2), 'se keeps 2:1');
  assert.ok(close(b.w, 0.6) && close(b.h, 0.3), 'se grew from the dragged axis');

  // A north/west handle still pins the opposite edge after the ratio applies.
  b = resizeFrameBox(start, -0.2, 0, 'nw', true);
  assert.ok(close(ratio(b), 2), 'nw keeps 2:1');
  assert.ok(close(b.x + b.w, start.x + start.w), 'nw pins the right edge');
  assert.ok(close(b.y + b.h, start.y + start.h), 'nw pins the bottom edge');

  // An edge handle now scales both axes instead of only its own.
  b = resizeFrameBox(start, 0.2, 0, 'e', true);
  assert.ok(close(ratio(b), 2) && b.h > start.h, 'e scales height too');
  b = resizeFrameBox(start, 0, 0.1, 's', true);
  assert.ok(close(ratio(b), 2) && b.w > start.w, 's scales width too');

  // Squashed past the minimum, both axes stay legal AND the ratio survives.
  b = resizeFrameBox(start, -99, -99, 'se', true);
  assert.ok(close(ratio(b), 2), 'ratio survives the minimum-size floor');
  assert.ok(b.w >= MIN_FRAME_SIZE - 1e-9 && b.h >= MIN_FRAME_SIZE - 1e-9, 'both axes clear the floor');

  // Unlocked is untouched: the un-dragged axis does not move.
  b = resizeFrameBox(start, 0.2, 0, 'e');
  assert.ok(close(b.h, start.h), 'unlocked e leaves height alone');
}

// --- slotInnerRect: the mat ---------------------------------------------------
// The photo's rect inside a matted card, as a fraction of the OUTER box. Both
// renderers multiply this by their own pixels, so it is the single place the
// mat's width->height conversion may happen.
{
  const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-9, `${why}: ${a} vs ${b}`);

  // No mat must be the exact identity, or all 31 mat-less presets would shift.
  for (const A of [1, 0.8, 2.5]) {
    assert.deepStrictEqual(
      slotInnerRect(A, undefined),
      { x: 0, y: 0, w: 1, h: 1, aspect: A },
      'a mat-less slot must render exactly as before',
    );
    assert.deepStrictEqual(slotInnerRect(A, null), { x: 0, y: 0, w: 1, h: 1, aspect: A });
  }

  // An even mat is even in PIXELS, not in fractions — the whole reason the
  // helper takes boxAspect. On a box twice as wide as it is tall, a pad of 0.1
  // box-widths is 0.2 box-heights.
  const even = slotInnerRect(2, { pad: 0.1 });
  near(even.x, 0.1, 'side pad is a box-width fraction');
  near(even.y, 0.2, 'top pad is the same distance, as a box-height fraction');
  near(even.w, 0.8, 'two side pads come off the width');
  near(even.h, 0.6, 'two top/bottom pads come off the height');
  // A square opening in a 2:1 box: 0.8 wide vs 0.6 tall is 2 * 0.8/0.6.
  near(even.aspect, 2 * (0.8 / 0.6), 'aspect is the opening, not the card');

  // The chin is asymmetric: it comes off the bottom only, so the opening's top
  // inset stays `pad` while its height loses pad + chin.
  const chin = slotInnerRect(1, { pad: 0.05, chin: 0.2 });
  near(chin.x, 0.05, 'chin does not change the sides');
  near(chin.y, 0.05, 'chin does not change the top');
  near(chin.w, 0.9, 'chin does not change the width');
  near(chin.h, 1 - 0.25, 'chin comes off the height on top of the pad');
  // The opening sits above centre by half the chin's excess over the pad.
  near(chin.y + chin.h / 2, 0.5 - ((0.2 - 0.05) * 1) / 2, 'the opening rides high');

  // chin defaults to pad, i.e. an even mat.
  assert.deepStrictEqual(slotInnerRect(1.3, { pad: 0.07 }), slotInnerRect(1.3, { pad: 0.07, chin: 0.07 }));

  // An absurd mat must shrink, never invert. A negative or zero rect would make
  // computeImageRect produce Infinity and the canvas throw.
  for (const mat of [{ pad: 5 }, { pad: 0.9 }, { pad: 0.1, chin: 40 }, { pad: 0.49, chin: 0.49 }]) {
    for (const A of [0.5625, 1, 3]) {
      const r = slotInnerRect(A, mat);
      assert.ok(r.w > 0 && r.h > 0, `absurd mat ${JSON.stringify(mat)} at A=${A} must stay positive`);
      assert.ok(Number.isFinite(r.aspect) && r.aspect > 0, 'and must yield a usable aspect');
    }
  }
}

console.log('imageEdit slotInnerRect: ok');
