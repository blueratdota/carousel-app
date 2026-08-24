// Shared image-fit math for regular slide photos (not bridge photos, which
// keep their own simpler cover+rotate model). Both the DOM editor/preview
// and the canvas export plug the same numbers into computeImageRect, so a
// zoom/pan edit always renders pixel-for-pixel identically everywhere.

export const DEFAULT_IMAGE_EDIT = { zoom: 1, panX: 0, panY: 0, rotation: 0, fitMode: 'fill', frameOverride: null };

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

export function clampZoom(z) {
  return Math.max(1, Math.min(5, z));
}
