// Snapping engine for the bridge photo in the two-slide spread's fractional
// coordinate space: x spans 0-2 (one unit per slide, seam at x=1), y spans 0-1.
// Guides carry a `type` so the caller can render slide/center/grid/frame/
// equal-spacing alignment lines differently.

import { effectiveSlotBox, slideImageSlots } from './imageEdit.js';

const GRID_LINES = [1 / 3, 2 / 3]; // rule-of-thirds, per slide

function frameEdges(frame, offsetX) {
  const xs = [];
  const ys = [];
  for (const slot of frame.images) {
    xs.push(
      { v: offsetX + slot.x, type: 'frame' },
      { v: offsetX + slot.x + slot.w, type: 'frame' },
      { v: offsetX + slot.x + slot.w / 2, type: 'frame-center' },
    );
    ys.push(
      { v: slot.y, type: 'frame' },
      { v: slot.y + slot.h, type: 'frame' },
      { v: slot.y + slot.h / 2, type: 'frame-center' },
    );
  }
  return { xs, ys };
}

export function getStaticGuides(leftFrame, rightFrame) {
  const xs = [
    { v: 0, type: 'edge' },
    { v: 2, type: 'edge' }, // combined-canvas edges
    { v: 1, type: 'seam' }, // slide boundary (also the combined-canvas center)
    { v: 0.5, type: 'center' },
    { v: 1.5, type: 'center' }, // individual slide centers
  ];
  const ys = [
    { v: 0, type: 'edge' },
    { v: 1, type: 'edge' },
    { v: 0.5, type: 'center' },
  ];
  for (const g of GRID_LINES) {
    xs.push({ v: g, type: 'grid' }, { v: 1 + g, type: 'grid' });
    ys.push({ v: g, type: 'grid' });
  }
  const left = frameEdges(leftFrame, 0);
  const right = frameEdges(rightFrame, 1);
  xs.push(...left.xs, ...right.xs);
  ys.push(...left.ys, ...right.ys);
  return { xs, ys };
}

// Guides for dragging one photo layer inside a SINGLE slide: x and y both span
// 0-1 (unlike the bridge spread above, where x spans 0-2).
//
// Two things matter here. The dragged layer is excluded — a box snapping to its
// own edges would just pin itself in place. And every other layer contributes
// its EFFECTIVE box, not the layout's original one, so layers snap to where they
// have actually been dragged to rather than where the preset first put them.
export function getSlotGuides(frame, slide, activeSlotId) {
  const xs = [
    { v: 0, type: 'edge' },
    { v: 1, type: 'edge' },
    { v: 0.5, type: 'center' },
  ];
  const ys = [
    { v: 0, type: 'edge' },
    { v: 1, type: 'edge' },
    { v: 0.5, type: 'center' },
  ];
  for (const g of GRID_LINES) {
    xs.push({ v: g, type: 'grid' });
    ys.push({ v: g, type: 'grid' });
  }
  for (const slot of slideImageSlots(frame, slide)) {
    if (slot.id === activeSlotId) continue;
    const b = effectiveSlotBox(slot, slide.imageEdits?.[slot.id]);
    xs.push(
      { v: b.x, type: 'frame' },
      { v: b.x + b.w, type: 'frame' },
      { v: b.x + b.w / 2, type: 'frame-center' },
    );
    ys.push(
      { v: b.y, type: 'frame' },
      { v: b.y + b.h, type: 'frame' },
      { v: b.y + b.h / 2, type: 'frame-center' },
    );
  }
  return { xs, ys };
}

// Snaps whichever edges a resize handle actually moves, pinning the rest.
// snapResize() above only ever snaps the right/bottom edges, which is right for
// the bridge's single bottom-right handle but wrong for the eight-handle layer
// box: dragging the north-west corner has to snap the top and left edges.
export function snapResizeHandle(box, handle, staticGuides, thresholds) {
  const guides = [];
  let { x, y, w, h } = box;
  if (handle.includes('e')) {
    const hit = nearest(x + w, staticGuides.xs, thresholds.x);
    if (hit) {
      w = hit.v - x;
      guides.push({ axis: 'x', at: hit.v, type: hit.type });
    }
  }
  if (handle.includes('w')) {
    const hit = nearest(x, staticGuides.xs, thresholds.x);
    if (hit) {
      w = x + w - hit.v;
      x = hit.v;
      guides.push({ axis: 'x', at: hit.v, type: hit.type });
    }
  }
  if (handle.includes('s')) {
    const hit = nearest(y + h, staticGuides.ys, thresholds.y);
    if (hit) {
      h = hit.v - y;
      guides.push({ axis: 'y', at: hit.v, type: hit.type });
    }
  }
  if (handle.includes('n')) {
    const hit = nearest(y, staticGuides.ys, thresholds.y);
    if (hit) {
      h = y + h - hit.v;
      y = hit.v;
      guides.push({ axis: 'y', at: hit.v, type: hit.type });
    }
  }
  return { x, y, w, h, guides };
}

// Ties go to whichever guide appears first in the list, so canvas/seam/
// center guides (listed before frame edges) win when a full-bleed frame's
// edge coincides with the seam.
function nearest(value, guides, threshold) {
  let best = null;
  let bestDist = Infinity;
  for (const g of guides) {
    const d = Math.abs(g.v - value);
    if (d <= threshold && d < bestDist) {
      bestDist = d;
      best = g;
    }
  }
  return best;
}

// Finds the walls immediately outside [lo, hi] and checks whether centering
// between them lands within the snap threshold.
function equalSpacing(lo, hi, guides, threshold) {
  const w = hi - lo;
  const leftWalls = guides.filter((g) => g.v <= lo + 1e-6).map((g) => g.v);
  const rightWalls = guides.filter((g) => g.v >= hi - 1e-6).map((g) => g.v);
  if (!leftWalls.length || !rightWalls.length) return null;
  const wallLeft = Math.max(...leftWalls);
  const wallRight = Math.min(...rightWalls);
  const gap = wallRight - wallLeft - w;
  if (gap < 0) return null;
  const centeredLo = wallLeft + gap / 2;
  if (Math.abs(centeredLo - lo) > threshold) return null;
  return { lo: centeredLo, wallLeft, wallRight };
}

// Snaps a moving box {x,y,w,h}. thresholds = {x, y} in the same fractional
// units as the guides (already zoom-adjusted by the caller). Returns
// { x, y, guides } — guides are the matched candidates to render.
export function snapMove(box, staticGuides, thresholds) {
  const guides = [];
  let { x, y } = box;

  const xCandidates = [
    { at: x, apply: (v) => (x = v) },
    { at: x + box.w, apply: (v) => (x = v - box.w) },
    { at: x + box.w / 2, apply: (v) => (x = v - box.w / 2) },
  ];
  let bestX = null;
  for (const c of xCandidates) {
    const hit = nearest(c.at, staticGuides.xs, thresholds.x);
    const dist = hit ? Math.abs(hit.v - c.at) : Infinity;
    if (hit && (!bestX || dist < bestX.dist)) bestX = { hit, apply: c.apply, dist };
  }
  if (bestX) {
    bestX.apply(bestX.hit.v);
    guides.push({ axis: 'x', at: bestX.hit.v, type: bestX.hit.type });
  } else {
    const eq = equalSpacing(x, x + box.w, staticGuides.xs, thresholds.x);
    if (eq) {
      x = eq.lo;
      guides.push(
        { axis: 'x', at: eq.wallLeft, type: 'equal-spacing' },
        { axis: 'x', at: eq.wallRight, type: 'equal-spacing' },
      );
    }
  }

  const yCandidates = [
    { at: y, apply: (v) => (y = v) },
    { at: y + box.h, apply: (v) => (y = v - box.h) },
    { at: y + box.h / 2, apply: (v) => (y = v - box.h / 2) },
  ];
  let bestY = null;
  for (const c of yCandidates) {
    const hit = nearest(c.at, staticGuides.ys, thresholds.y);
    const dist = hit ? Math.abs(hit.v - c.at) : Infinity;
    if (hit && (!bestY || dist < bestY.dist)) bestY = { hit, apply: c.apply, dist };
  }
  if (bestY) {
    bestY.apply(bestY.hit.v);
    guides.push({ axis: 'y', at: bestY.hit.v, type: bestY.hit.type });
  }

  return { x, y, guides };
}

// Snaps a resizing box growing from a fixed top-left (box.x, box.y).
// Returns { w, h, guides }.
export function snapResize(box, staticGuides, thresholds) {
  const guides = [];
  let { w, h } = box;

  const right = nearest(box.x + w, staticGuides.xs, thresholds.x);
  if (right) {
    w = right.v - box.x;
    guides.push({ axis: 'x', at: right.v, type: right.type });
  }
  const bottom = nearest(box.y + h, staticGuides.ys, thresholds.y);
  if (bottom) {
    h = bottom.v - box.y;
    guides.push({ axis: 'y', at: bottom.v, type: bottom.type });
  }

  return { w, h, guides };
}
