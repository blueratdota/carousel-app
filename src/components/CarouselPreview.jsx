import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ASPECT_RATIOS, frameById, useStore } from '../store.js';
import { renderCarousel, sliceSlides } from '../lib/renderCarousel.js';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from 'cn';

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
  const exportWidth = useStore((s) => s.exportWidth);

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
        slideWidth: exportWidth,
      });
      if (token !== renderToken.current) return; // stale render, project changed mid-flight
      const canvases = sliceSlides(master, slideW, slideH, slides.length);
      setFrames(canvases.map((c) => c.toDataURL('image/png')));
    })();
  }, [previewOpen, slides, bridges, aspectRatio, exportWidth]);

  useEffect(() => {
    setIndex((i) => Math.min(i, Math.max(0, frames.length - 1)));
  }, [frames.length]);

  // Arrow keys page through the carousel — a preview you can only swipe by
  // dragging is needlessly fiddly on a desktop.
  useEffect(() => {
    if (!previewOpen) return;
    function onKey(e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      setDragX(0);
      setIndex((i) => Math.max(0, Math.min(frames.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1))));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewOpen, frames.length]);

  // Fit the slide to the viewport rather than a fixed 560px, leaving room for
  // the two nav buttons.
  const viewportHeight = Math.max(
    240,
    Math.min(
      560,
      window.innerHeight * 0.68,
      (window.innerWidth * 0.9 - 140) / (aspectRatio.w / aspectRatio.h),
    ),
  );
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
    <Dialog open={previewOpen} onOpenChange={(open) => !open && closePreview()}>
      {/* sm:max-w-* is required, not just max-w-*: DialogContent's base classes
          carry `sm:max-w-sm`, and tailwind-merge treats a `sm:` utility and an
          unprefixed one as separate groups, so a bare `max-w-none` leaves the
          384px clamp in place. */}
      <DialogContent className="w-auto max-w-[95vw] sm:max-w-[95vw] max-h-[95vh] overflow-auto" showCloseButton>
        <DialogHeader className="flex-row items-center justify-between gap-6 pr-8">
          <div>
            <DialogTitle>Carousel preview</DialogTitle>
            <DialogDescription>
              Slide {index + 1} of {frames.length || slides.length} — drag or use ← → to swipe.
            </DialogDescription>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="preview-gap" checked={showGap} onCheckedChange={setShowGap} />
            <Label htmlFor="preview-gap" className="text-xs text-muted-foreground">
              Instagram-style gap
            </Label>
          </div>
        </DialogHeader>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous slide"
            disabled={index === 0}
            onClick={() => goTo(index - 1)}
          >
            <ChevronLeft />
          </Button>

          <div
            className="relative overflow-hidden rounded-md border select-none touch-none"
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

          <Button
            variant="outline"
            size="icon"
            aria-label="Next slide"
            disabled={index >= frames.length - 1}
            onClick={() => goTo(index + 1)}
          >
            <ChevronRight />
          </Button>
        </div>

        <div className="flex justify-center gap-1.5">
          {frames.map((_, i) => (
            <button
              key={i}
              onClick={() => goTo(i)}
              className={cn(
                'h-2 rounded-full transition-all',
                i === index ? 'w-5 bg-primary' : 'w-2 bg-muted-foreground/30 hover:bg-muted-foreground/60',
              )}
              aria-label={`Go to slide ${i + 1}`}
              aria-current={i === index}
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
