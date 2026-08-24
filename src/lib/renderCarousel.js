// Single source of truth for rasterizing the project: renders every slide's
// frame images plus any bridge photos (drawn last, spanning their seam) onto
// one master canvas, then slices it back into one canvas per slide. Export
// and the multi-slide preview both call this so what the user previews is
// exactly what gets exported.

import { computeImageRect, effectiveSlotBox } from './imageEdit.js';

export const EXPORT_SLIDE_WIDTH = 1080;

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Traces a rounded-rect path (used for the bridge's border/mat fill and its
// final photo clip).
function roundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

// Draws a bridge photo into `box` (px): rotated as one whole prop (frame +
// border + photo together — unlike regular frame photos, whose frame stays
// fixed while only the content rotates), with corner radius / border /
// padding forming a "mat" around a fill/fit-cropped, non-destructive photo.
function drawBridge(ctx, img, box, bridge) {
  const { x, y, w, h } = box;
  const cx = x + w / 2;
  const cy = y + h / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(((bridge.rotation ?? 0) * Math.PI) / 180);
  ctx.translate(-cx, -cy);

  const borderPx = (bridge.borderWidth ?? 0) * w;
  const paddingPx = (bridge.padding ?? 0) * w;
  const radiusPx = ((bridge.cornerRadius ?? 0) / 100) * (Math.min(w, h) / 2);

  if (borderPx > 0 || paddingPx > 0) {
    roundedRectPath(ctx, x, y, w, h, radiusPx);
    ctx.fillStyle = bridge.borderColor ?? '#ffffff';
    ctx.fill();
  }

  const ix = x + borderPx + paddingPx;
  const iy = y + borderPx + paddingPx;
  const iw = Math.max(1, w - 2 * (borderPx + paddingPx));
  const ih = Math.max(1, h - 2 * (borderPx + paddingPx));
  roundedRectPath(ctx, ix, iy, iw, ih, Math.max(0, radiusPx - borderPx));
  ctx.clip();

  const rect = computeImageRect(iw / ih, img.width / img.height, bridge);
  ctx.drawImage(img, ix + rect.x * iw, iy + rect.y * ih, rect.w * iw, rect.h * ih);
  ctx.restore();
}

// Renders `slides` (in order) side by side onto one master canvas, with
// `bridges` drawn on top spanning the seam between their left/right slide.
// A bridge only draws if its two slides are still adjacent in `slides`.
export async function renderCarousel({ slides, bridges, aspectRatio, frameById, slideWidth = EXPORT_SLIDE_WIDTH }) {
  const slideW = slideWidth;
  const slideH = Math.round(slideW * (aspectRatio.h / aspectRatio.w));

  const master = document.createElement('canvas');
  master.width = slideW * slides.length;
  master.height = slideH;
  const ctx = master.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, master.width, master.height);

  const slideAspect = slideW / slideH;
  for (let i = 0; i < slides.length; i++) {
    const slide = slides[i];
    const frame = frameById(slide.frameId);
    for (const slot of frame.images) {
      const url = slide.images[slot.id];
      if (!url) continue;
      let img;
      try {
        img = await loadImage(url);
      } catch {
        throw new Error(`Export failed while rendering Slide ${i + 1}. The source image could not be decoded.`);
      }
      const edit = slide.imageEdits?.[slot.id];
      const box = frame.lockedFrame ? slot : effectiveSlotBox(slot, edit);
      const boxX = i * slideW + box.x * slideW;
      const boxY = box.y * slideH;
      const boxW = box.w * slideW;
      const boxH = box.h * slideH;
      const boxAspect = (box.w / box.h) * slideAspect;
      const rect = computeImageRect(boxAspect, img.width / img.height, edit);
      ctx.save();
      // Clip to the fixed, axis-aligned frame FIRST, then rotate — the frame
      // never rotates, only the image content inside it does (unlike bridge
      // photos, which rotate as a whole prop via drawCover).
      ctx.beginPath();
      ctx.rect(boxX, boxY, boxW, boxH);
      ctx.clip();
      const cx = boxX + boxW / 2;
      const cy = boxY + boxH / 2;
      ctx.translate(cx, cy);
      ctx.rotate(((edit?.rotation ?? 0) * Math.PI) / 180);
      ctx.translate(-cx, -cy);
      ctx.drawImage(img, boxX + rect.x * boxW, boxY + rect.y * boxH, rect.w * boxW, rect.h * boxH);
      ctx.restore();
    }
  }

  const sortedBridges = [...bridges].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
  for (const bridge of sortedBridges) {
    if (!bridge.image) continue;
    const leftIndex = slides.findIndex((s) => s.id === bridge.leftSlideId);
    const rightIndex = slides.findIndex((s) => s.id === bridge.rightSlideId);
    if (leftIndex === -1 || rightIndex !== leftIndex + 1) continue;
    let img;
    try {
      img = await loadImage(bridge.image);
    } catch {
      throw new Error(`Export failed while rendering the bridge between Slide ${leftIndex + 1} and Slide ${rightIndex + 1}. The source image could not be decoded.`);
    }
    drawBridge(ctx, img, {
      x: (leftIndex + bridge.x) * slideW,
      y: bridge.y * slideH,
      w: bridge.w * slideW,
      h: bridge.h * slideH,
    }, bridge);
  }

  return { master, slideW, slideH };
}

// Slices a master canvas into `count` slide-width canvases.
export function sliceSlides(master, slideW, slideH, count) {
  const canvases = [];
  for (let i = 0; i < count; i++) {
    const c = document.createElement('canvas');
    c.width = slideW;
    c.height = slideH;
    c.getContext('2d').drawImage(master, -i * slideW, 0);
    canvases.push(c);
  }
  return canvases;
}
