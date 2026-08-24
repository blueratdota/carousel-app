import { useState } from 'react';
import { FRAMES } from '../frames/frames-v1.js';
import { useStore, frameById } from '../store.js';
import { DEFAULT_IMAGE_EDIT, clampZoom } from '../lib/imageEdit.js';
import { ACCEPTED_IMAGE_TYPES, readImageFile } from '../lib/imageUpload.js';

const CATEGORY_LABELS = {
  all: 'All',
  '1-photo': '1 Photo',
  '2-photo': '2 Photos',
  '3-photo': '3 Photos',
  '4-photo': '4+ Photos',
  panorama: 'Panorama (spans 2 slides)',
  text: 'Text',
};

function ImagePanel({ slide, slotId }) {
  const setImage = useStore((s) => s.setImage);
  const setImageEdit = useStore((s) => s.setImageEdit);
  const resetImageEdit = useStore((s) => s.resetImageEdit);
  const resetFrameOverride = useStore((s) => s.resetFrameOverride);
  const enterCropMode = useStore((s) => s.enterCropMode);
  const exitCropMode = useStore((s) => s.exitCropMode);
  const cropSlotId = useStore((s) => s.cropSlotId);
  const clearSlotSelection = useStore((s) => s.clearSlotSelection);

  const edit = slide.imageEdits?.[slotId] ?? DEFAULT_IMAGE_EDIT;
  const cropping = cropSlotId === slotId;
  const locked = !!frameById(slide.frameId).lockedFrame;
  const [processing, setProcessing] = useState(false);

  async function onReplace(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessing(true);
    try {
      const { url } = await readImageFile(file);
      setImage(slide.id, slotId, url);
    } catch (err) {
      window.alert(err.message);
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="mb-4 border-b border-neutral-200 pb-4">
      <div className="flex justify-between items-center mb-2">
        <h2 className="text-sm font-semibold">Photo</h2>
        <button className="text-xs text-neutral-400 hover:text-neutral-600" onClick={clearSlotSelection}>
          Deselect
        </button>
      </div>

      <div className="space-y-2">
        <label className="block text-xs px-2 py-1.5 border rounded cursor-pointer hover:bg-neutral-50 text-center">
          {processing ? 'Processing HEIC photo…' : 'Replace photo'}
          <input type="file" accept={ACCEPTED_IMAGE_TYPES} className="hidden" onChange={onReplace} disabled={processing} />
        </label>

        {!cropping && (
          <button
            className="w-full text-xs px-2 py-1.5 border rounded hover:bg-neutral-50"
            onClick={() => enterCropMode(slide.id, slotId)}
          >
            Edit crop
          </button>
        )}

        <button
          className="w-full text-xs px-2 py-1.5 border rounded hover:bg-neutral-50"
          onClick={() => resetImageEdit(slide.id, slotId)}
        >
          Restore original fit
        </button>

        {!locked && (
          <button
            className="w-full text-xs px-2 py-1.5 border rounded hover:bg-neutral-50"
            onClick={() => resetFrameOverride(slide.id, slotId)}
          >
            Reset frame size/position
          </button>
        )}
      </div>

      {cropping && (
        <div className="mt-3 pt-3 border-t border-dashed border-neutral-200 space-y-2">
          <div className="text-xs text-neutral-500">Crop mode — drag the photo, scroll or use the slider to zoom.</div>

          <div className="flex gap-1">
            {['fill', 'fit'].map((mode) => (
              <button
                key={mode}
                onClick={() => setImageEdit(slide.id, slotId, { fitMode: mode })}
                className={`flex-1 text-xs px-2 py-1 rounded border capitalize ${
                  (edit.fitMode ?? 'fill') === mode ? 'border-blue-500 bg-blue-50' : 'border-neutral-200 hover:bg-neutral-50'
                }`}
                title={mode === 'fill' ? 'Cover the frame, cropping excess' : 'Show the whole photo, letterboxed'}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-neutral-500 w-10">Zoom</span>
            <button
              className="text-xs w-6 h-6 border rounded"
              onClick={() => setImageEdit(slide.id, slotId, { zoom: clampZoom(edit.zoom - 0.1) })}
            >
              −
            </button>
            <input
              type="range"
              min="1"
              max="5"
              step="0.01"
              value={edit.zoom}
              onChange={(e) => setImageEdit(slide.id, slotId, { zoom: clampZoom(Number(e.target.value)) })}
              className="flex-1"
            />
            <button
              className="text-xs w-6 h-6 border rounded"
              onClick={() => setImageEdit(slide.id, slotId, { zoom: clampZoom(edit.zoom + 0.1) })}
            >
              +
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-neutral-500 w-10">Rotate</span>
            <input
              type="range"
              min="-180"
              max="180"
              step="1"
              value={edit.rotation}
              onChange={(e) => setImageEdit(slide.id, slotId, { rotation: Number(e.target.value) })}
              className="flex-1"
            />
            <span className="text-xs text-neutral-500 w-9 text-right">{edit.rotation}°</span>
          </div>

          <div className="flex gap-2">
            <button
              className="flex-1 text-xs px-2 py-1 border rounded hover:bg-neutral-50"
              onClick={() => resetImageEdit(slide.id, slotId)}
            >
              Reset
            </button>
            <button
              className="flex-1 text-xs px-2 py-1 border rounded hover:bg-neutral-50"
              onClick={() => exitCropMode(false)}
            >
              Cancel
            </button>
            <button
              className="flex-1 text-xs px-2 py-1 bg-blue-600 text-white rounded"
              onClick={() => exitCropMode(true)}
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function FramePicker({ slide }) {
  const setFrame = useStore((s) => s.setFrame);
  const selectedSlotId = useStore((s) => s.selectedSlotId);

  return (
    <div className="w-64 shrink-0 border-l border-neutral-200 overflow-y-auto p-3">
      {selectedSlotId && slide && <ImagePanel slide={slide} slotId={selectedSlotId} />}

      <h2 className="text-sm font-semibold mb-2">Frame</h2>
      <div className="space-y-3">
        {Object.entries(CATEGORY_LABELS)
          .filter(([key]) => key !== 'all')
          .map(([key, label]) => {
            const frames = FRAMES.filter((f) => f.category === key);
            if (!frames.length) return null;
            return (
              <div key={key}>
                <div className="text-xs uppercase text-neutral-400 mb-1">{label}</div>
                <div className="grid grid-cols-2 gap-1">
                  {frames.map((frame) => (
                    <button
                      key={frame.id}
                      onClick={() => setFrame(slide.id, frame.id)}
                      className={`text-xs px-2 py-1.5 rounded border text-left ${
                        slide.frameId === frame.id
                          ? 'border-blue-500 bg-blue-50'
                          : 'border-neutral-200 hover:bg-neutral-50'
                      }`}
                    >
                      {frame.name}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
}
