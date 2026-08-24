import { useEffect, useRef, useState } from 'react';
import { useStore, frameById } from '../store.js';
import { computeImageRect, effectiveSlotBox, clampZoom, DEFAULT_IMAGE_EDIT } from '../lib/imageEdit.js';
import { ACCEPTED_IMAGE_TYPES, readImageFile } from '../lib/imageUpload.js';

const pct = (n) => `${n * 100}%`;

// A regular slide photo: click to select the frame (move/resize), double-
// click (or "Edit crop") to pan/zoom the image inside a fixed frame. Frame
// geometry and image zoom/pan are independent state — resizing the frame
// never touches the saved crop, and vice versa.
function ImageSlot({ slide, slot, interactive, containerRef, slideAspect, locked }) {
  const setImage = useStore((s) => s.setImage);
  const selectedSlotId = useStore((s) => s.selectedSlotId);
  const cropSlotId = useStore((s) => s.cropSlotId);
  const selectSlot = useStore((s) => s.selectSlot);
  const enterCropMode = useStore((s) => s.enterCropMode);
  const exitCropMode = useStore((s) => s.exitCropMode);
  const setFrameOverride = useStore((s) => s.setFrameOverride);
  const setImageEdit = useStore((s) => s.setImageEdit);

  const url = slide.images[slot.id];
  const edit = slide.imageEdits?.[slot.id] ?? DEFAULT_IMAGE_EDIT;
  const box = locked ? slot : effectiveSlotBox(slot, edit);
  const selected = interactive && selectedSlotId === slot.id;
  const cropping = interactive && cropSlotId === slot.id;
  const canTransformFrame = !locked;

  const [naturalAspect, setNaturalAspect] = useState(null);
  const [processing, setProcessing] = useState(false);
  const editRef = useRef(edit);
  editRef.current = edit;
  const cropAreaRef = useRef(null);

  useEffect(() => setNaturalAspect(null), [url]);

  // Non-passive so wheel-to-zoom doesn't also scroll the page (React's
  // synthetic onWheel is passive by default and can't preventDefault reliably).
  useEffect(() => {
    if (!cropping) return;
    const el = cropAreaRef.current;
    if (!el) return;
    function onWheel(e) {
      e.preventDefault();
      const dz = -e.deltaY * 0.0015;
      setImageEdit(slide.id, slot.id, { zoom: clampZoom(editRef.current.zoom + dz) });
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [cropping, slide.id, slot.id, setImageEdit]);

  useEffect(() => {
    if (!cropping) return;
    function onKey(e) {
      if (e.key === 'Escape') exitCropMode(false);
      else if (e.key === 'Enter') exitCropMode(true);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cropping, exitCropMode]);

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessing(true);
    try {
      const { url } = await readImageFile(file);
      setImage(slide.id, slot.id, url);
    } catch (err) {
      window.alert(err.message);
    } finally {
      setProcessing(false);
    }
  }

  // Default to 'fit' pre-zoomed to look exactly like an old-style fill/cover
  // crop — but because the baseline is 'fit' (whole photo, nothing excluded),
  // the user can freely zoom back out toward 1 or pan to reach any part of
  // the original, instead of 'fill' permanently hiding whatever it cropped.
  // Only applies on a fresh/untouched edit, so it never overwrites a crop
  // the user already made.
  function onImgLoad(e) {
    const imgAspect = e.target.naturalWidth / e.target.naturalHeight;
    setNaturalAspect(imgAspect);
    const current = editRef.current;
    const untouched =
      current.zoom === 1 && current.panX === 0 && current.panY === 0 && (current.fitMode ?? 'fill') === 'fill';
    if (untouched) {
      const boxAspect = (box.w / box.h) * slideAspect;
      const zoomInit = clampZoom(Math.max(imgAspect / boxAspect, boxAspect / imgAspect));
      setImageEdit(slide.id, slot.id, { fitMode: 'fit', zoom: zoomInit });
    }
  }

  function onSlotClick(e) {
    if (!interactive || !url) return; // no image yet: let the label open the file picker
    e.preventDefault();
    e.stopPropagation(); // don't let this bubble into Slide's onClick, which would reset selection
    if (!selected) selectSlot(slot.id);
  }

  function onDoubleClick(e) {
    if (!interactive || !url) return;
    e.preventDefault();
    e.stopPropagation();
    enterCropMode(slide.id, slot.id);
  }

  function startFrameDrag(e, mode) {
    if (!interactive || cropping || !canTransformFrame) return;
    e.preventDefault();
    e.stopPropagation();
    selectSlot(slot.id);
    const rect = containerRef.current.getBoundingClientRect();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const start = { x: box.x, y: box.y, w: box.w, h: box.h };

    function onMove(ev) {
      const dx = (ev.clientX - startClientX) / rect.width;
      const dy = (ev.clientY - startClientY) / rect.height;
      if (mode === 'move') {
        setFrameOverride(slide.id, slot.id, { x: start.x + dx, y: start.y + dy });
      } else {
        setFrameOverride(slide.id, slot.id, {
          w: Math.max(0.05, start.w + dx),
          h: Math.max(0.05, start.h + dy),
        });
      }
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startPanDrag(e) {
    if (!cropping || !naturalAspect) return;
    e.preventDefault();
    e.stopPropagation();
    const boxAspect = (box.w / box.h) * slideAspect;
    const rect = containerRef.current.getBoundingClientRect();
    const frameWidthPx = rect.width * box.w;
    const frameHeightPx = rect.height * box.h;
    const { overflowX, overflowY } = computeImageRect(boxAspect, naturalAspect, editRef.current);
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const start = { panX: editRef.current.panX, panY: editRef.current.panY };

    function onMove(ev) {
      const dxFrac = (ev.clientX - startClientX) / frameWidthPx;
      const dyFrac = (ev.clientY - startClientY) / frameHeightPx;
      const panX = overflowX > 0 ? Math.max(-1, Math.min(1, start.panX + (2 * dxFrac) / overflowX)) : 0;
      const panY = overflowY > 0 ? Math.max(-1, Math.min(1, start.panY + (2 * dyFrac) / overflowY)) : 0;
      setImageEdit(slide.id, slot.id, { panX, panY });
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  // Base fit is native object-fit: cover — the browser's own cover algorithm
  // is what "conceptually equivalent to object-fit: cover" in the spec means,
  // and it can never get the enlarge/crop direction wrong the way hand-rolled
  // aspect-ratio math can. Zoom/pan are layered on top as a CSS transform:
  // translate() is listed first so it applies OUTSIDE scale() (CSS composes
  // right-to-left) — a fixed box-relative shift on top of the already-zoomed
  // cover image, which is what keeps the pan range's math independent of zoom.
  const boxAspect = (box.w / box.h) * slideAspect;
  const { overflowX, overflowY } = naturalAspect
    ? computeImageRect(boxAspect, naturalAspect, edit)
    : { overflowX: 0, overflowY: 0 };
  const tx = edit.panX * (overflowX / 2) * 100;
  const ty = edit.panY * (overflowY / 2) * 100;

  return (
    <label
      className="absolute overflow-hidden bg-neutral-200 flex items-center justify-center group"
      style={{
        left: pct(box.x),
        top: pct(box.y),
        width: pct(box.w),
        height: pct(box.h),
        cursor: url && interactive ? (cropping ? 'default' : 'pointer') : 'pointer',
      }}
      onClick={onSlotClick}
      onDoubleClick={onDoubleClick}
      onPointerDown={selected && !cropping && canTransformFrame ? (e) => startFrameDrag(e, 'move') : undefined}
    >
      <input type="file" accept={ACCEPTED_IMAGE_TYPES} className="hidden" onChange={onFile} disabled={processing} />
      {processing ? (
        <span className="text-neutral-500 text-sm px-2 text-center">Processing HEIC photo…</span>
      ) : url ? (
        <div ref={cropAreaRef} className="absolute inset-0" onPointerDown={cropping ? startPanDrag : undefined}>
          <img
            src={url}
            alt=""
            onLoad={onImgLoad}
            draggable={false}
            className={`absolute inset-0 w-full h-full pointer-events-none ${
              edit.fitMode === 'fit' ? 'object-contain' : 'object-cover'
            }`}
            style={{ transform: `translate(${tx}%, ${ty}%) rotate(${edit.rotation}deg) scale(${edit.zoom})` }}
          />
        </div>
      ) : (
        <span className="text-neutral-500 text-sm group-hover:text-neutral-700">Add image</span>
      )}
      {selected && !cropping && canTransformFrame && (
        <div
          onPointerDown={(e) => startFrameDrag(e, 'resize')}
          className="absolute -right-1.5 -bottom-1.5 w-3 h-3 bg-blue-500 rounded-full cursor-nwse-resize"
        />
      )}
      {(selected || cropping) && (
        <div className={`absolute inset-0 pointer-events-none ring-2 ${cropping ? 'ring-amber-500' : 'ring-blue-500'}`} />
      )}
    </label>
  );
}

function TextSlot({ slide, slot }) {
  const setText = useStore((s) => s.setText);
  const value = slide.texts[slot.id] ?? '';

  return (
    <textarea
      className="absolute bg-transparent resize-none outline-none placeholder:text-neutral-400"
      style={{
        left: pct(slot.x),
        top: pct(slot.y),
        width: pct(slot.w),
        height: pct(slot.h),
        textAlign: slot.align ?? 'left',
        fontSize: slot.size === 'large' ? '1.5em' : slot.size === 'quote' ? '1.25em' : '1em',
        fontStyle: slot.size === 'quote' ? 'italic' : 'normal',
      }}
      placeholder="Add text"
      value={value}
      onChange={(e) => setText(slide.id, slot.id, e.target.value)}
    />
  );
}

// Non-interactive: shows the portion of a bridge photo that belongs to THIS
// slide, using the same box/rotation the exporter draws with, localized to
// this slide's own 0-1 coordinate space (may run negative or past 1 — the
// slide's own overflow-hidden clips it to exactly what export would crop).
function BridgeOverlay({ x, y, w, h, rotation, image }) {
  if (!image) return null;
  return (
    <div
      className="absolute pointer-events-none"
      style={{ left: pct(x), top: pct(y), width: pct(w), height: pct(h), transform: `rotate(${rotation}deg)` }}
    >
      <img src={image} alt="" className="w-full h-full object-cover" draggable={false} />
    </div>
  );
}

export function SlideContent({ slide, leftBridge, rightBridge, interactive = false, containerRef, slideAspect = 1 }) {
  const frame = frameById(slide.frameId);
  return (
    <>
      {frame.images.map((slot) => (
        <ImageSlot
          key={slot.id}
          slide={slide}
          slot={slot}
          interactive={interactive}
          containerRef={containerRef}
          slideAspect={slideAspect}
          locked={!!frame.lockedFrame}
        />
      ))}
      {frame.text.map((slot) => (
        <TextSlot key={slot.id} slide={slide} slot={slot} />
      ))}
      {leftBridge && (
        <BridgeOverlay
          x={leftBridge.x - 1}
          y={leftBridge.y}
          w={leftBridge.w}
          h={leftBridge.h}
          rotation={leftBridge.rotation}
          image={leftBridge.image}
        />
      )}
      {rightBridge && (
        <BridgeOverlay
          x={rightBridge.x}
          y={rightBridge.y}
          w={rightBridge.w}
          h={rightBridge.h}
          rotation={rightBridge.rotation}
          image={rightBridge.image}
        />
      )}
    </>
  );
}

function Slide({ slide, aspectRatio, selected, onSelect }) {
  const ratio = aspectRatio.w / aspectRatio.h;
  const bridges = useStore((s) => s.bridges);
  const leftBridge = bridges.find((b) => b.rightSlideId === slide.id);
  const rightBridge = bridges.find((b) => b.leftSlideId === slide.id);
  const frameRef = useRef(null);

  return (
    <div className="h-full shrink-0 snap-center flex items-center justify-center px-4" onClick={onSelect}>
      <div
        className={`relative bg-white shadow-lg ${selected ? 'ring-2 ring-blue-500' : ''}`}
        style={{ aspectRatio: ratio, height: '80vh', maxWidth: '100%' }}
      >
        <div ref={frameRef} className="absolute inset-0 overflow-hidden">
          <SlideContent
            slide={slide}
            leftBridge={leftBridge}
            rightBridge={rightBridge}
            interactive={selected}
            containerRef={frameRef}
            slideAspect={ratio}
          />
        </div>
      </div>
    </div>
  );
}

export default function Canvas({ slides, selectedSlideId, aspectRatio, onSelect }) {
  return (
    <div className="flex-1 flex items-center bg-neutral-100 overflow-x-auto snap-x snap-mandatory">
      {slides.map((slide) => (
        <Slide
          key={slide.id}
          slide={slide}
          aspectRatio={aspectRatio}
          selected={slide.id === selectedSlideId}
          onSelect={() => onSelect(slide.id)}
        />
      ))}
    </div>
  );
}
