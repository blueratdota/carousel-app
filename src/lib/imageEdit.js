// Shared image-fit math for regular slide photos (not bridge photos, which
// keep their own simpler cover+rotate model). Both the DOM editor/preview
// and the canvas export plug the same numbers into computeImageRect, so a
// zoom/pan edit always renders pixel-for-pixel identically everywhere.

export const DEFAULT_IMAGE_EDIT = { zoom: 1, panX: 0, panY: 0, rotation: 0, fitMode: 'fill', frameOverride: null, zIndex: 0, naturalAspect: null };

// Fill is just Fit zoomed in until one axis fills the box, and this is that
// factor. Storing photos as fit + this zoom (rather than as a separate "fill"
// mode at zoom 1) is what makes `zoom` mean one honest thing everywhere:
// magnification relative to the whole photo. 100% = you can see all of it;
// anything above = something is cropped. The Fill button therefore moves the
// zoom readout instead of silently changing what 100% means.
export const coverZoom = (boxAspect, imgAspect) =>
  Math.max(imgAspect / boxAspect, boxAspect / imgAspect);

// An optional white "mat" around a slot's photo — the border that makes a card
// laid OVER another photo read as a card instead of a hard cut. `mat.pad` is
// every edge; `mat.chin` replaces it on the bottom edge alone (defaulting to
// pad, i.e. an even mat). Both are fractions of the slot box's own WIDTH, so
// the mat keeps its proportions when the card is resized or the project ratio
// changes.
//
// This returns the photo's rect as a fraction of the OUTER box — exactly the
// contract computeImageRect already uses — so neither renderer ever handles a
// *length*. That is the whole point: every one of the four ways the bridge's
// mat drifts between DOM and canvas (see CLAUDE.md) is a consumer taking one
// length and applying it to two axes itself. The `* A` below is the entire
// width->height conversion and it happens here, once.
//
// A falsy mat returns the identity rect, so there is ONE code path and every
// mat-less slot renders exactly as it did before.
export function slotInnerRect(boxAspect, mat) {
  if (!mat) return { x: 0, y: 0, w: 1, h: 1, aspect: boxAspect };
  const A = boxAspect;
  let p = mat.pad ?? 0;
  let c = mat.chin ?? p;
  // Shrink both uniformly if the mat would swallow the box, so a bad preset or
  // a hand-edited share code can never produce a zero/negative rect. Scaling
  // rather than clamping each axis is what keeps the mat's shape. A pixel floor
  // (what drawBridge uses) would depend on the export width and so differ
  // between a 1080 and a 2160 export.
  const need = Math.max(2 * p, (p + c) * A);
  if (need > 0.98) {
    const k = 0.98 / need;
    p *= k;
    c *= k;
  }
  const w = 1 - 2 * p;
  const h = 1 - (p + c) * A;
  return { x: p, y: p * A, w, h, aspect: A * (w / h) };
}

// One derivation of a slot's aspect, shared by the canvas and the properties
// panel so they cannot disagree about what "fills the box" means. It is the
// INNER aspect: a matted photo fills the mat's opening, not the whole card, so
// the Fill button would otherwise overshoot cover zoom by the mat's fraction.
export function slotBoxAspect(frame, slot, edit, projectRatio) {
  const box = slotLocked(frame, slot) ? slot : effectiveSlotBox(slot, edit);
  return slotInnerRect((box.w / box.h) * projectRatio, slot.mat).aspect;
}

// Every slot ON THIS SLIDE: the layout's own photo slots plus everything the
// user added to it (`slide.extraSlots`, each marked `extra: true`) — pasted
// photo tiles and text boxes (`kind: 'text'`) alike. A layout is a starting
// point, not a cage, so an added slot is a real slot in every way and has to
// come from the same place the layout's do, or the editor and the exporter
// would disagree about what is on the slide. Consumers that care about the
// difference branch on `slot.kind`; most — stacking, snapping, nudging,
// selection — never need to. Anything showing a *preset* (the picker's
// thumbnails) still reads `frame.images` directly, since no slide is involved.
//
// The name is historical: it predates text boxes, and renaming it across every
// consumer would buy no behaviour change.
export function slideImageSlots(frame, slide) {
  const extras = slide?.extraSlots;
  return extras?.length ? [...frame.images, ...extras] : frame.images;
}

// `lockedFrame` says the LAYOUT's box covers the whole slide and must not be
// dragged (full-bleed). It says nothing about a tile the user pasted on top of
// it, which is theirs to move — so the check is per slot, not per frame.
//
// `slot.locked` is the same promise for ONE slot of a mixed layout: the
// backdrop of a photo-over-photo preset must cover the slide for exactly the
// reason full-bleed does, while the card on top stays draggable. A per-frame
// flag could not say that.
export const slotLocked = (frame, slot) =>
  (!!frame.lockedFrame || !!slot.locked) && !slot.extra;

// Photo stacking order within one slide. Frames can be moved and resized
// freely, so two photos can overlap and something has to decide which wins.
// The DOM editor and the canvas exporter both order slots through this one
// function, so they can never disagree about it — the same reason both share
// computeImageRect. Array.sort is stable, so slots nobody has restacked keep
// their frame-definition order and behave exactly as before; pasted tiles sort
// after the layout's, so a fresh paste lands on top.
export function stackedImageSlots(frame, slide) {
  return [...slideImageSlots(frame, slide)].sort(
    (a, b) => (slide.imageEdits?.[a.id]?.zIndex ?? 0) - (slide.imageEdits?.[b.id]?.zIndex ?? 0),
  );
}

// Merges a per-slide frame-size/position override onto a frame's default
// slot box. Resizing/moving the frame never touches zoom/pan, and vice versa.
export function effectiveSlotBox(slot, edit) {
  const override = edit && edit.frameOverride;
  return override ? { ...slot, ...override } : slot;
}

// Returns the drawn-image rect as a FRACTION of the frame box (x/y can be
// negative, w/h are >= 1 for 'fill', <= 1 for 'fit') for the given fitMode
// with user zoom/pan layered on top. Multiply by the box's actual px size
// (CSS %, or export px) to place it. The source image itself is NEVER
// cropped or resampled here — this only computes where to draw it; "fit"
// always shows the complete original image (letterboxed), and even "fill"
// keeps the full original behind the scenes, just clipped by the frame.
export function computeImageRect(boxAspect, imgAspect, edit) {
  const { zoom, panX, panY, fitMode } = edit ?? DEFAULT_IMAGE_EDIT;
  let w, h;
  const wide = imgAspect > boxAspect;
  const cover = fitMode !== 'fit'; // 'fill' (default) vs 'fit'
  if (wide === cover) {
    h = 1;
    w = imgAspect / boxAspect;
  } else {
    w = 1;
    h = boxAspect / imgAspect;
  }
  w *= zoom;
  h *= zoom;
  const overflowX = Math.max(0, w - 1);
  const overflowY = Math.max(0, h - 1);
  const px = Math.max(-1, Math.min(1, panX));
  const py = Math.max(-1, Math.min(1, panY));
  return {
    x: (1 - w) / 2 + (px * overflowX) / 2,
    y: (1 - h) / 2 + (py * overflowY) / 2,
    w,
    h,
    overflowX,
    overflowY,
  };
}

// A frame box may bleed off the slide edge on purpose, but a drag must never
// park it ENTIRELY outside: the slide clips with overflow-hidden, so an
// off-slide frame is invisible and there is nothing left to grab to bring it
// back. Keeping a sliver on-slide makes every drag recoverable.
export const MIN_FRAME_VISIBLE = 0.1;

export function clampFrameBox({ x, y, w, h }) {
  return {
    x: Math.max(MIN_FRAME_VISIBLE - w, Math.min(1 - MIN_FRAME_VISIBLE, x)),
    y: Math.max(MIN_FRAME_VISIBLE - h, Math.min(1 - MIN_FRAME_VISIBLE, y)),
    w,
    h,
  };
}

export const MIN_FRAME_SIZE = 0.05;

// Resize from any of the eight handles, pinning the opposite edge. Recomputing
// x/y from the ALREADY-CLAMPED w/h is the whole trick: clamping the size first
// and then deriving the origin is what stops a west/north edge sliding once the
// box hits its minimum. Corner handles carry two letters and so move both axes;
// an edge handle carries one and leaves the other axis exactly as it was.
//
// lockAspect ("constrain proportions", the toolbar toggle or Shift mid-drag)
// keeps w/h at its starting ratio. Fractional w/h maps to the on-screen aspect
// by one constant factor (the slide's own ratio), so holding the fraction
// constant holds the real shape constant at every project ratio.
export function resizeFrameBox(start, dx, dy, handle, lockAspect = false) {
  let { x, y, w, h } = start;
  if (handle.includes('e')) w = start.w + dx;
  if (handle.includes('s')) h = start.h + dy;
  if (handle.includes('w')) w = start.w - dx;
  if (handle.includes('n')) h = start.h - dy;

  if (lockAspect) {
    const aspect = start.w / start.h;
    // A corner moved both axes, so the one dragged further (relative to its own
    // starting size, or the shape would jump on a very oblong box) drives; an
    // edge handle moved only one, and that one drives by definition.
    const drivesW =
      handle === 'e' || handle === 'w'
        ? true
        : handle === 'n' || handle === 's'
          ? false
          : Math.abs(w - start.w) / start.w >= Math.abs(h - start.h) / start.h;
    // Clamp the DRIVING axis first: dragged far enough past the opposite edge
    // it goes negative, and a negative axis would survive the scale-up below.
    if (drivesW) {
      w = Math.max(MIN_FRAME_SIZE, w);
      h = w / aspect;
    } else {
      h = Math.max(MIN_FRAME_SIZE, h);
      w = h * aspect;
    }
    // Scale back up to the floor rather than clamping each axis on its own —
    // clamping independently is what would silently break the ratio.
    const up = Math.max(1, MIN_FRAME_SIZE / w, MIN_FRAME_SIZE / h);
    w *= up;
    h *= up;
  } else {
    w = Math.max(MIN_FRAME_SIZE, w);
    h = Math.max(MIN_FRAME_SIZE, h);
  }

  if (handle.includes('w')) x = start.x + start.w - w;
  if (handle.includes('n')) y = start.y + start.h - h;
  return clampFrameBox({ x, y, w, h });
}

// The ceiling has to clear the largest cover factor, or an extreme aspect
// mismatch (a wide panorama in a 9:16 box needs ~7x) would clamp below cover
// and letterbox the photo — the exact whitespace this model exists to avoid.
export const MAX_ZOOM = 12;

export function clampZoom(z) {
  return Math.max(1, Math.min(MAX_ZOOM, z));
}
