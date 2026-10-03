// Single source of truth for rasterizing the project: renders every slide's
// frame images and text boxes, plus any bridge photos (drawn last, spanning
// their seam), onto one master canvas, then slices it back into one canvas per
// slide. Export and the multi-slide preview both call this so what the user
// previews is exactly what gets exported.

import { computeImageRect, effectiveSlotBox, slotInnerRect, slotLocked, stackedImageSlots } from './imageEdit.js';
import { fontCSS, presetTextStyle, TEXT_PAD, textStyle, wrapText } from './textBox.js';

// Instagram accepts and serves carousel images up to 1440px wide; anything
// larger it downscales itself. Exporting at 1440 instead of 1080 keeps ~78%
// more pixels of the user's original photo.
// ponytail: master canvas is slideWidth * slideCount wide, so a long carousel
// at a tall ratio can exceed a browser's max canvas area (Safari/iOS caps
// around 16.7M px) and silently render blank. Render slide-by-slide (bridges
// drawn twice, clipped) if that starts biting.
export const EXPORT_SLIDE_WIDTH = 1440;

// What the resolution picker offers. 1080 is Instagram's old standard, 1440 is
// what it serves today, 2160 is 2x for anything that leaves Instagram.
export const EXPORT_WIDTHS = [
  { width: 1080, label: 'Standard' },
  { width: 1440, label: 'Instagram max' },
  { width: 2160, label: '2x · other platforms' },
];

// Browsers refuse a canvas past a maximum dimension and a maximum area, and a
// refused canvas does not throw — it comes back blank, so the export would be
// a ZIP of white images. These are Chrome's ceilings; Safari/iOS is lower, so
// a long carousel can still fail there (see the ponytail note above).
const MAX_CANVAS_SIDE = 32767;
const MAX_CANVAS_AREA = 268_435_456;

// Returns a user-readable reason the master canvas can't be built, or null.
export function canvasLimitError(slideW, slideH, count) {
  const width = slideW * count;
  if (width > MAX_CANVAS_SIDE || slideH > MAX_CANVAS_SIDE || width * slideH > MAX_CANVAS_AREA) {
    return `${count} slides at ${slideW}px is more than the browser can render at once. Lower the resolution or split the project.`;
  }
  return null;
}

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

// Draws one text box into `box` (px). The DOM counterpart is TextBoxSlot in
// Canvas.jsx; both take their font string, padding and wrap points from
// textBox.js, which is the only reason the two can agree. Clipping to the box
// mirrors the DOM element's overflow-hidden, so text that is too tall is cut
// off identically in the editor and the export.
function drawTextBox(ctx, box, text, style, slideW) {
  const { x, y, w, h } = box;
  const s = textStyle(style);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // An empty box still paints its background — the DOM div does, and a
  // coloured panel with no caption yet is a legitimate thing to want.
  if (s.background) {
    ctx.fillStyle = s.background;
    ctx.fillRect(x, y, w, h);
  }

  const pad = TEXT_PAD * slideW;
  const fontPx = s.fontSize * slideW;
  ctx.font = fontCSS(s, slideW);
  ctx.textBaseline = 'top';
  ctx.textAlign = s.align;
  ctx.fillStyle = s.color;

  const lines = wrapText(text, Math.max(1, w - 2 * pad), (t) => ctx.measureText(t).width);
  // CSS centres each glyph run inside its line box, leaving half the extra
  // leading above the first line; canvas 'top' starts at the em box. Adding
  // that half-leading back is what keeps the first line on the same pixel row
  // as the DOM's.
  const halfLeading = ((s.lineHeight - 1) * fontPx) / 2;
  const tx = s.align === 'center' ? x + w / 2 : s.align === 'right' ? x + w - pad : x + pad;
  lines.forEach((line, n) => {
    ctx.fillText(line, tx, y + pad + halfLeading + n * s.lineHeight * fontPx);
  });
  ctx.restore();
}

// Renders `slides` (in order) side by side onto one master canvas, with
// `bridges` drawn on top spanning the seam between their left/right slide.
// A bridge only draws if its two slides are still adjacent in `slides`.
export async function renderCarousel({ slides, bridges, aspectRatio, frameById, slideWidth = EXPORT_SLIDE_WIDTH }) {
  const slideW = slideWidth;
  const slideH = Math.round(slideW * (aspectRatio.h / aspectRatio.w));

  const limit = canvasLimitError(slideW, slideH, slides.length);
  if (limit) throw new Error(limit);

  const master = document.createElement('canvas');
  master.width = slideW * slides.length;
  master.height = slideH;
  const ctx = master.getContext('2d');
  // Default smoothing quality is 'low' — a cheap bilinear that aliases badly
  // when a multi-megapixel photo is drawn into a much smaller box (the normal
  // case here). 'high' costs a little time and is the difference between a
  // crisp downscale and a soft, crunchy one.
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, master.width, master.height);

  const slideAspect = slideW / slideH;
  for (let i = 0; i < slides.length; i++) {
    const slide = slides[i];
    const frame = frameById(slide.frameId);
    // Draw back-to-front, so a photo the user sent to the back really is
    // painted under the ones overlapping it.
    for (const slot of stackedImageSlots(frame, slide)) {
      const edit = slide.imageEdits?.[slot.id];
      const box = slotLocked(frame, slot) ? slot : effectiveSlotBox(slot, edit);
      const boxX = i * slideW + box.x * slideW;
      const boxY = box.y * slideH;
      const boxW = box.w * slideW;
      const boxH = box.h * slideH;

      // A text box is an ordinary slot sharing the one stacking order, so it
      // has to be handled here — above the photo-url guard below, which would
      // otherwise skip every one of them.
      if (slot.kind === 'text') {
        drawTextBox(ctx, { x: boxX, y: boxY, w: boxW, h: boxH }, slide.texts?.[slot.id], slot, slideW);
        continue;
      }

      // The photo fills the mat's opening, not the whole card. slotInnerRect is
      // the identity for an unmatted slot, so everything below is unchanged for
      // every preset that has no mat.
      const boxAspect = (box.w / box.h) * slideAspect;
      const inner = slotInnerRect(boxAspect, slot.mat);

      // Painted BEFORE the photo guard below: the mat is the card, not the
      // photo, so an empty card is still a white card. Drawing it only once a
      // photo exists would show a card in the editor and nothing in the export.
      if (slot.mat) {
        ctx.fillStyle = slot.mat.color ?? '#ffffff';
        // The master is one continuous strip with no per-slide clip, so a card
        // dragged past the slide edge would paint its mat onto the NEIGHBOUR.
        // Clamp to this slide's own column. (The photo path below has the same
        // pre-existing bleed — left alone, since changing it would move
        // existing exports. Vertically the canvas is exactly one slide tall and
        // clips by itself.)
        const sx = Math.max(boxX, i * slideW);
        const ex = Math.min(boxX + boxW, (i + 1) * slideW);
        if (ex > sx) ctx.fillRect(sx, boxY, ex - sx, boxH);
      }

      const url = slide.images[slot.id];
      if (!url) continue;
      let img;
      try {
        img = await loadImage(url);
      } catch {
        throw new Error(`Export failed while rendering Slide ${i + 1}. The source image could not be decoded.`);
      }
      const ix = boxX + inner.x * boxW;
      const iy = boxY + inner.y * boxH;
      const iw = inner.w * boxW;
      const ih = inner.h * boxH;
      const rect = computeImageRect(inner.aspect, img.width / img.height, edit);
      ctx.save();
      // Clip to the fixed, axis-aligned opening FIRST, then rotate — the frame
      // never rotates, only the image content inside it does (unlike bridge
      // photos, which rotate as a whole prop via drawCover). The pivot is the
      // OPENING's centre, not the card's: with an asymmetric chin the two
      // differ, and the DOM rotates inside the opening.
      ctx.beginPath();
      ctx.rect(ix, iy, iw, ih);
      ctx.clip();
      const cx = ix + iw / 2;
      const cy = iy + ih / 2;
      ctx.translate(cx, cy);
      ctx.rotate(((edit?.rotation ?? 0) * Math.PI) / 180);
      ctx.translate(-cx, -cy);
      ctx.drawImage(img, ix + rect.x * iw, iy + rect.y * ih, rect.w * iw, rect.h * ih);
      ctx.restore();
    }

    // The layout's own caption slots (the Polaroid chin, Cover title, Quote).
    // They are part of the layout rather than tiles the user placed, so they
    // are not in the stacking order and draw above this slide's photos —
    // which is the order the DOM editor has always shown them in.
    for (const slot of frame.text ?? []) {
      drawTextBox(
        ctx,
        { x: i * slideW + slot.x * slideW, y: slot.y * slideH, w: slot.w * slideW, h: slot.h * slideH },
        slide.texts?.[slot.id],
        presetTextStyle(slot),
        slideW,
      );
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
