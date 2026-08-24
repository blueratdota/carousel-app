import { EXPORT_SLIDE_WIDTH, renderCarousel, sliceSlides } from './renderCarousel.js';

function downloadCanvas(canvas, filename) {
  canvas.toBlob((blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, 'image/png');
}

// Renders the two-slide spread (photo A, bridge photo, photo B) at export
// resolution via the shared renderer, then slices it at the slide boundary
// so the two PNGs align pixel-perfectly when placed back-to-back on Instagram.
export async function exportBridgePair({ bridge, leftSlide, rightSlide, aspectRatio, frameById }) {
  const { master, slideW, slideH } = await renderCarousel({
    slides: [leftSlide, rightSlide],
    bridges: [bridge],
    aspectRatio,
    frameById,
    slideWidth: EXPORT_SLIDE_WIDTH,
  });
  const [left, right] = sliceSlides(master, slideW, slideH, 2);
  downloadCanvas(left, 'slide-1.png');
  downloadCanvas(right, 'slide-2.png');
}
