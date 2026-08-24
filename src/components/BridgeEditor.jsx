import { useEffect, useRef, useState } from 'react';
import { ASPECT_RATIOS, frameById, useStore } from '../store.js';
import { SlideContent } from './Canvas.jsx';
import { exportBridgePair } from '../lib/exportBridge.js';
import { getStaticGuides, snapMove, snapResize } from '../lib/snapping.js';
import { computeImageRect, clampZoom } from '../lib/imageEdit.js';
import { ACCEPTED_IMAGE_TYPES, readImageFile } from '../lib/imageUpload.js';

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

// Final composited backgrounds for the two slides being bridged — includes
// each slide's OTHER bridge (e.g. Bridge A continuing into Slide 2 while
// Bridge B is being edited), but never the bridge currently being edited:
// that one is drawn separately as the interactive, unclipped overlay.
function SlidesRow({ leftSlide, rightSlide, slideWidth, leftInBridge, rightOutBridge, slideAspect }) {
  return (
    <>
      <div className="absolute inset-y-0 left-0 bg-white" style={{ width: slideWidth }}>
        <div className="relative w-full h-full">
          <SlideContent slide={leftSlide} leftBridge={leftInBridge} slideAspect={slideAspect} />
        </div>
      </div>
      <div className="absolute inset-y-0 bg-white" style={{ width: slideWidth, left: slideWidth }}>
        <div className="relative w-full h-full">
          <SlideContent slide={rightSlide} rightBridge={rightOutBridge} slideAspect={slideAspect} />
        </div>
      </div>
    </>
  );
}

// The bridge's frame (position/size/rotation/corner-radius/border/padding)
// rotates and moves as ONE whole prop — unlike regular slide photos, whose
// frame stays fixed while only the photo content rotates inside it. Zoom/pan
// (fill or fit) reframe the photo non-destructively within that frame.
function BridgeImage({ bridge, slideWidth, spreadHeight, slideAspect, interactive, panMode, onStart, onPanStart, naturalAspect, onImgLoad }) {
  if (!bridge.image) return null;
  const boxAspect = (bridge.w / bridge.h) * (slideAspect ?? slideWidth / spreadHeight);
  const { overflowX, overflowY } = naturalAspect
    ? computeImageRect(boxAspect, naturalAspect, bridge)
    : { overflowX: 0, overflowY: 0 };
  const tx = (bridge.panX ?? 0) * (overflowX / 2) * 100;
  const ty = (bridge.panY ?? 0) * (overflowY / 2) * 100;
  const boxWidthPx = bridge.w * slideWidth;
  const borderPx = (bridge.borderWidth ?? 0) * boxWidthPx;
  const paddingPx = (bridge.padding ?? 0) * boxWidthPx;
  const hasMat = borderPx > 0 || paddingPx > 0;

  return (
    <div
      onPointerDown={interactive && !panMode ? (e) => onStart(e, 'move') : undefined}
      className={`absolute ${interactive ? (panMode ? 'cursor-grab' : 'cursor-move') : ''}`}
      style={{
        left: bridge.x * slideWidth,
        top: bridge.y * spreadHeight,
        width: bridge.w * slideWidth,
        height: bridge.h * spreadHeight,
        transform: `rotate(${bridge.rotation}deg)`,
        borderRadius: `${bridge.cornerRadius ?? 0}%`,
        boxSizing: 'border-box',
        border: borderPx ? `${borderPx}px solid ${bridge.borderColor ?? '#ffffff'}` : undefined,
        padding: paddingPx || undefined,
        background: hasMat ? (bridge.borderColor ?? '#ffffff') : undefined,
        overflow: 'hidden',
      }}
    >
      <div
        className="relative w-full h-full overflow-hidden"
        style={{ borderRadius: hasMat ? `${bridge.cornerRadius ?? 0}%` : undefined }}
        onPointerDown={interactive && panMode ? onPanStart : undefined}
      >
        <img
          src={bridge.image}
          alt=""
          onLoad={onImgLoad}
          draggable={false}
          className={`absolute inset-0 w-full h-full pointer-events-none ${
            bridge.fitMode === 'fit' ? 'object-contain' : 'object-cover'
          }`}
          style={{ transform: `translate(${tx}%, ${ty}%) scale(${bridge.zoom ?? 1})` }}
        />
      </div>
      {interactive && !panMode && (
        <>
          <div
            onPointerDown={(e) => onStart(e, 'resize')}
            className="absolute -right-1.5 -bottom-1.5 w-3 h-3 bg-blue-500 rounded-full cursor-nwse-resize"
          />
          <div
            onPointerDown={(e) => onStart(e, 'rotate')}
            className="absolute left-1/2 -top-5 -translate-x-1/2 w-3 h-3 bg-blue-500 rounded-full cursor-grab"
          />
        </>
      )}
    </div>
  );
}

function SnapGuides({ guides, slideWidth, spreadHeight }) {
  return (
    <>
      {guides.map((g, i) =>
        g.axis === 'x' ? (
          <div
            key={i}
            className="absolute inset-y-0 pointer-events-none"
            style={{ left: g.at * slideWidth, width: 0, borderLeft: `1.5px solid ${GUIDE_COLOR[g.type]}` }}
          />
        ) : (
          <div
            key={i}
            className="absolute inset-x-0 pointer-events-none"
            style={{ top: g.at * spreadHeight, height: 0, borderTop: `1.5px solid ${GUIDE_COLOR[g.type]}` }}
          />
        ),
      )}
    </>
  );
}

function SwipePreview({ leftSlide, rightSlide, bridge, slideWidth, spreadHeight, leftInBridge, rightOutBridge, naturalAspect }) {
  const [swiped, setSwiped] = useState(false);
  return (
    <div className="flex flex-col items-center">
      <div className="relative overflow-hidden border border-neutral-300" style={{ width: slideWidth, height: spreadHeight }}>
        <div
          className="absolute inset-y-0 left-0 transition-transform duration-500 ease-out"
          style={{ width: slideWidth * 2, transform: `translateX(${swiped ? -slideWidth : 0}px)` }}
        >
          <SlidesRow
            leftSlide={leftSlide}
            rightSlide={rightSlide}
            slideWidth={slideWidth}
            leftInBridge={leftInBridge}
            rightOutBridge={rightOutBridge}
            slideAspect={slideWidth / spreadHeight}
          />
          <BridgeImage
            bridge={bridge}
            slideWidth={slideWidth}
            spreadHeight={spreadHeight}
            slideAspect={slideWidth / spreadHeight}
            naturalAspect={naturalAspect}
            interactive={false}
          />
        </div>
      </div>
      <button className="mt-2 text-xs px-2 py-1 border rounded" onClick={() => setSwiped((v) => !v)}>
        {swiped ? '← Swipe back to slide 1' : 'Swipe → to slide 2'}
      </button>
    </div>
  );
}

export default function BridgeEditor() {
  const editingBridgeId = useStore((s) => s.editingBridgeId);
  const bridges = useStore((s) => s.bridges);
  const slides = useStore((s) => s.slides);
  const aspectRatioId = useStore((s) => s.aspectRatio);
  const updateBridge = useStore((s) => s.updateBridge);
  const setBridgeImage = useStore((s) => s.setBridgeImage);
  const closeBridgeEditor = useStore((s) => s.closeBridgeEditor);
  const deleteBridge = useStore((s) => s.deleteBridge);
  const resetBridgeFrame = useStore((s) => s.resetBridgeFrame);
  const resetBridgeCrop = useStore((s) => s.resetBridgeCrop);
  const snappingEnabled = useStore((s) => s.snappingEnabled);

  const containerRef = useRef(null);
  const [preview, setPreview] = useState(false);
  const [activeGuides, setActiveGuides] = useState([]);
  const [panMode, setPanMode] = useState(false);
  const [naturalAspect, setNaturalAspect] = useState(null);
  const [processing, setProcessing] = useState(false);

  const bridge = bridges.find((b) => b.id === editingBridgeId);
  const aspectRatio = ASPECT_RATIOS.find((r) => r.id === aspectRatioId);
  const leftSlide = bridge && slides.find((s) => s.id === bridge.leftSlideId);
  const rightSlide = bridge && slides.find((s) => s.id === bridge.rightSlideId);

  const bridgeRef = useRef(bridge);
  bridgeRef.current = bridge;

  useEffect(() => setNaturalAspect(null), [bridge?.image]);
  useEffect(() => setPanMode(false), [bridge?.id]);

  // Non-passive so wheel-to-zoom doesn't also scroll the page. Re-binds
  // whenever the editor canvas (vs. the swipe preview) mounts/unmounts;
  // reads the live bridge via a ref so it doesn't need to rebind on every edit.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    function onWheel(e) {
      const b = bridgeRef.current;
      if (!b) return;
      e.preventDefault();
      const dz = -e.deltaY * 0.0015;
      updateBridge(b.id, { zoom: clampZoom((b.zoom ?? 1) + dz) });
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [preview, updateBridge]);

  if (!bridge || !leftSlide || !rightSlide) return null;

  // The OTHER bridges touching these two slides (never the one being edited),
  // so Slide N/N+1 render as their final composited output.
  const leftInBridge = bridges.find((b) => b.rightSlideId === leftSlide.id && b.id !== bridge.id);
  const rightOutBridge = bridges.find((b) => b.leftSlideId === rightSlide.id && b.id !== bridge.id);

  const spreadHeight = 520;
  const slideWidth = spreadHeight * (aspectRatio.w / aspectRatio.h);
  const spreadWidth = slideWidth * 2;
  const staticGuides = getStaticGuides(frameById(leftSlide.frameId), frameById(rightSlide.frameId));
  const thresholds = { x: SNAP_THRESHOLD_PX / slideWidth, y: SNAP_THRESHOLD_PX / spreadHeight };

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessing(true);
    try {
      const { url } = await readImageFile(file);
      setBridgeImage(bridge.id, url);
    } catch (err) {
      window.alert(err.message);
    } finally {
      setProcessing(false);
    }
  }

  function onBridgeImgLoad(e) {
    setNaturalAspect(e.target.naturalWidth / e.target.naturalHeight);
  }

  function startPanInteraction(e) {
    if (!naturalAspect) return;
    e.preventDefault();
    e.stopPropagation();
    const boxAspect = (bridge.w / bridge.h) * (slideWidth / spreadHeight);
    const frameWidthPx = bridge.w * slideWidth;
    const frameHeightPx = bridge.h * spreadHeight;
    const { overflowX, overflowY } = computeImageRect(boxAspect, naturalAspect, bridge);
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const start = { panX: bridge.panX ?? 0, panY: bridge.panY ?? 0 };

    function onMove(ev) {
      const dxFrac = (ev.clientX - startClientX) / frameWidthPx;
      const dyFrac = (ev.clientY - startClientY) / frameHeightPx;
      const panX = overflowX > 0 ? Math.max(-1, Math.min(1, start.panX + (2 * dxFrac) / overflowX)) : 0;
      const panY = overflowY > 0 ? Math.max(-1, Math.min(1, start.panY + (2 * dyFrac) / overflowY)) : 0;
      updateBridge(bridge.id, { panX, panY });
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startInteraction(e, mode) {
    e.preventDefault();
    e.stopPropagation();
    const rect = containerRef.current.getBoundingClientRect();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const start = { x: bridge.x, y: bridge.y, w: bridge.w, h: bridge.h };

    function onMove(ev) {
      const dx = ev.clientX - startClientX;
      const dy = ev.clientY - startClientY;
      const snapping = snappingEnabled && !ev.altKey;
      if (mode === 'move') {
        const raw = { x: start.x + dx / slideWidth, y: start.y + dy / spreadHeight, w: start.w, h: start.h };
        if (snapping) {
          const snapped = snapMove(raw, staticGuides, thresholds);
          updateBridge(bridge.id, { x: snapped.x, y: snapped.y });
          setActiveGuides(snapped.guides);
        } else {
          updateBridge(bridge.id, { x: raw.x, y: raw.y });
          setActiveGuides([]);
        }
      } else if (mode === 'resize') {
        if (bridge.lockAspectRatio) {
          const w = Math.max(0.1, start.w + dx / slideWidth);
          updateBridge(bridge.id, { w, h: w * (start.h / start.w) });
          setActiveGuides([]);
          return;
        }
        const raw = {
          x: start.x,
          y: start.y,
          w: Math.max(0.1, start.w + dx / slideWidth),
          h: Math.max(0.1, start.h + dy / spreadHeight),
        };
        if (snapping) {
          const snapped = snapResize(raw, staticGuides, thresholds);
          updateBridge(bridge.id, { w: Math.max(0.1, snapped.w), h: Math.max(0.1, snapped.h) });
          setActiveGuides(snapped.guides);
        } else {
          updateBridge(bridge.id, { w: raw.w, h: raw.h });
          setActiveGuides([]);
        }
      } else if (mode === 'rotate') {
        const cxPx = rect.left + (start.x + start.w / 2) * slideWidth;
        const cyPx = rect.top + (start.y + start.h / 2) * spreadHeight;
        const angle = Math.atan2(ev.clientY - cyPx, ev.clientX - cxPx) * (180 / Math.PI) + 90;
        updateBridge(bridge.id, { rotation: Math.round(angle) });
      }
    }
    function onUp() {
      setActiveGuides([]);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={closeBridgeEditor}>
      <div className="bg-white rounded shadow-xl p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-3 gap-4">
          <h2 className="text-sm font-semibold">Bridge photo — spans both slides</h2>
          <div className="flex gap-2">
            <label className="text-xs px-2 py-1 border rounded cursor-pointer hover:bg-neutral-50">
              {processing ? 'Processing HEIC photo…' : bridge.image ? 'Replace photo' : 'Add photo'}
              <input type="file" accept={ACCEPTED_IMAGE_TYPES} className="hidden" onChange={onFile} disabled={processing} />
            </label>
            <button className="text-xs px-2 py-1 border rounded hover:bg-neutral-50" onClick={() => setPreview((p) => !p)}>
              {preview ? 'Back to editor' : 'Preview swipe'}
            </button>
            {bridge.image && !preview && (
              <button
                onClick={() => setPanMode((p) => !p)}
                className={`text-xs px-2 py-1 rounded border ${
                  panMode ? 'border-blue-500 bg-blue-50' : 'border-neutral-200 hover:bg-neutral-50'
                }`}
              >
                {panMode ? 'Done panning' : 'Pan photo'}
              </button>
            )}
            <button
              className="text-xs px-2 py-1 border rounded text-red-600 hover:bg-red-50"
              onClick={() => {
                deleteBridge(bridge.id);
                closeBridgeEditor();
              }}
            >
              Remove bridge
            </button>
            <button className="text-xs px-2 py-1 border rounded hover:bg-neutral-50" onClick={closeBridgeEditor}>
              Close
            </button>
          </div>
        </div>

        {preview ? (
          <SwipePreview
            leftSlide={leftSlide}
            rightSlide={rightSlide}
            bridge={bridge}
            slideWidth={slideWidth}
            spreadHeight={spreadHeight}
            leftInBridge={leftInBridge}
            rightOutBridge={rightOutBridge}
            naturalAspect={naturalAspect}
          />
        ) : (
          <div ref={containerRef} className="relative select-none" style={{ width: spreadWidth, height: spreadHeight }}>
            {/* Final composited backgrounds — clipped to the spread, exactly like export. */}
            <div className="absolute inset-0 overflow-hidden bg-neutral-200">
              <SlidesRow
                leftSlide={leftSlide}
                rightSlide={rightSlide}
                slideWidth={slideWidth}
                leftInBridge={leftInBridge}
                rightOutBridge={rightOutBridge}
                slideAspect={slideWidth / spreadHeight}
              />
            </div>
            {/* Active bridge + its transform handles — never clipped, even when snapped flush to an edge or the seam. */}
            <BridgeImage
              bridge={bridge}
              slideWidth={slideWidth}
              spreadHeight={spreadHeight}
              slideAspect={slideWidth / spreadHeight}
              naturalAspect={naturalAspect}
              interactive
              panMode={panMode}
              onStart={startInteraction}
              onPanStart={startPanInteraction}
              onImgLoad={onBridgeImgLoad}
            />
            <div
              className="absolute inset-y-0 border-l-2 border-dashed border-red-500 pointer-events-none"
              style={{ left: slideWidth }}
            />
            <SnapGuides guides={activeGuides} slideWidth={slideWidth} spreadHeight={spreadHeight} />
          </div>
        )}

        {!preview && bridge.image && (
          <div className="mt-3 pt-3 border-t border-dashed border-neutral-200 space-y-2" style={{ width: spreadWidth }}>
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-xs text-neutral-500">Presets</span>
              <button
                className="text-xs px-2 py-1 rounded border border-neutral-200 hover:bg-neutral-50"
                onClick={() => updateBridge(bridge.id, { x: 0, y: 0, w: 2, h: 1, rotation: 0 })}
              >
                Full height
              </button>
              <button
                className="text-xs px-2 py-1 rounded border border-neutral-200 hover:bg-neutral-50"
                onClick={() => updateBridge(bridge.id, { x: 1 - bridge.w / 2, y: (1 - bridge.h) / 2 })}
              >
                Centered
              </button>
              <label className="flex items-center gap-1.5 text-xs text-neutral-600">
                <input
                  type="checkbox"
                  checked={!!bridge.lockAspectRatio}
                  onChange={(e) => updateBridge(bridge.id, { lockAspectRatio: e.target.checked })}
                />
                Lock aspect ratio
              </label>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex gap-1">
                {['fill', 'fit'].map((mode) => (
                  <button
                    key={mode}
                    onClick={() => updateBridge(bridge.id, { fitMode: mode })}
                    className={`text-xs px-2 py-1 rounded border capitalize ${
                      (bridge.fitMode ?? 'fill') === mode ? 'border-blue-500 bg-blue-50' : 'border-neutral-200 hover:bg-neutral-50'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-1.5 text-xs text-neutral-600">
                Zoom
                <input
                  type="range"
                  min="1"
                  max="5"
                  step="0.01"
                  value={bridge.zoom ?? 1}
                  onChange={(e) => updateBridge(bridge.id, { zoom: clampZoom(Number(e.target.value)) })}
                  className="w-28"
                />
              </label>
              <label className="flex items-center gap-1.5 text-xs text-neutral-600">
                Corners
                <input
                  type="range"
                  min="0"
                  max="50"
                  step="1"
                  value={bridge.cornerRadius ?? 0}
                  onChange={(e) => updateBridge(bridge.id, { cornerRadius: Number(e.target.value) })}
                  className="w-20"
                />
              </label>
              <label className="flex items-center gap-1.5 text-xs text-neutral-600">
                Border
                <input
                  type="range"
                  min="0"
                  max="0.08"
                  step="0.002"
                  value={bridge.borderWidth ?? 0}
                  onChange={(e) => updateBridge(bridge.id, { borderWidth: Number(e.target.value) })}
                  className="w-20"
                />
                <input
                  type="color"
                  value={bridge.borderColor ?? '#ffffff'}
                  onChange={(e) => updateBridge(bridge.id, { borderColor: e.target.value })}
                  className="w-6 h-6 p-0 border-none"
                />
              </label>
              <label className="flex items-center gap-1.5 text-xs text-neutral-600">
                Padding
                <input
                  type="range"
                  min="0"
                  max="0.1"
                  step="0.002"
                  value={bridge.padding ?? 0}
                  onChange={(e) => updateBridge(bridge.id, { padding: Number(e.target.value) })}
                  className="w-20"
                />
              </label>
            </div>
            <div className="flex gap-2">
              <button
                className="text-xs px-2 py-1 border rounded hover:bg-neutral-50"
                onClick={() => resetBridgeFrame(bridge.id)}
              >
                Reset frame
              </button>
              <button
                className="text-xs px-2 py-1 border rounded hover:bg-neutral-50"
                onClick={() => resetBridgeCrop(bridge.id)}
              >
                Reset crop
              </button>
            </div>
          </div>
        )}

        <div className="mt-3 flex justify-end">
          <button
            className="text-xs px-3 py-1.5 bg-blue-600 text-white rounded disabled:opacity-40"
            disabled={!bridge.image}
            onClick={() => exportBridgePair({ bridge, leftSlide, rightSlide, aspectRatio, frameById })}
          >
            Export both slides
          </button>
        </div>
      </div>
    </div>
  );
}
