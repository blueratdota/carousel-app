// "Download all": renders every slide through the SAME renderCarousel/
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

// onProgress(message) is called with short human-readable status strings.
export async function downloadAllSlides({ slides, bridges, aspectRatio, frameById, format, projectName, onProgress }) {
  onProgress?.('Preparing images…');

  const { master, slideW, slideH } = await renderCarousel({
    slides,
    bridges,
    aspectRatio,
    frameById,
    slideWidth: EXPORT_SLIDE_WIDTH,
  });
  onProgress?.(`Rendering ${slides.length} slide${slides.length === 1 ? '' : 's'}…`);
  const canvases = sliceSlides(master, slideW, slideH, slides.length);

  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const ext = format === 'png' ? 'png' : 'jpg';
  const pad = String(slides.length).length;

  for (let i = 0; i < canvases.length; i++) {
    onProgress?.(`Compressing slide ${i + 1} of ${canvases.length}…`);
    const blob = await canvasToBlob(canvases[i], format);
    const num = String(i + 1).padStart(pad, '0');
    zip.file(`carousel-slide-${num}.${ext}`, blob);
  }

  onProgress?.('Creating ZIP…');
  const zipBlob = await zip.generateAsync({ type: 'blob' });

  const safeName = projectName ? sanitizeFilename(projectName) : '';
  const zipName = safeName ? `${safeName}-instagram-carousel.zip` : 'instagram-carousel.zip';

  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = zipName;
  a.click();
  URL.revokeObjectURL(url);
  onProgress?.('Download ready');
}
