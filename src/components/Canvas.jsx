import { useEffect, useRef, useState } from 'react';
import { useStore, frameById } from '../store.js';
import { computeImageRect, effectiveSlotBox, clampZoom, clampFrameBox, resizeFrameBox, slotInnerRect, slotLocked, stackedImageSlots, coverZoom, MIN_FRAME_SIZE, DEFAULT_IMAGE_EDIT } from '../lib/imageEdit.js';
import { startPointerDrag } from '../lib/pointerDrag.js';
import { getSlotGuides, getStaticGuides, snapMove, snapResize, snapResizeHandle } from '../lib/snapping.js';
import { ACCEPTED_IMAGE_TYPES, readImageFile } from '../lib/imageUpload.js';
import { presetTextStyle, textBoxDOMStyle } from '../lib/textBox.js';
import { Hand, ImagePlus, Loader2, RotateCw } from 'lucide-react';

const pct = (n) => `${n * 100}%`;

// Eight resize handles plus rotate, Canva-style. Corners (two letters) move
// both axes; an edge handle moves only its own, which is the "adjust x or y"
// control. Positions are the handle's anchor point on the box; each is then
// centred on that point with a -50%/-50% translate.
const HANDLES = [
  ['nw', 'left-0 top-0 cursor-nwse-resize'],
  ['n', 'left-1/2 top-0 cursor-ns-resize'],
  ['ne', 'left-full top-0 cursor-nesw-resize'],
  ['e', 'left-full top-1/2 cursor-ew-resize'],
  ['se', 'left-full top-full cursor-nwse-resize'],
  ['s', 'left-1/2 top-full cursor-ns-resize'],
  ['sw', 'left-0 top-full cursor-nesw-resize'],
  ['w', 'left-0 top-1/2 cursor-ew-resize'],
];

const handleShape = (h) =>
  h.length === 2 ? 'size-2.5' : h === 'n' || h === 's' ? 'w-3.5 h-1.5' : 'w-1.5 h-3.5';

// An edge handle is drawn 6px across. Miss it by two pixels and the press goes
// to whatever is underneath — for a bridge handle hanging over the next slide,
// that is the neighbouring PHOTO, which then selects itself and the bridge is
// gone. The `before:` halo keeps the 6px look but takes the press from ~8px
// out in every direction. Shared by the layer handles and the bridge handles:
// the two sets are the same control and drifted apart once already.
const HANDLE_CLASS =
  "absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-background border border-selection shadow-sm touch-none before:absolute before:-inset-2 before:content-['']";

const GRIP_CLASS =
  "absolute left-1/2 -translate-x-1/2 -translate-y-1/2 size-4 rounded-full bg-background border border-selection shadow-sm flex items-center justify-center cursor-grab touch-none before:absolute before:-inset-1.5 before:content-['']";

// Chrome paints above every photo rank (1..n) and the bridge overlay (n+1).
// The slot's own rank is added on, so when two boxes overlap the front photo's
// chrome is also in front and what you click matches what you see.
const CHROME_Z = 50;

// The box-transform drag every slot kind shares: move from anywhere on the
// chrome, resize from the eight handles, with snapping, Alt-to-suspend, and the
// clamp order that stops a west/north edge sliding once the box hits its
// minimum. A photo and a text box differ in what they CONTAIN, never in how
// their box moves — and a hand-copied second version of this is exactly the
// drift that the shared HANDLE_CLASS above exists to prevent.
function useFrameDrag({ slide, slot, frame, box, containerRef, enabled }) {
  const selectSlot = useStore((s) => s.selectSlot);
  const setFrameOverride = useStore((s) => s.setFrameOverride);
  const snappingEnabled = useStore((s) => s.snappingEnabled);
  const lockAspect = useStore((s) => s.lockAspect);
  const [dragging, setDragging] = useState(null); // null | 'move' | 'resize' | 'rotate' | 'pan'
  const [activeGuides, setActiveGuides] = useState([]);

  function startFrameDrag(e, mode) {
    if (!enabled) return;
    e.preventDefault();
    e.stopPropagation();
    selectSlot(slot.id);
    const rect = containerRef.current.getBoundingClientRect();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const start = { x: box.x, y: box.y, w: box.w, h: box.h };

    // Guides are gathered once per drag: the other layers can't move while this
    // one is being dragged, so recomputing them every pointermove would be pure
    // waste. Thresholds convert a pixel feel into this slide's fractional space.
    const guides = getSlotGuides(frame, slide, slot.id);
    const thresholds = { x: SNAP_THRESHOLD_PX / rect.width, y: SNAP_THRESHOLD_PX / rect.height };

    setDragging(mode === 'move' ? 'move' : 'resize');
    startPointerDrag(
      e,
      (ev) => {
        const dx = (ev.clientX - startClientX) / rect.width;
        const dy = (ev.clientY - startClientY) / rect.height;
        // Alt/Option suspends snapping mid-drag, matching the toolbar tooltip.
        const snapping = snappingEnabled && !ev.altKey;

        if (mode === 'move') {
          const raw = { x: start.x + dx, y: start.y + dy, w: start.w, h: start.h };
          const snapped = snapping ? snapMove(raw, guides, thresholds) : { ...raw, guides: [] };
          const { x, y } = clampFrameBox({ ...raw, x: snapped.x, y: snapped.y });
          setFrameOverride(slide.id, slot.id, { x, y });
          setActiveGuides(snapped.guides);
        } else {
          // All four keys: a west/north handle moves the origin as well as the
          // size. setFrameOverride merges, so passing them together is safe.
          const lock = lockAspect || ev.shiftKey;
          const next = resizeFrameBox(start, dx, dy, mode, lock);
          // A locked resize can't also snap: snapping moves one edge to a
          // guide, which is exactly the ratio the lock was asked to keep.
          const snapped =
            snapping && !lock ? snapResizeHandle(next, mode, guides, thresholds) : { ...next, guides: [] };
          setFrameOverride(slide.id, slot.id, clampFrameBox({
            x: snapped.x,
            y: snapped.y,
            w: Math.max(MIN_FRAME_SIZE, snapped.w),
            h: Math.max(MIN_FRAME_SIZE, snapped.h),
          }));
          setActiveGuides(snapped.guides);
        }
      },
      () => {
        setDragging(null);
        setActiveGuides([]);
      },
    );
  }

  return { dragging, setDragging, activeGuides, setActiveGuides, startFrameDrag };
}

// The eight handles as drawn on any slot's chrome.
function ResizeHandles({ onStart }) {
  return HANDLES.map(([h, pos]) => (
    <div key={h} onPointerDown={(e) => onStart(e, h)} className={`${HANDLE_CLASS} ${handleShape(h)} ${pos}`} />
  ));
}

// The temporary snap lines shown during a drag, in the slide's own 0-1 space.
function Guides({ guides }) {
  return guides.map((g, i) =>
    g.axis === 'x' ? (
      <div
        key={i}
        className="absolute inset-y-0 pointer-events-none"
        style={{ left: pct(g.at), width: 0, borderLeft: `1px solid ${GUIDE_COLOR[g.type]}`, zIndex: CHROME_Z + 20 }}
      />
    ) : (
      <div
        key={i}
        className="absolute inset-x-0 pointer-events-none"
        style={{ top: pct(g.at), height: 0, borderTop: `1px solid ${GUIDE_COLOR[g.type]}`, zIndex: CHROME_Z + 20 }}
      />
    ),
  );
}

// A regular slide photo. Renders as TWO absolutely-positioned siblings at the
// same box: the content (clipped, so the photo can never paint outside its
// box — that clip is what keeps the DOM identical to the canvas exporter) and
// the chrome (unclipped, so outlines and handles can paint outside it).
//
// They must stay siblings. Putting chrome inside the content is what made every
// selection ring invisible: Tailwind ring/outline paint OUTSIDE the border box,
// and the content's overflow-hidden clipped them to nothing.
//
// Chrome reads the same `box` const as the content, so the two can never
// compute different geometry — the one place editor/export parity could drift.
function ImageSlot({ slide, slot, frame, interactive, containerRef, slideAspect, locked, zIndex }) {
  const setImage = useStore((s) => s.setImage);
  const selectedSlotId = useStore((s) => s.selectedSlotId);
  const cropSlotId = useStore((s) => s.cropSlotId);
  const selectSlot = useStore((s) => s.selectSlot);
  const enterCropMode = useStore((s) => s.enterCropMode);
  const setFrameOverride = useStore((s) => s.setFrameOverride);
  const setImageEdit = useStore((s) => s.setImageEdit);
  const snappingEnabled = useStore((s) => s.snappingEnabled);
  const lockAspect = useStore((s) => s.lockAspect);

  const url = slide.images[slot.id];
  const edit = slide.imageEdits?.[slot.id] ?? DEFAULT_IMAGE_EDIT;
  const box = locked ? slot : effectiveSlotBox(slot, edit);
  // The photo lives in the mat's opening, not the whole card. Derived ONCE here
  // because four things below need it — the cover-zoom seed, the pan drag, the
  // rotate pivot and the render — and they must not disagree. slotInnerRect is
  // the identity when the slot has no mat, which is every preset but the
  // photo-over-photo ones.
  const boxAspect = (box.w / box.h) * slideAspect;
  const inner = slotInnerRect(boxAspect, slot.mat);
  const selected = interactive && selectedSlotId === slot.id;
  const cropping = interactive && cropSlotId === slot.id;
  const canTransformFrame = !locked;

  const naturalAspect = edit.naturalAspect;
  const { dragging, setDragging, activeGuides, startFrameDrag } = useFrameDrag({
    slide,
    slot,
    frame,
    box,
    containerRef,
    enabled: !cropping && canTransformFrame,
  });
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState(null);
  const editRef = useRef(edit);
  editRef.current = edit;
  const chromeRef = useRef(null);
  const fileRef = useRef(null);

  // Non-passive so wheel-to-zoom doesn't also scroll the page (React's
  // synthetic onWheel is passive by default and can't preventDefault reliably).
  // This lives on CHROME, not the content: chrome is a sibling that sits on top,
  // so a wheel event lands on it and would never bubble down to the photo.
  useEffect(() => {
    if (!cropping) return;
    const el = chromeRef.current;
    if (!el) return;
    function onWheel(e) {
      e.preventDefault();
      const dz = -e.deltaY * 0.0015;
      setImageEdit(slide.id, slot.id, { zoom: clampZoom(editRef.current.zoom + dz) });
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [cropping, slide.id, slot.id, setImageEdit]);

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessing(true);
    setError(null);
    try {
      const { url } = await readImageFile(file);
      setImage(slide.id, slot.id, url);
    } catch (err) {
      setError(err.message);
    } finally {
      setProcessing(false);
    }
  }

  // A new photo arrives FILLING its box, stored as fit + the cover zoom rather
  // than as fitMode 'fill'. Identical pixels either way, but it keeps `zoom`
  // meaning "magnification relative to the whole photo", so the readout shows
  // e.g. 188% and dragging the slider down to 100% walks smoothly back out to
  // the entire image. Only seeds an untouched edit, so it never overwrites a
  // reframe the user already made.
  function onImgLoad(e) {
    const imgAspect = e.target.naturalWidth / e.target.naturalHeight;
    const current = editRef.current;
    const untouched =
      current.zoom === 1 && current.panX === 0 && current.panY === 0 && (current.fitMode ?? 'fill') === 'fill';
    const patch = { naturalAspect: imgAspect };
    if (untouched) {
      patch.fitMode = 'fit';
      patch.zoom = clampZoom(coverZoom(inner.aspect, imgAspect));
    }
    if (untouched || current.naturalAspect !== imgAspect) setImageEdit(slide.id, slot.id, patch);
  }

  // Chrome only exists on the interactive slide, so these never need an
  // `interactive` guard. An empty layer opens the picker explicitly rather than
  // relying on a <label> — that implicit activation was firing on every stray
  // click, including on slides that weren't even selected.
  //
  // The FIRST click always just selects, empty or not: an empty layer is still
  // a box with a size and a position, and the file dialog used to open over it
  // before you could ever grab a handle. The picker is the second click (or the
  // panel's "Add photo").
  function onSlotClick(e) {
    e.stopPropagation(); // don't bubble to Slide's onClick, which resets selection
    if (!selected) return selectSlot(slot.id);
    if (!url) fileRef.current?.click();
  }

  function onDoubleClick(e) {
    if (!url) return;
    e.stopPropagation();
    enterCropMode(slide.id, slot.id);
  }

  // Rotation spins the PHOTO inside a box that stays put — the box itself never
  // tilts. That is the documented difference from a bridge, which rotates as one
  // whole prop; see drawBridge() vs. the photo loop in renderCarousel.js.
  function startRotateDrag(e) {
    if (!canTransformFrame) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = containerRef.current.getBoundingClientRect();
    // The opening's centre, not the card's — that is what the photo turns about
    // in both renderers, and with a chin the two are not the same point.
    const cx = rect.left + (box.x + (inner.x + inner.w / 2) * box.w) * rect.width;
    const cy = rect.top + (box.y + (inner.y + inner.h / 2) * box.h) * rect.height;

    setDragging('rotate');
    startPointerDrag(
      e,
      (ev) => {
        const angle = (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI - 90;
        setImageEdit(slide.id, slot.id, { rotation: Math.round(((angle + 540) % 360) - 180) });
      },
      () => setDragging(null),
    );
  }

  function startPanDrag(e) {
    if (!cropping || !naturalAspect) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = containerRef.current.getBoundingClientRect();
    // Scaled by the opening: a drag of N px across a matted card moves the photo
    // across the OPENING, which is smaller than the card. Measuring the card
    // instead would make panning over-sensitive by exactly the mat's fraction
    // while the export stayed correct.
    const frameWidthPx = rect.width * box.w * inner.w;
    const frameHeightPx = rect.height * box.h * inner.h;
    const { overflowX, overflowY } = computeImageRect(inner.aspect, naturalAspect, editRef.current);
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const start = { panX: editRef.current.panX, panY: editRef.current.panY };

    setDragging('pan');
    startPointerDrag(
      e,
      (ev) => {
        const dxFrac = (ev.clientX - startClientX) / frameWidthPx;
        const dyFrac = (ev.clientY - startClientY) / frameHeightPx;
        const panX = overflowX > 0 ? Math.max(-1, Math.min(1, start.panX + (2 * dxFrac) / overflowX)) : 0;
        const panY = overflowY > 0 ? Math.max(-1, Math.min(1, start.panY + (2 * dyFrac) / overflowY)) : 0;
        setImageEdit(slide.id, slot.id, { panX, panY });
      },
      () => setDragging(null),
    );
  }

  // The photo is positioned by computeImageRect — the SAME call the exporter
  // makes — and the parent's overflow-hidden does the cropping, exactly as the
  // canvas clip does. That is the whole point of the shared formula: the rect is
  // a fraction of the box, so it multiplies by CSS % here and by export pixels
  // there.
  //
  // It used to use object-fit plus `translate(tx%) scale(zoom)` instead, which
  // silently disagreed with the exporter. object-fit crops to a BOX-SIZED
  // element, so the element can only be shifted by (zoom-1)/2 before background
  // shows through — but the pan applied overflow/2, which is larger at every
  // zoom. Panning therefore slid the photo off its own box and exposed the slide
  // behind it, while the export showed a correctly covered box.
  const rect = naturalAspect ? computeImageRect(inner.aspect, naturalAspect, edit) : null;

  const boxStyle = { left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h) };
  // Fractions of the OUTER box, so each axis resolves against the right
  // dimension natively. Deliberately NOT CSS padding: an absolutely-positioned
  // child resolves `inset` against its containing block's PADDING box, so the
  // rotation wrapper's `inset-0` below would ignore the mat entirely and the
  // photo would paint straight over it. That class of mistake is why the
  // bridge's mat does not match its own export.
  const innerStyle = {
    left: pct(inner.x),
    top: pct(inner.y),
    width: pct(inner.w),
    height: pct(inner.h),
  };

  // The exporter fills the slide white and draws nothing for an empty box, so a
  // grey fill behind a letterboxed photo would show grey here and white in the
  // export. Grey stays only as the "drop a photo here" affordance; once there is
  // a photo, the dashed outline carries the boundary instead.
  const content = (
    <div
      className="absolute overflow-hidden"
      style={{ ...boxStyle, zIndex, background: slot.mat ? slot.mat.color ?? '#ffffff' : undefined }}
    >
      <input ref={fileRef} type="file" accept={ACCEPTED_IMAGE_TYPES} className="hidden" onChange={onFile} disabled={processing} />
      {/* The opening. Unmatted this is the whole box, so the markup below is
          unchanged for every other preset. `bg-muted` lives here rather than on
          the card, or an empty matted card would read as one grey rectangle
          instead of a card with an empty photo in it. */}
      <div
        className={`absolute overflow-hidden flex items-center justify-center ${url ? '' : 'bg-muted'}`}
        style={innerStyle}
      >
      {processing ? (
        <span className="flex items-center gap-2 px-2 text-center text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Converting HEIC…
        </span>
      ) : url ? (
        // Rotation lives on a box-sized wrapper so it pivots about the BOX
        // centre, which is the order the exporter uses: clip to the box, rotate,
        // then draw. Putting it on the image would pivot about the image centre
        // and diverge as soon as the photo is panned.
        <div className="absolute inset-0" style={{ transform: `rotate(${edit.rotation}deg)` }}>
          <img
            src={url}
            alt=""
            onLoad={onImgLoad}
            draggable={false}
            // max-w-none is load-bearing: Tailwind's preflight sets
            // `img { max-width: 100% }`, which would clamp any rect wider than
            // the box — i.e. every cover crop — back to the box width.
            className="absolute max-w-none pointer-events-none"
            style={
              rect
                ? { left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h) }
                : // Until onLoad gives us the aspect ratio there is no rect yet;
                  // cover is the closest single-frame approximation.
                  { inset: 0, width: '100%', height: '100%', objectFit: 'cover' }
            }
          />
        </div>
      ) : (
        <span className="flex flex-col items-center gap-1 px-2 text-center text-sm text-muted-foreground">
          <ImagePlus className="size-6" />
          {selected ? 'Click again to add photo' : 'Add photo'}
          {error && <span className="text-xs text-destructive">{error}</span>}
        </span>
      )}
      </div>
    </div>
  );

  if (!interactive) return content;

  // outline-* rather than ring-*: both paint now that chrome is unclipped, but
  // only outline can be dashed.
  const outline = dragging
    ? `outline-[3px] outline-solid shadow-[0_0_0_9999px_rgba(0,0,0,0.06)] ${
        dragging === 'pan' ? 'outline-amber-500' : 'outline-selection'
      }`
    : cropping
      ? 'outline-2 outline-dashed outline-amber-500 shadow-[0_0_0_9999px_rgba(0,0,0,0.18)]'
      : selected
        ? 'outline-2 outline-solid outline-selection'
        : 'outline-1 outline-dashed outline-neutral-400/60 hover:outline-2 hover:outline-solid hover:outline-neutral-600';

  const cursor = cropping
    ? dragging === 'pan'
      ? 'cursor-grabbing'
      : 'cursor-grab'
    : !url
      ? 'cursor-pointer'
      : dragging === 'move'
        ? 'cursor-grabbing'
        : selected && canTransformFrame
          ? 'cursor-grab'
          : 'cursor-pointer';

  const badge = cropping
    ? dragging === 'pan'
      ? 'Panning photo'
      : 'Reframe · drag to pan · scroll to zoom'
    : dragging === 'resize'
      ? `${Math.round(box.w * 100)}% × ${Math.round(box.h * 100)}%`
      : dragging === 'move'
        ? 'Moving layer'
        : dragging === 'rotate'
          ? `${edit.rotation}°`
          : null;

  const chrome = (
    <div
      ref={chromeRef}
      className={`absolute touch-none transition-[outline] ${outline} ${cursor}`}
      style={{ ...boxStyle, zIndex: CHROME_Z + zIndex }}
      onClick={onSlotClick}
      onDoubleClick={onDoubleClick}
      onPointerDown={
        cropping
          ? startPanDrag
          : selected && canTransformFrame
            ? (e) => startFrameDrag(e, 'move')
            : undefined
      }
    >
      {badge && (
        <div
          className={`absolute left-1 top-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-white pointer-events-none whitespace-nowrap ${
            cropping ? 'bg-amber-500' : 'bg-selection'
          }`}
        >
          {badge}
        </div>
      )}

      {/* Rule-of-thirds, the standard cue that you are composing inside a fixed box. */}
      {cropping && (
        <>
          <div className="absolute inset-y-0 border-x border-amber-400/50 pointer-events-none" style={{ left: '33.333%', right: '33.333%' }} />
          <div className="absolute inset-x-0 border-y border-amber-400/50 pointer-events-none" style={{ top: '33.333%', bottom: '33.333%' }} />
        </>
      )}

      {selected && !cropping && canTransformFrame && (
        <>
          <ResizeHandles onStart={startFrameDrag} />
          <div
            onPointerDown={startRotateDrag}
            title="Rotate the photo inside this layer"
            className={GRIP_CLASS}
            style={{ top: 'calc(100% + 18px)' }}
          >
            <RotateCw className="size-2.5 text-selection" />
          </div>
        </>
      )}
    </div>
  );

  return (
    <>
      {content}
      {chrome}
      <Guides guides={activeGuides} />
    </>
  );
}

// A user-added text box. Same two-sibling contract as ImageSlot — clipped
// content, unclipped chrome — and the same box-drag hook, so it moves, resizes,
// snaps, nudges and stacks exactly as a photo does.
//
// Select vs. edit mirrors the photo model: the first click selects and shows
// handles, a double click starts typing. "Editing" reuses cropSlotId rather
// than adding a parallel field — it already means "this slot's CONTENT is being
// edited", and selectSlot/selectSlide/selectBridge/clearSlotSelection/
// deleteSlot/setFrame all clear it already. A second field would have to be
// wired into all six, and missing one is how crop mode used to leak across
// slots.
function TextBoxSlot({ slide, slot, frame, interactive, containerRef, zIndex }) {
  const selectedSlotId = useStore((s) => s.selectedSlotId);
  const cropSlotId = useStore((s) => s.cropSlotId);
  const selectSlot = useStore((s) => s.selectSlot);
  const enterCropMode = useStore((s) => s.enterCropMode);
  const exitCropMode = useStore((s) => s.exitCropMode);
  const setText = useStore((s) => s.setText);

  const edit = slide.imageEdits?.[slot.id] ?? DEFAULT_IMAGE_EDIT;
  const box = effectiveSlotBox(slot, edit);
  const selected = interactive && selectedSlotId === slot.id;
  const editing = interactive && cropSlotId === slot.id;
  const value = slide.texts?.[slot.id] ?? '';

  const { dragging, activeGuides, startFrameDrag } = useFrameDrag({
    slide,
    slot,
    frame,
    box,
    containerRef,
    enabled: !editing,
  });

  const boxStyle = { left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h) };
  // One style object for the div and the textarea, straight from textBox.js —
  // the same module the exporter reads — so the text cannot shift when you
  // start typing, nor differ from the rendered PNG.
  const textStyles = textBoxDOMStyle(slot);

  const content = (
    <div className="absolute overflow-hidden" style={{ ...boxStyle, zIndex }}>
      {editing ? (
        <textarea
          autoFocus
          className="absolute inset-0 w-full h-full resize-none outline-none border-0 bg-transparent"
          style={{ ...textStyles, background: 'transparent' }}
          placeholder="Type something"
          value={value}
          onChange={(e) => setText(slide.id, slot.id, e.target.value)}
          // Escape has to be handled here: the global listener bails on
          // anything focused in a textarea (so typing keeps the browser's own
          // keys), which would otherwise leave no way out of editing. It
          // commits rather than cancels — the words are already in the store,
          // so reverting only the box geometry would be a strange half-undo.
          // Enter is deliberately NOT intercepted; it types a newline.
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            exitCropMode(true);
          }}
        />
      ) : (
        <div className="absolute inset-0 whitespace-pre-wrap wrap-break-word" style={textStyles}>
          {value || (interactive ? <span className="opacity-40">Double-click to edit</span> : '')}
        </div>
      )}
    </div>
  );

  if (!interactive) return content;

  const outline = dragging
    ? 'outline-[3px] outline-solid outline-selection shadow-[0_0_0_9999px_rgba(0,0,0,0.06)]'
    : editing
      ? 'outline-2 outline-dashed outline-amber-500'
      : selected
        ? 'outline-2 outline-solid outline-selection'
        : 'outline-1 outline-dashed outline-neutral-400/60 hover:outline-2 hover:outline-solid hover:outline-neutral-600';

  const badge =
    dragging === 'resize'
      ? `${Math.round(box.w * 100)}% × ${Math.round(box.h * 100)}%`
      : dragging === 'move'
        ? 'Moving text'
        : editing
          ? 'Editing text · Esc when done'
          : null;

  const chrome = (
    <div
      className={`absolute touch-none transition-[outline] ${outline} ${
        editing ? 'pointer-events-none' : dragging === 'move' ? 'cursor-grabbing' : selected ? 'cursor-grab' : 'cursor-pointer'
      }`}
      style={{ ...boxStyle, zIndex: CHROME_Z + zIndex }}
      // Without stopping the CLICK, the one that follows the press reaches
      // Slide's onClick -> selectSlide -> "clear every selection", and the box
      // you just grabbed is deselected on release.
      onClick={(e) => {
        e.stopPropagation();
        if (!selected) selectSlot(slot.id);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        enterCropMode(slide.id, slot.id);
      }}
      onPointerDown={selected && !editing ? (e) => startFrameDrag(e, 'move') : undefined}
    >
      {badge && (
        <div
          className={`absolute left-1 top-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-white pointer-events-none whitespace-nowrap ${
            editing ? 'bg-amber-500' : 'bg-selection'
          }`}
        >
          {badge}
        </div>
      )}
      {selected && !editing && <ResizeHandles onStart={startFrameDrag} />}
    </div>
  );

  return (
    <>
      {content}
      {chrome}
      <Guides guides={activeGuides} />
    </>
  );
}

// A caption slot belonging to the LAYOUT (the Polaroid chin, Cover title,
// Quote). Fixed where the preset put it — it exists to fill a specific hole in
// the design — but it now takes its styling from presetTextStyle and so
// rasterizes through the same drawTextBox the exporter uses for text boxes.
function TextSlot({ slide, slot }) {
  const setText = useStore((s) => s.setText);
  const value = slide.texts[slot.id] ?? '';

  return (
    <textarea
      className="absolute resize-none outline-none border-0 placeholder:text-muted-foreground"
      style={{
        left: pct(slot.x),
        top: pct(slot.y),
        width: pct(slot.w),
        height: pct(slot.h),
        ...textBoxDOMStyle(presetTextStyle(slot)),
      }}
      placeholder="Add text"
      value={value}
      onChange={(e) => setText(slide.id, slot.id, e.target.value)}
    />
  );
}

// The portion of a bridge photo belonging to THIS slide, localized to the
// slide's own 0-1 space (x may run negative or past 1 — the slide's
// overflow-hidden clips it to exactly what export would crop).
//
// This mirrors drawBridge() in renderCarousel.js: border and padding form a
// "mat" around a fill/fit-cropped photo, the whole prop rotates together
// (unlike a regular photo, where the box stays put and only the content
// spins), and zoom/pan reframe the photo inside the mat. The old version drew a
// bare object-cover <img> and ignored all of that, so a bridge with a border or
// any zoom looked nothing like the exported file.
function BridgeProp({ bridge, x, slideAspect, zIndex, onPointerDown, selected, interactive }) {
  // Kept local rather than in the store: it is derived from the image itself,
  // and a bridge renders twice (once per slide it touches), so each copy can
  // just measure it.
  const updateBridge = useStore((s) => s.updateBridge);
  const naturalAspect = bridge.naturalAspect ?? null;

  if (!bridge.image) return null;
  const { y, w, h } = bridge;
  const boxAspect = (w / h) * slideAspect;
  const rect = naturalAspect ? computeImageRect(boxAspect, naturalAspect, bridge) : null;

  // Border and padding are fractions of ONE SLIDE's width, exactly as the
  // exporter treats them, so they scale with the slide rather than the box.
  const borderPct = ((bridge.borderWidth ?? 0) / w) * 100;
  const paddingPct = ((bridge.padding ?? 0) / w) * 100;
  const hasMat = borderPct > 0 || paddingPct > 0;

  return (
    <div
      onPointerDown={onPointerDown}
      className={`absolute ${interactive ? 'cursor-move' : 'pointer-events-none'} ${
        selected ? 'outline-2 outline-solid outline-selection' : ''
      }`}
      style={{
        left: pct(x),
        top: pct(y),
        width: pct(w),
        height: pct(h),
        transform: `rotate(${bridge.rotation ?? 0}deg)`,
        borderRadius: `${bridge.cornerRadius ?? 0}%`,
        boxSizing: 'border-box',
        border: borderPct ? `${borderPct}% solid ${bridge.borderColor ?? '#ffffff'}` : undefined,
        padding: paddingPct ? `${paddingPct}%` : undefined,
        background: hasMat ? (bridge.borderColor ?? '#ffffff') : undefined,
        overflow: 'hidden',
        zIndex,
      }}
    >
      <div
        className="relative w-full h-full overflow-hidden"
        style={{ borderRadius: hasMat ? `${bridge.cornerRadius ?? 0}%` : undefined }}
      >
        {/* Positioned by computeImageRect, same as a slide photo and same as
            drawBridge() — see the note in ImageSlot for why object-fit plus a
            translate cannot agree with the exporter. */}
        <img
          src={bridge.image}
          alt=""
          draggable={false}
          onLoad={(e) => {
            const a = e.target.naturalWidth / e.target.naturalHeight;
            // Rendered once per slide the bridge touches, so guard the write.
            if (bridge.naturalAspect !== a) updateBridge(bridge.id, { naturalAspect: a });
          }}
          className="absolute max-w-none pointer-events-none"
          style={
            rect
              ? { left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h) }
              : { inset: 0, width: '100%', height: '100%', objectFit: 'cover' }
          }
        />
      </div>
    </div>
  );
}

export function SlideContent({ slide, leftBridge, rightBridge, interactive = false, containerRef, slideAspect = 1 }) {
  const frame = frameById(slide.frameId);
  const selectedBridgeId = useStore((s) => s.selectedBridgeId);
  const selectBridge = useStore((s) => s.selectBridge);
  // Same ordering the exporter uses, turned into CSS ranks 1..n. Bridges sit
  // above all of them because renderCarousel always draws bridges last.
  const stacked = stackedImageSlots(frame, slide);
  const rankOf = new Map(stacked.map((slot, i) => [slot.id, i + 1]));
  const bridgeZ = stacked.length + 1;
  return (
    <>
      {/* `stacked` rather than frame.images: it is the one list that includes
          the tiles pasted onto this slide, and the exporter walks the same one. */}
      {stacked.map((slot) =>
        slot.kind === 'text' ? (
          <TextBoxSlot
            key={slot.id}
            slide={slide}
            slot={slot}
            frame={frame}
            interactive={interactive}
            containerRef={containerRef}
            zIndex={rankOf.get(slot.id)}
          />
        ) : (
          <ImageSlot
            key={slot.id}
            slide={slide}
            slot={slot}
            frame={frame}
            interactive={interactive}
            containerRef={containerRef}
            slideAspect={slideAspect}
            locked={slotLocked(frame, slot)}
            zIndex={rankOf.get(slot.id)}
          />
        ),
      )}
      {frame.text.map((slot) => (
        <TextSlot key={slot.id} slide={slide} slot={slot} />
      ))}
      {leftBridge && (
        <BridgeProp
          bridge={leftBridge}
          x={leftBridge.x - 1}
          slideAspect={slideAspect}
          zIndex={bridgeZ}
          interactive={interactive}
          selected={interactive && selectedBridgeId === leftBridge.id}
          onPointerDown={interactive ? (e) => { e.stopPropagation(); selectBridge(leftBridge.id); } : undefined}
        />
      )}
      {rightBridge && (
        <BridgeProp
          bridge={rightBridge}
          x={rightBridge.x}
          slideAspect={slideAspect}
          zIndex={bridgeZ}
          interactive={interactive}
          selected={interactive && selectedBridgeId === rightBridge.id}
          onPointerDown={interactive ? (e) => { e.stopPropagation(); selectBridge(rightBridge.id); } : undefined}
        />
      )}
    </>
  );
}

const SNAP_THRESHOLD_PX = 8;

const GUIDE_COLOR = {
  edge: '#171717',
  seam: '#f59e0b',
  center: '#3b82f6',
  grid: '#14b8a6',
  frame: '#a855f7',
  'frame-center': '#a855f7',
  'equal-spacing': '#22c55e',
};

// Selection chrome for a bridge, living on the canvas instead of in a modal.
// Positioned against the LEFT slide's box, and unclipped, so it reaches across
// the seam into the next slide — the bridge's coordinate space already measures
// x in slide-widths (0 = left edge, 1 = seam, 2 = right slide's right edge), so
// a plain percentage offset lands exactly on the spread.
function BridgeChrome({ bridge, slideRef, slideAspect }) {
  const updateBridge = useStore((s) => s.updateBridge);
  const snappingEnabled = useStore((s) => s.snappingEnabled);
  const lockAspect = useStore((s) => s.lockAspect);
  const slides = useStore((s) => s.slides);
  const [guides, setGuides] = useState([]);
  const [dragging, setDragging] = useState(null);

  const leftSlide = slides.find((sl) => sl.id === bridge.leftSlideId);
  const rightSlide = slides.find((sl) => sl.id === bridge.rightSlideId);
  const staticGuides =
    leftSlide && rightSlide
      ? getStaticGuides(frameById(leftSlide.frameId), frameById(rightSlide.frameId))
      : [];

  function start(e, mode) {
    e.preventDefault();
    e.stopPropagation();
    const rect = slideRef.current.getBoundingClientRect();
    const slideW = rect.width;
    const slideH = rect.height;
    const thresholds = { x: SNAP_THRESHOLD_PX / slideW, y: SNAP_THRESHOLD_PX / slideH };
    const startX = e.clientX;
    const startY = e.clientY;
    const startBox = { x: bridge.x, y: bridge.y, w: bridge.w, h: bridge.h };

    setDragging(mode);
    startPointerDrag(
      e,
      (ev) => {
        const dx = (ev.clientX - startX) / slideW;
        const dy = (ev.clientY - startY) / slideH;
        // Alt/Option suspends snapping mid-drag, same as it always has.
        const snapping = snappingEnabled && !ev.altKey;

        if (mode === 'move') {
          const raw = { ...startBox, x: startBox.x + dx, y: startBox.y + dy };
          const next = snapping ? snapMove(raw, staticGuides, thresholds) : { ...raw, guides: [] };
          updateBridge(bridge.id, { x: next.x, y: next.y });
          setGuides(next.guides ?? []);
        } else if (mode === 'rotate') {
          const cx = rect.left + (startBox.x + startBox.w / 2) * slideW;
          const cy = rect.top + (startBox.y + startBox.h / 2) * slideH;
          const angle = (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI + 90;
          updateBridge(bridge.id, { rotation: Math.round(angle) });
        } else {
          // Reuse the layer resize helper: the handle semantics (pin the
          // opposite edge, clamp the size) are identical, only the minimum and
          // the coordinate range differ.
          const lock = bridge.lockAspectRatio || lockAspect || ev.shiftKey;
          const box = resizeFrameBox(startBox, dx, dy, mode, lock);
          if (lock) {
            updateBridge(bridge.id, { x: box.x, y: box.y, w: box.w, h: box.h });
            setGuides([]);
            return;
          }
          const next = snapping ? snapResize(box, staticGuides, thresholds) : { ...box, guides: [] };
          updateBridge(bridge.id, {
            x: box.x,
            y: box.y,
            w: Math.max(0.1, next.w),
            h: Math.max(0.1, next.h),
          });
          setGuides(next.guides ?? []);
        }
      },
      () => {
        setDragging(null);
        setGuides([]);
      },
    );
  }

  function startPan(e) {
    e.preventDefault();
    e.stopPropagation();
    const rect = slideRef.current.getBoundingClientRect();
    const boxAspect = (bridge.w / bridge.h) * slideAspect;
    const { overflowX, overflowY } = computeImageRect(boxAspect, boxAspect, bridge);
    const wPx = bridge.w * rect.width;
    const hPx = bridge.h * rect.height;
    const startX = e.clientX;
    const startY = e.clientY;
    const startPanX = bridge.panX ?? 0;
    const startPanY = bridge.panY ?? 0;

    setDragging('pan');
    startPointerDrag(
      e,
      (ev) => {
        const dxF = (ev.clientX - startX) / wPx;
        const dyF = (ev.clientY - startY) / hPx;
        updateBridge(bridge.id, {
          panX: overflowX > 0 ? Math.max(-1, Math.min(1, startPanX + (2 * dxF) / overflowX)) : 0,
          panY: overflowY > 0 ? Math.max(-1, Math.min(1, startPanY + (2 * dyF) / overflowY)) : 0,
        });
      },
      () => setDragging(null),
    );
  }

  const outsideBottom = bridge.y + bridge.h > 0.94;

  return (
    <>
      {/* Guides are drawn in the same spread space, so they line up across the
          seam exactly as they did in the modal. */}
      {guides.map((g, i) =>
        g.axis === 'x' ? (
          <div
            key={i}
            className="absolute pointer-events-none z-60"
            style={{ left: pct(g.at), top: '-5%', height: '110%', width: 0, borderLeft: `1.5px solid ${GUIDE_COLOR[g.type]}` }}
          />
        ) : (
          <div
            key={i}
            className="absolute pointer-events-none z-60"
            style={{ top: pct(g.at), left: '-100%', width: '300%', height: 0, borderTop: `1.5px solid ${GUIDE_COLOR[g.type]}` }}
          />
        ),
      )}

      <div
        className={`absolute touch-none cursor-move ${
          dragging ? 'outline-[3px] outline-solid outline-selection' : 'outline-2 outline-solid outline-selection'
        }`}
        style={{
          left: pct(bridge.x),
          top: pct(bridge.y),
          width: pct(bridge.w),
          height: pct(bridge.h),
          transform: `rotate(${bridge.rotation ?? 0}deg)`,
          zIndex: 55,
        }}
        onPointerDown={(e) => start(e, 'move')}
        // Without this the click that follows every press bubbles to Slide's
        // onClick -> selectSlide -> "clear every selection", so even a
        // successful grab of a handle deselected the bridge on release. The
        // layer chrome has always stopped it in onSlotClick; this is the same
        // guard for the bridge.
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute left-1 top-1 rounded bg-selection px-1.5 py-0.5 text-[10px] font-medium text-white pointer-events-none whitespace-nowrap">
          {dragging === 'pan'
            ? 'Panning photo'
            : dragging === 'rotate'
              ? `${bridge.rotation ?? 0}°`
              : 'Bridge · drag across the seam'}
        </div>

        {HANDLES.map(([h, pos]) => (
          <div
            key={h}
            onPointerDown={(e) => start(e, h)}
            className={`${HANDLE_CLASS} ${handleShape(h)} ${pos}`}
          />
        ))}

        <div
          onPointerDown={startPan}
          title="Drag the photo inside the bridge"
          className={GRIP_CLASS}
          style={{ top: outsideBottom ? 'calc(100% - 18px)' : 'calc(100% + 18px)' }}
        >
          <Hand className="size-2.5 text-selection" />
        </div>
        <div
          onPointerDown={(e) => start(e, 'rotate')}
          title="Rotate the whole bridge"
          className={GRIP_CLASS}
          style={{ top: outsideBottom ? 'calc(100% - 18px)' : 'calc(100% + 18px)', marginLeft: 26 }}
        >
          <RotateCw className="size-2.5 text-selection" />
        </div>
      </div>
    </>
  );
}

function Slide({ slide, aspectRatio, selected, onSelect }) {
  const ratio = aspectRatio.w / aspectRatio.h;
  const zoom = useStore((s) => s.canvasZoom);
  const bridges = useStore((s) => s.bridges);
  const selectedBridgeId = useStore((s) => s.selectedBridgeId);
  const leftBridge = bridges.find((b) => b.rightSlideId === slide.id);
  const rightBridge = bridges.find((b) => b.leftSlideId === slide.id);
  const frameRef = useRef(null);
  const slideBoxRef = useRef(null);

  return (
    // No horizontal padding: adjacent slides butt together into one continuous
    // filmstrip, so the seam a bridge spans is a real edge you can drag across
    // rather than something only the old modal could show. py-8 keeps vertical
    // room for the rotate grip.
    <div className="h-full shrink-0 snap-center flex items-center justify-center py-8" onClick={onSelect}>
      <div
        ref={slideBoxRef}
        className={`relative bg-white shadow-lg ${selected ? 'ring-2 ring-primary' : ''}`}
        // Zoom scales the slide's drawn size, nothing else: every drag reads
        // this box with getBoundingClientRect, so the fractional geometry (and
        // therefore the export) is unaffected by how big it is on screen. Past
        // 100% the slide is allowed to outgrow the viewport and the canvas
        // scroller takes over in both axes.
        style={{
          aspectRatio: ratio,
          height: `${zoom * 100}%`,
          maxHeight: `${zoom * 80}vh`,
          maxWidth: zoom > 1 ? 'none' : '100%',
          // Makes this box the query container text sizes against, so a text
          // box's `cqw` font size tracks the slide at any zoom or viewport with
          // no measuring and no resize listener — the DOM equivalent of the
          // exporter's `fontSize * slideW`. Safe here because the slide's width
          // comes from its height and aspect-ratio, never from its contents.
          // ponytail: if containment ever fights the aspect-ratio box, fall back
          // to the measured getBoundingClientRect this file already takes.
          containerType: 'inline-size',
        }}
      >
        {/* `isolate`: the photo z-index ranks are meant to be local to this
            slide. overflow-hidden is not a stacking context, so without this
            they leak to the root and compete with every other slide's ranks —
            and with anything else on the page that uses a z-index. */}
        <div ref={frameRef} className="absolute inset-0 overflow-hidden select-none isolate">
          <SlideContent
            slide={slide}
            leftBridge={leftBridge}
            rightBridge={rightBridge}
            interactive={selected}
            containerRef={frameRef}
            slideAspect={ratio}
          />
        </div>

        {/* Drawn by the LEFT slide of the pair and deliberately OUTSIDE
            frameRef, so it is not clipped at the slide edge and can reach
            across the seam into the next slide. The bridge's own coordinates
            already use "1 = one slide width", so a plain % offset against this
            slide box lands exactly right on the spread. */}
        {rightBridge && selectedBridgeId === rightBridge.id && (
          <BridgeChrome bridge={rightBridge} slideRef={slideBoxRef} slideAspect={ratio} />
        )}
      </div>
    </div>
  );
}

export default function Canvas({ slides, selectedSlideId, aspectRatio, onSelect }) {
  return (
    // Padding lives on the scroller, not on each slide: per-slide padding would
    // reopen the gap BETWEEN slides and break the continuous filmstrip a bridge
    // spans. Here it only insets the two ends of the strip, so the first slide
    // isn't jammed against the slide list and the last isn't against the
    // properties panel.
    <div className="flex-1 flex items-center gap-0 bg-muted/40 overflow-x-auto snap-x snap-mandatory px-8">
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
