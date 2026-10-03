import assert from 'node:assert';
import { getSlotGuides, snapMove, snapResizeHandle } from './snapping.js';

// Two side-by-side layers, the right one nudged slightly out of alignment.
const frame = {
  images: [
    { id: 'left', x: 0, y: 0.2, w: 0.45, h: 0.6 },
    { id: 'right', x: 0.55, y: 0.2, w: 0.45, h: 0.6 },
  ],
};
const slide = { imageEdits: {} };
const T = { x: 0.02, y: 0.02 };

// The dragged layer must not appear in its own guide set, or it would snap to
// itself and refuse to move.
const guides = getSlotGuides(frame, slide, 'right');
assert.ok(
  !guides.xs.some((g) => Math.abs(g.v - 0.55) < 1e-9 && g.type === 'frame'),
  "the dragged layer's own edges must be excluded",
);
assert.ok(guides.xs.some((g) => Math.abs(g.v - 0.45) < 1e-9), "the other layer's right edge is a guide");

// Dragged to just past its neighbour's right edge, it sticks to it.
let r = snapMove({ x: 0.456, y: 0.2, w: 0.45, h: 0.6 }, guides, T);
assert.ok(Math.abs(r.x - 0.45) < 1e-9, `should stick to the neighbour's edge, got ${r.x}`);
assert.ok(r.guides.some((g) => g.axis === 'x'), 'a guide line should be reported for rendering');

// Tops align to the neighbour's top edge.
r = snapMove({ x: 0.7, y: 0.207, w: 0.2, h: 0.2 }, guides, T);
assert.ok(Math.abs(r.y - 0.2) < 1e-9, `should align tops, got ${r.y}`);

// Slide edges and centre still snap.
r = snapMove({ x: 0.006, y: 0.5, w: 0.2, h: 0.2 }, guides, T);
assert.ok(Math.abs(r.x - 0) < 1e-9, 'should stick to the slide edge');
r = snapMove({ x: 0.395, y: 0.5, w: 0.2, h: 0.2 }, guides, T); // centre of box at 0.495
assert.ok(Math.abs(r.x + 0.1 - 0.5) < 1e-9, 'box centre should stick to slide centre');

// Far from everything, nothing moves and no guides show.
r = snapMove({ x: 0.72, y: 0.52, w: 0.1, h: 0.1 }, guides, T);
assert.ok(Math.abs(r.x - 0.72) < 1e-9 && Math.abs(r.y - 0.52) < 1e-9, 'no phantom snapping');
assert.strictEqual(r.guides.length, 0);

// Resize snaps the edges the handle actually moves, and pins the others.
// 'nw' moves the top and left; the right and bottom must not budge.
const box = { x: 0.107, y: 0.207, w: 0.3, h: 0.3 };
let s = snapResizeHandle(box, 'nw', guides, T);
assert.ok(Math.abs(s.y - 0.2) < 1e-9, 'nw should snap the top edge to the neighbour');
assert.ok(Math.abs(s.x + s.w - (box.x + box.w)) < 1e-9, 'nw must pin the right edge');
assert.ok(Math.abs(s.y + s.h - (box.y + box.h)) < 1e-9, 'nw must pin the bottom edge');

// 'e' only touches the right edge.
s = snapResizeHandle({ x: 0.1, y: 0.1, w: 0.347, h: 0.3 }, 'e', guides, T);
assert.ok(Math.abs(s.x + s.w - 0.45) < 1e-9, "e should snap to the neighbour's left edge");
assert.ok(Math.abs(s.x - 0.1) < 1e-9 && Math.abs(s.h - 0.3) < 1e-9, 'e must not move x or h');

console.log('snapping: ok');
