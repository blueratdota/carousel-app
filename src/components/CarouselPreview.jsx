import { useEffect, useRef, useState } from 'react';
import { ASPECT_RATIOS, frameById, useStore } from '../store.js';
import { EXPORT_SLIDE_WIDTH, renderCarousel, sliceSlides } from '../lib/renderCarousel.js';

const SWIPE_THRESHOLD_RATIO = 0.2;

// Renders every slide via the same renderCarousel/sliceSlides pipeline the
// exporter uses, then lays the results out as one continuous, draggable
// track — so the seam between any two boxes shows the real exported crop,
// not an independently-recreated layout.
export default function CarouselPreview() {
  const previewOpen = useStore((s) => s.previewOpen);
  const closePreview = useStore((s) => s.closePreview);
  const slides = useStore((s) => s.slides);
  const bridges = useStore((s) => s.bridges);
  const aspectRatioId = useStore((s) => s.aspectRatio);
  const aspectRatio = ASPECT_RATIOS.find((r) => r.id === aspectRatioId);

  const [frames, setFrames] = useState([]);
  const [index, setIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [showGap, setShowGap] = useState(false);
  const renderToken = useRef(0);
  const dragStartX = useRef(0);

  useEffect(() => {
    if (!previewOpen) return;
    const token = ++renderToken.current;
    (async () => {
      const { master, slideW, slideH } = await renderCarousel({
        slides,
        bridges,
        aspectRatio,
        frameById,
        slideWidth: EXPORT_SLIDE_WIDTH,
      });
      if (token !== renderToken.current) return; // stale render, project changed mid-flight
      const canvases = sliceSlides(master, slideW, slideH, slides.length);
      setFrames(canvases.map((c) => c.toDataURL('image/png')));
    })();
  }, [previewOpen, slides, bridges, aspectRatio]);

  useEffect(() => {
    setIndex((i) => Math.min(i, Math.max(0, frames.length - 1)));
  }, [frames.length]);

  if (!previewOpen) return null;

  const viewportHeight = 560;
  const slideWidthPx = viewportHeight * (aspectRatio.w / aspectRatio.h);
  const gapPx = showGap ? 12 : 0;
  const slotWidth = slideWidthPx + gapPx;

  function goTo(next) {
    setIndex(Math.max(0, Math.min(frames.length - 1, next)));
    setDragX(0);
  }

  function onPointerDown(e) {
    setDragging(true);
    dragStartX.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e) {
    if (!dragging) return;
    setDragX(e.clientX - dragStartX.current);
  }
  function onPointerUp() {
    if (!dragging) return;
    setDragging(false);
    const threshold = slideWidthPx * SWIPE_THRESHOLD_RATIO;
    if (dragX <= -threshold) goTo(index + 1);
    else if (dragX >= threshold) goTo(index - 1);
    else setDragX(0);
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={closePreview}>
      <div className="bg-white rounded shadow-xl p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-3 gap-4">
          <h2 className="text-sm font-semibold">Carousel preview ({frames.length || slides.length} slides)</h2>
          <div className="flex items-center gap-3">
            <label className="text-xs flex items-center gap-1 text-neutral-600">
              <input type="checkbox" checked={showGap} onChange={(e) => setShowGap(e.target.checked)} />
              Show Instagram-style gap
            </label>
            <button className="text-xs px-2 py-1 border rounded hover:bg-neutral-50" onClick={closePreview}>
              Close
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            className="text-lg px-2 py-1 border rounded disabled:opacity-30"
            disabled={index === 0}
            onClick={() => goTo(index - 1)}
          >
            ←
          </button>

          <div
            className="relative overflow-hidden border border-neutral-300 select-none touch-none"
            style={{ width: slideWidthPx, height: viewportHeight }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <div
              className="absolute inset-y-0 left-0 flex"
              style={{
                transform: `translateX(${-index * slotWidth + dragX}px)`,
                transition: dragging ? 'none' : 'transform 300ms ease-out',
              }}
            >
              {frames.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt={`Slide ${i + 1}`}
                  draggable={false}
                  style={{ width: slideWidthPx, height: viewportHeight, marginRight: gapPx, flexShrink: 0 }}
                />
              ))}
            </div>
          </div>

          <button
            className="text-lg px-2 py-1 border rounded disabled:opacity-30"
            disabled={index >= frames.length - 1}
            onClick={() => goTo(index + 1)}
          >
            →
          </button>
        </div>

        <div className="flex justify-center gap-1.5 mt-3">
          {frames.map((_, i) => (
            <button
              key={i}
              onClick={() => goTo(i)}
              className={`w-2 h-2 rounded-full ${i === index ? 'bg-blue-600' : 'bg-neutral-300'}`}
              aria-label={`Go to slide ${i + 1}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
