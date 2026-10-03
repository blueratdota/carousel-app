import { useEffect } from 'react';
import { CANVAS_ZOOM_STEP, frameById, useStore } from '../store.js';
import {
  clampFrameBox,
  clampZoom,
  effectiveSlotBox,
  slideImageSlots,
  slotLocked,
  DEFAULT_IMAGE_EDIT,
} from './imageEdit.js';
import { ARROWS, NUDGE, NUDGE_BIG, ZOOM_STEP, inTextField, keyCommand } from './shortcuts.js';

// One global keydown listener for the whole editor. Reads the store through
// getState() rather than subscribing, so it binds once and never restacks —
// and so every command sees the selection as it is at press time.
export default function useShortcuts() {
  useEffect(() => {
    function onKey(e) {
      if (inTextField(e.target)) return;
      const s = useStore.getState();
      // The preview dialog owns its own keys (arrows page, Esc closes).
      if (s.previewOpen) return;
      const cmd = keyCommand(e);
      if (!cmd) return;

      const slide = s.slides.find((sl) => sl.id === s.selectedSlideId);
      const frame = slide && frameById(slide.frameId);
      const slot =
        frame && slideImageSlots(frame, slide).find((sl) => sl.id === s.selectedSlotId);
      const bridge = s.bridges.find((b) => b.id === s.selectedBridgeId);

      switch (cmd) {
        case 'undo':
          s.undo();
          break;
        case 'redo':
          s.redo();
          break;
        case 'deselect':
          s.clearSlotSelection();
          break;
        case 'escape':
          s.cropSlotId ? s.exitCropMode(false) : s.clearSlotSelection();
          break;
        case 'commit':
          if (!s.cropSlotId) return;
          s.exitCropMode(true);
          break;
        case 'delete':
          // Photoshop's Delete removes the selected layer. For a layout slot the
          // nearest thing is the photo in it — the box itself is the layout's.
          // A pasted tile IS the user's, so once it is empty Delete takes the
          // tile too rather than becoming a no-op.
          if (bridge) s.deleteBridge(bridge.id);
          // A text box has no separate "content then tile" step — its words are
          // right there in the panel, so Delete removes the box itself.
          else if (slot?.kind === 'text') s.deleteSlot(slide.id, slot.id);
          else if (slot && slide.images[slot.id]) s.setImage(slide.id, slot.id, null);
          else if (slot?.extra) s.deleteSlot(slide.id, slot.id);
          else return;
          break;
        case 'copy-slot':
          if (!slot) return;
          s.copySlot(slide.id, slot.id);
          break;
        case 'paste-slot':
          if (!slide || !s.slotClipboard) return;
          s.pasteSlot(slide.id);
          break;
        case 'duplicate-slide':
          if (!slide) return;
          s.duplicateSlide(slide.id);
          break;
        case 'front':
        case 'back':
          if (!slot) return;
          s.moveSlotZ(slide.id, slot.id, cmd);
          break;
        case 'preview':
          s.openPreview();
          break;
        case 'view-zoom-in':
          s.zoomCanvasBy(CANVAS_ZOOM_STEP);
          break;
        case 'view-zoom-out':
          s.zoomCanvasBy(1 / CANVAS_ZOOM_STEP);
          break;
        case 'view-zoom-reset':
          s.setCanvasZoom(1);
          break;
        case 'add-text':
          if (!slide) return;
          s.addTextSlot(slide.id);
          break;
        case 'zoom-in':
        case 'zoom-out': {
          // cropSlotId also means "typing in a text box", where a photo zoom is
          // meaningless — guard on the slot's kind, not just on the mode.
          if (!s.cropSlotId || !slide || slot?.kind === 'text') return;
          const edit = slide.imageEdits?.[s.cropSlotId] ?? DEFAULT_IMAGE_EDIT;
          const dz = cmd === 'zoom-in' ? ZOOM_STEP : -ZOOM_STEP;
          s.setImageEdit(slide.id, s.cropSlotId, { zoom: clampZoom(edit.zoom + dz) });
          break;
        }
        case 'nudge': {
          const [sx, sy] = ARROWS[e.key];
          const step = e.shiftKey ? NUDGE_BIG : NUDGE;
          if (bridge) {
            s.updateBridge(bridge.id, { x: bridge.x + sx * step, y: bridge.y + sy * step });
          } else if (slot && !slotLocked(frame, slot)) {
            const box = effectiveSlotBox(slot, slide.imageEdits?.[slot.id]);
            const { x, y } = clampFrameBox({ ...box, x: box.x + sx * step, y: box.y + sy * step });
            s.setFrameOverride(slide.id, slot.id, { x, y });
          } else return;
          break;
        }
        default:
          return;
      }
      e.preventDefault();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
