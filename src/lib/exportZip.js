// Downloading slides: renders every slide through the SAME renderCarousel/
// sliceSlides pipeline used by the continuous preview and the two-slide
// bridge export, so the ZIP always matches what's on screen — no separate
// export renderer, no DOM screenshotting.

import { EXPORT_SLIDE_WIDTH, renderCarousel, sliceSlides } from './renderCarousel.js';

function sanitizeFilename(name) {
  return name.trim().replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\s+/g, '-').toLowerCase();
}

// PNG is lossless (no quality argument applies). JPEG is inherently lossy —
// 0.98 is as close to lossless as the format gets without bloating file size
// back up to roughly PNG's.
function canvasToBlob(canvas, format) {
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const quality = format === 'jpeg' ? 0.98 : undefined;
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode image.'))), mime, quality);
  });
}

// Numbered by the slide's real position in the carousel, not by its position
// in the export, so slide 5 downloaded on its own is still slide-05 and a
// partial export drops straight into the full set.
export function slideFileName(stem, index, total, ext) {
  return `${stem}-slide-${String(index + 1).padStart(String(total).length, '0')}.${ext}`;
}

function save(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// onProgress(message) is called with short human-readable status strings.
// `indices` picks which slides to save (0-based, omitted = all).
export async function downloadSlides({
  slides,
  bridges,
  aspectRatio,
  frameById,
  format,
  projectName,
  indices,
  slideWidth = EXPORT_SLIDE_WIDTH,
  onProgress,
}) {
  onProgress?.('Preparing images…');

  // The whole carousel is rendered even when one slide is wanted: a bridge's
  // pixels come from the spread it crosses, so a slide is only correct when
  // its neighbours were drawn alongside it. Only the SLICES are filtered.
  const { master, slideW, slideH } = await renderCarousel({
    slides,
    bridges,
    aspectRatio,
    frameById,
    slideWidth,
  });
  const canvases = sliceSlides(master, slideW, slideH, slides.length);
  const picked = indices?.length ? [...indices].sort((a, b) => a - b) : canvases.map((_, i) => i);
  onProgress?.(`Rendering ${picked.length} slide${picked.length === 1 ? '' : 's'}…`);

  const ext = format === 'png' ? 'png' : 'jpg';
  const stem = (projectName && sanitizeFilename(projectName)) || 'carousel';
  const slideFile = (i) => slideFileName(stem, i, slides.length, ext);

  // A single slide is a plain image download — wrapping one file in a ZIP only
  // buys the user an unzip.
  if (picked.length === 1) {
    save(await canvasToBlob(canvases[picked[0]], format), slideFile(picked[0]));
    onProgress?.('Download ready');
    return;
  }

  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (let n = 0; n < picked.length; n++) {
    onProgress?.(`Compressing slide ${n + 1} of ${picked.length}…`);
    zip.file(slideFile(picked[n]), await canvasToBlob(canvases[picked[n]], format));
  }

  onProgress?.('Creating ZIP…');
  save(await zip.generateAsync({ type: 'blob' }), `${stem}-instagram-carousel.zip`);
  onProgress?.('Download ready');
}
