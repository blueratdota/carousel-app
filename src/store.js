import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { FRAMES } from './frames/frames-v1.js';
import { captureLayout, decodeLayout } from './frames/customLayouts.js';
import { DEFAULT_IMAGE_EDIT, clampFrameBox, effectiveSlotBox, slideImageSlots } from './lib/imageEdit.js';
import { DEFAULT_TEXT_STYLE } from './lib/textBox.js';
import { stripPhotoData, listTemplates, saveTemplate, deleteTemplate } from './lib/templates.js';
import { EXPORT_SLIDE_WIDTH } from './lib/renderCarousel.js';

const STORAGE_KEY = 'carousel-app-project';

// Editor zoom range. Rounded to whole percents so the readout never shows
// 99.99999% after a few steps.
export const MIN_CANVAS_ZOOM = 0.25;
export const MAX_CANVAS_ZOOM = 4;
export const CANVAS_ZOOM_STEP = 1.25;
const clampCanvasZoom = (z) =>
  Math.round(Math.max(MIN_CANVAS_ZOOM, Math.min(MAX_CANVAS_ZOOM, z)) * 100) / 100;

// How far a pasted tile lands from the one it was copied from, as a fraction
// of the slide — enough to see it is a second tile, close enough to still be
// where you meant to put it.
const PASTE_OFFSET = 0.03;

export const ASPECT_RATIOS = [
  { id: '4:5', label: 'Portrait 4:5', w: 4, h: 5 },
  { id: '3:4', label: 'Portrait 3:4', w: 3, h: 4 },
  { id: '1:1', label: 'Square 1:1', w: 1, h: 1 },
  { id: '9:16', label: 'Story/Reel 9:16', w: 9, h: 16 },
];

let nextId = 1;
const makeId = () => `slide-${nextId++}`;

// After rehydrating a saved project, new ids must continue past whatever was
// restored, or a freshly-created slide/bridge could collide with one loaded
// from storage.
function bumpNextIdPast(slides, bridges) {
  let max = 0;
  for (const { id } of [...slides, ...bridges]) {
    const n = Number(String(id).replace('slide-', ''));
    if (Number.isFinite(n)) max = Math.max(max, n);
  }
  nextId = Math.max(nextId, max + 1);
}

function blankSlide(frameId) {
  return { id: makeId(), frameId, images: {}, texts: {}, imageEdits: {}, extraSlots: [] };
}

// Pasted tiles are per-slide, so their ids only have to be unique within one
// slide — but they must never shadow a layout slot id ('left', 'topRight'…),
// which is what the `extra-` prefix buys. Scanning for the first free number
// rather than keeping a counter keeps this correct across undo and template
// loads, where slots arrive from a previous session.
function nextExtraSlotId(slide) {
  const taken = new Set((slide.extraSlots ?? []).map((sl) => sl.id));
  let n = 1;
  while (taken.has(`extra-${n}`)) n++;
  return `extra-${n}`;
}

function initialState() {
  return {
    aspectRatio: ASPECT_RATIOS[0].id,
    slides: [blankSlide(FRAMES[0].id)],
    selectedSlideId: null,
    bridges: [],
    snappingEnabled: true,
    // "Constrain proportions": resize handles keep the layer's (or bridge's)
    // shape. An editor mode like snappingEnabled, not document data, so it is
    // deliberately outside docOf() and never lands in undo history.
    lockAspect: false,
    canvasZoom: 1,
    projectName: '',
    exportFormat: 'png',
    // Export resolution: the width of one slide in pixels, height follows from
    // the aspect ratio. Output-only, like exportFormat — never in docOf(), so
    // changing it is not an undo step.
    exportWidth: EXPORT_SLIDE_WIDTH,
  };
}

// Loading a template must not reuse its saved ids verbatim — they came from
// a different session and could collide with (or get bumped past by) the
// live project's own ids. Bridges reference their slides by id, so the old
// id -> new id mapping has to carry through consistently.
function remapIds(slides, bridges) {
  const idMap = new Map();
  const newSlides = slides.map((sl) => {
    const id = makeId();
    idMap.set(sl.id, id);
    return { ...sl, id };
  });
  const newBridges = bridges.map((b) => ({
    ...b,
    id: makeId(),
    leftSlideId: idMap.get(b.leftSlideId),
    rightSlideId: idMap.get(b.rightSlideId),
  }));
  return { slides: newSlides, bridges: newBridges };
}


// --- Undo/redo ---------------------------------------------------------------
//
// History holds snapshots of the DOCUMENT only: slides, bridges, aspect ratio.
// Zustand updates immutably, so a snapshot is just an array of references —
// unchanged slides, and the photo data-URL strings themselves, are shared, not
// copied. That is what makes it affordable to keep 50 of them in memory, and
// what lets undo bring back a photo that a layout change wiped: the old slide
// object (with its images) is still referenced by the snapshot.
const HISTORY_LIMIT = 50;

// A drag fires dozens of updates a second and undoing into the middle of one is
// useless, so changes are coalesced: the first change of a burst is the state
// worth remembering, and the burst ends once nothing has changed for this long.
// ponytail: time-based, so two DELIBERATE actions closer together than this
// merge into one undo step. Kept short enough that only machine-speed bursts
// (drag moves, ~16ms apart) collapse. Switch to explicit begin/end transactions
// driven from the drag handlers if the merging ever bites.
const COALESCE_MS = 180;

const docOf = (s) => ({ slides: s.slides, bridges: s.bridges, aspectRatio: s.aspectRatio });
const sameDoc = (a, b) =>
  a.slides === b.slides && a.bridges === b.bridges && a.aspectRatio === b.aspectRatio;

let restoring = false;
let pendingSnapshot = null;
let coalesceTimer = null;
let prevDoc = null;
// Reassigned once the store exists; undo() calls it so a change still inside
// the coalesce window isn't silently dropped.
let flushHistory = () => {};

// A snapshot can contain slides or slots that no longer exist, so never restore
// a selection from one — just make sure the surviving selection is still valid.
function safeSelection(restored, s) {
  return {
    selectedSlideId: restored.slides.some((sl) => sl.id === s.selectedSlideId)
      ? s.selectedSlideId
      : null,
    selectedSlotId: null,
    cropSlotId: null,
    cropSnapshot: null,
    selectedBridgeId: null,
  };
}

export const useStore = create(
  persist(
    (set, get) => ({
  ...initialState(),
  selectedBridgeId: null,
  previewOpen: false,
  // Saved layouts are a LIBRARY, not the document: deliberately outside
  // initialState() so "Clear project" does not throw them away, and outside
  // docOf() so saving one is not an undo step.
  customFrames: [],
  selectedSlotId: null,
  cropSlotId: null,
  cropSnapshot: null,
  // Copied tile, held outside the document on purpose: it is not part of what
  // you are editing, so it must not land in undo history or in storage.
  slotClipboard: null,
  past: [],
  future: [],

  undo: () => {
    flushHistory();
    restoring = true;
    set((s) => {
      if (!s.past.length) return s;
      const previous = s.past[s.past.length - 1];
      return {
        ...previous,
        past: s.past.slice(0, -1),
        future: [docOf(s), ...s.future].slice(0, HISTORY_LIMIT),
        ...safeSelection(previous, s),
      };
    });
    restoring = false;
  },

  redo: () => {
    restoring = true;
    set((s) => {
      if (!s.future.length) return s;
      const next = s.future[0];
      return {
        ...next,
        past: [...s.past, docOf(s)].slice(-HISTORY_LIMIT),
        future: s.future.slice(1),
        ...safeSelection(next, s),
      };
    });
    restoring = false;
  },

  setAspectRatio: (aspectRatio) => set({ aspectRatio }),
  setProjectName: (projectName) => set({ projectName }),
  setExportFormat: (exportFormat) => set({ exportFormat }),
  setExportWidth: (exportWidth) => set({ exportWidth }),

  // Editor view zoom, not a document property: how big the slides are drawn in
  // the canvas, nothing to do with export pixels.
  setCanvasZoom: (z) => set({ canvasZoom: clampCanvasZoom(z) }),
  zoomCanvasBy: (factor) => set((s) => ({ canvasZoom: clampCanvasZoom(s.canvasZoom * factor) })),

  // "Clear": wipes the project back to a single blank slide. Storage is
  // overwritten automatically on the next persisted write (any set() call).
  resetProject: () =>
    set({
      ...initialState(),
      // past/future deliberately omitted: clearing the project is the single
      // most destructive action here, so it had better stay undoable.
      selectedBridgeId: null,
      previewOpen: false,
      selectedSlotId: null,
      cropSlotId: null,
      cropSnapshot: null,
    }),

  toggleSnapping: () => set((s) => ({ snappingEnabled: !s.snappingEnabled })),
  toggleLockAspect: () => set((s) => ({ lockAspect: !s.lockAspect })),

  openPreview: () => set({ previewOpen: true }),
  closePreview: () => set({ previewOpen: false }),

  // `afterId` inserts directly after that slide — the layout picker adds next
  // to the slide you are looking at rather than at the far end of the strip.
  // Omitted, it appends. Selection moves to the new slide and, like
  // selectSlide, drops any slot/bridge selection pointing at the old one.
  addSlide: (frameId = FRAMES[0].id, afterId = null) =>
    set((s) => {
      const slide = blankSlide(frameId);
      const idx = afterId ? s.slides.findIndex((sl) => sl.id === afterId) : -1;
      const slides = [...s.slides];
      slides.splice(idx === -1 ? slides.length : idx + 1, 0, slide);
      return {
        slides,
        selectedSlideId: slide.id,
        selectedSlotId: null,
        cropSlotId: null,
        cropSnapshot: null,
        selectedBridgeId: null,
      };
    }),

  duplicateSlide: (id) =>
    set((s) => {
      const idx = s.slides.findIndex((sl) => sl.id === id);
      if (idx === -1) return s;
      const copy = { ...s.slides[idx], id: makeId() };
      const slides = [...s.slides];
      slides.splice(idx + 1, 0, copy);
      return { slides, selectedSlideId: copy.id };
    }),

  deleteSlide: (id) =>
    set((s) => {
      const slides = s.slides.filter((sl) => sl.id !== id);
      const selectedSlideId = s.selectedSlideId === id ? null : s.selectedSlideId;
      const bridges = s.bridges.filter((b) => b.leftSlideId !== id && b.rightSlideId !== id);
      return {
        slides: slides.length ? slides : [blankSlide(FRAMES[0].id)],
        selectedSlideId,
        bridges,
      };
    }),

  moveSlide: (id, dir) =>
    set((s) => {
      const idx = s.slides.findIndex((sl) => sl.id === id);
      const target = idx + dir;
      if (idx === -1 || target < 0 || target >= s.slides.length) return s;
      const slides = [...s.slides];
      [slides[idx], slides[target]] = [slides[target], slides[idx]];
      return { slides };
    }),

  selectSlide: (id) =>
    set({ selectedSlideId: id, selectedSlotId: null, cropSlotId: null, cropSnapshot: null, selectedBridgeId: null }),

  setFrame: (slideId, frameId) =>
    set((s) => ({
      slides: s.slides.map((sl) =>
        sl.id === slideId
          ? { ...sl, frameId, images: {}, texts: {}, imageEdits: {}, extraSlots: [] }
          : sl,
      ),
    })),

  // Replacing a photo resets its zoom/pan (a new image's "good" crop is
  // unrelated to the old one's) but keeps any frame resize/move override.
  setImage: (slideId, slotId, dataUrl) =>
    set((s) => ({
      slides: s.slides.map((sl) =>
        sl.id === slideId
          ? {
              ...sl,
              images: { ...sl.images, [slotId]: dataUrl },
              imageEdits: {
                ...sl.imageEdits,
                [slotId]: {
                  ...DEFAULT_IMAGE_EDIT,
                  frameOverride: sl.imageEdits?.[slotId]?.frameOverride ?? null,
                  zIndex: sl.imageEdits?.[slotId]?.zIndex ?? 0,
                },
              },
            }
          : sl,
      ),
    })),

  // Photo frame selection (single click) vs. crop mode (double click / "Edit
  // crop"). Selecting a different slot, or a different slide, always exits
  // crop mode first.
  selectSlot: (slotId) => set({ selectedSlotId: slotId, cropSlotId: null, cropSnapshot: null, selectedBridgeId: null }),
  clearSlotSelection: () => set({ selectedSlotId: null, cropSlotId: null, cropSnapshot: null, selectedBridgeId: null }),

  enterCropMode: (slideId, slotId) =>
    set((s) => {
      const slide = s.slides.find((sl) => sl.id === slideId);
      const edit = slide?.imageEdits?.[slotId] ?? DEFAULT_IMAGE_EDIT;
      return {
        selectedSlotId: slotId,
        cropSlotId: slotId,
        selectedBridgeId: null,
        cropSnapshot: { slideId, slotId, edit: { ...edit } },
      };
    }),

  // commit=false (Cancel / Escape) restores the zoom/pan/frame captured when
  // crop mode was entered, discarding whatever changed during this session.
  exitCropMode: (commit = true) =>
    set((s) => {
      if (!commit && s.cropSnapshot) {
        const { slideId, slotId, edit } = s.cropSnapshot;
        return {
          cropSlotId: null,
          cropSnapshot: null,
          slides: s.slides.map((sl) =>
            sl.id === slideId ? { ...sl, imageEdits: { ...sl.imageEdits, [slotId]: edit } } : sl,
          ),
        };
      }
      return { cropSlotId: null, cropSnapshot: null };
    }),

  setImageEdit: (slideId, slotId, patch) =>
    set((s) => ({
      slides: s.slides.map((sl) =>
        sl.id === slideId
          ? {
              ...sl,
              imageEdits: {
                ...sl.imageEdits,
                [slotId]: { ...DEFAULT_IMAGE_EDIT, ...sl.imageEdits?.[slotId], ...patch },
              },
            }
          : sl,
      ),
    })),

  // "Restore original fit": back to plain cover (zoom 1, no pan). Frame size
  // untouched — this only undoes the image transform, not the frame transform.
  resetImageEdit: (slideId, slotId) =>
    set((s) => ({
      slides: s.slides.map((sl) =>
        sl.id === slideId
          ? {
              ...sl,
              imageEdits: {
                ...sl.imageEdits,
                [slotId]: { ...DEFAULT_IMAGE_EDIT, frameOverride: sl.imageEdits?.[slotId]?.frameOverride ?? null },
              },
            }
          : sl,
      ),
    })),

  setFrameOverride: (slideId, slotId, patch) =>
    set((s) => ({
      slides: s.slides.map((sl) => {
        if (sl.id !== slideId) return sl;
        const current = sl.imageEdits?.[slotId] ?? DEFAULT_IMAGE_EDIT;
        return {
          ...sl,
          imageEdits: { ...sl.imageEdits, [slotId]: { ...current, frameOverride: { ...current.frameOverride, ...patch } } },
        };
      }),
    })),

  // The escape hatch for a mis-dragged frame: drop the move/resize override and
  // fall back to the layout's own box. Leaves the photo's zoom/pan/stacking
  // alone — frame transform and image transform stay independent.
  resetFrameOverride: (slideId, slotId) =>
    set((s) => ({
      slides: s.slides.map((sl) => {
        if (sl.id !== slideId) return sl;
        const current = sl.imageEdits?.[slotId] ?? DEFAULT_IMAGE_EDIT;
        return {
          ...sl,
          imageEdits: { ...sl.imageEdits, [slotId]: { ...current, frameOverride: null } },
        };
      }),
    })),

  // Photo stacking within a slide: "front" parks the slot above every sibling,
  // "back" below every sibling. Two actions rather than one-step forward/
  // backward because any order is still reachable by repeating them, and
  // max+1 / min-1 needs no renumbering pass to stay correct.
  moveSlotZ: (slideId, slotId, to) =>
    set((s) => ({
      slides: s.slides.map((sl) => {
        if (sl.id !== slideId) return sl;
        const zs = slideImageSlots(frameById(sl.frameId), sl).map(
          (slot) => sl.imageEdits?.[slot.id]?.zIndex ?? 0,
        );
        const zIndex = to === 'front' ? Math.max(...zs) + 1 : Math.min(...zs) - 1;
        const current = sl.imageEdits?.[slotId] ?? DEFAULT_IMAGE_EDIT;
        return { ...sl, imageEdits: { ...sl.imageEdits, [slotId]: { ...current, zIndex } } };
      }),
    })),

  // --- Copy/paste a photo tile ------------------------------------------------
  //
  // A layout is a starting point. Copying a tile captures its box as currently
  // drawn (layout box + any move/resize override, flattened) along with its
  // photo and crop; pasting makes a new slot on the target slide from that.
  // The pasted slot carries its box directly rather than as a frameOverride,
  // so it is self-describing and a later drag overrides it the same way a
  // layout slot's would.
  copySlot: (slideId, slotId) =>
    set((s) => {
      const slide = s.slides.find((sl) => sl.id === slideId);
      const frame = frameById(slide?.frameId);
      const slot = slide && slideImageSlots(frame, slide).find((sl) => sl.id === slotId);
      if (!slot) return s;
      const edit = slide.imageEdits?.[slotId] ?? DEFAULT_IMAGE_EDIT;
      const { x, y, w, h } = effectiveSlotBox(slot, edit);
      return {
        slotClipboard: {
          box: { x, y, w, h },
          // The source slot rides along whole so a text box keeps its kind and
          // all eight style fields without this having to know what they are.
          slot,
          fit: slot.fit ?? 'cover',
          image: slide.images?.[slotId] ?? null,
          text: slide.texts?.[slotId] ?? '',
          // frameOverride is baked into `box` above, so it must not ride along
          // as well or it would be applied twice.
          edit: { ...edit, frameOverride: null, zIndex: 0 },
        },
      };
    }),

  pasteSlot: (slideId) =>
    set((s) => {
      const clip = s.slotClipboard;
      if (!clip) return s;
      const slide = s.slides.find((sl) => sl.id === slideId);
      if (!slide) return s;
      const id = nextExtraSlotId(slide);
      // Offset so the copy is visibly a second tile rather than sitting exactly
      // on the original, and clamped so it cannot land off-slide.
      const box = clampFrameBox({ ...clip.box, x: clip.box.x + PASTE_OFFSET, y: clip.box.y + PASTE_OFFSET });
      // Everything the source slot carried except its identity and its old box,
      // which the two lines below replace. For a photo tile that is nothing; for
      // a text box it is `kind` plus the whole style.
      const { id: _id, x: _x, y: _y, w: _w, h: _h, ...carried } = clip.slot ?? {};
      return {
        slides: s.slides.map((sl) =>
          sl.id !== slideId
            ? sl
            : {
                ...sl,
                extraSlots: [...(sl.extraSlots ?? []), { ...carried, id, ...box, fit: clip.fit, extra: true }],
                images: { ...sl.images, [id]: clip.image },
                texts: { ...sl.texts, [id]: clip.text ?? '' },
                imageEdits: { ...sl.imageEdits, [id]: { ...clip.edit } },
              },
        ),
        selectedSlotId: id,
        cropSlotId: null,
        cropSnapshot: null,
        selectedBridgeId: null,
      };
    }),

  // Only a pasted tile can be deleted — a layout slot belongs to the layout,
  // and removing it would mean the preset no longer describes the slide.
  deleteSlot: (slideId, slotId) =>
    set((s) => ({
      slides: s.slides.map((sl) => {
        if (sl.id !== slideId || !(sl.extraSlots ?? []).some((x) => x.id === slotId)) return sl;
        const { [slotId]: _img, ...images } = sl.images ?? {};
        const { [slotId]: _edit, ...imageEdits } = sl.imageEdits ?? {};
        const { [slotId]: _text, ...texts } = sl.texts ?? {};
        return { ...sl, extraSlots: sl.extraSlots.filter((x) => x.id !== slotId), images, texts, imageEdits };
      }),
      selectedSlotId: s.selectedSlotId === slotId ? null : s.selectedSlotId,
      cropSlotId: s.cropSlotId === slotId ? null : s.cropSlotId,
      cropSnapshot: s.cropSlotId === slotId ? null : s.cropSnapshot,
    })),

  // --- Custom layouts ---------------------------------------------------------
  //
  // Flattens a slide into a reusable preset. It becomes an ordinary frame, so
  // it shows up in the picker and applies through setFrame like any built-in.
  saveCustomLayout: (slideId, name) =>
    set((s) => {
      const slide = s.slides.find((sl) => sl.id === slideId);
      if (!slide) return s;
      const layout = captureLayout(frameById(slide.frameId), slide, name);
      return { customFrames: [...s.customFrames, layout] };
    }),

  // Throws on a bad code so the dialog can show why. Callers must catch.
  importCustomLayout: (code) => {
    const layout = decodeLayout(code);
    set((s) => ({ customFrames: [...s.customFrames, layout] }));
    return layout;
  },

  // Slides that used this layout fall back to FRAMES[0] through frameById,
  // the same way an unknown id always has.
  deleteCustomLayout: (id) =>
    set((s) => ({ customFrames: s.customFrames.filter((f) => f.id !== id) })),

  setText: (slideId, slotId, value) =>
    set((s) => ({
      slides: s.slides.map((sl) =>
        sl.id === slideId ? { ...sl, texts: { ...sl.texts, [slotId]: value } } : sl,
      ),
    })),

  // --- Text boxes -------------------------------------------------------------
  //
  // A text box is an extraSlot like a pasted photo tile, marked `kind: 'text'`
  // and carrying its own style. That single decision is what gives it
  // selection, drag/resize, snapping, arrow-nudge, stacking, deletion, undo and
  // persistence with no new code — every one of those already routes through
  // slideImageSlots. Its string lives in slide.texts[id], the same map the
  // layout's own caption slots use.
  addTextSlot: (slideId) =>
    set((s) => {
      const slide = s.slides.find((sl) => sl.id === slideId);
      if (!slide) return s;
      const id = nextExtraSlotId(slide);
      const zs = slideImageSlots(frameById(slide.frameId), slide).map(
        (slot) => slide.imageEdits?.[slot.id]?.zIndex ?? 0,
      );
      // A new box lands in front of everything: it is what the user is about to
      // type into, so it must not appear underneath a photo.
      const edit = { ...DEFAULT_IMAGE_EDIT, zIndex: zs.length ? Math.max(...zs) + 1 : 0 };
      return {
        slides: s.slides.map((sl) =>
          sl.id !== slideId
            ? sl
            : {
                ...sl,
                extraSlots: [
                  ...(sl.extraSlots ?? []),
                  { id, x: 0.1, y: 0.4, w: 0.8, h: 0.2, extra: true, kind: 'text', ...DEFAULT_TEXT_STYLE },
                ],
                texts: { ...sl.texts, [id]: '' },
                imageEdits: { ...sl.imageEdits, [id]: edit },
              },
        ),
        selectedSlideId: slideId,
        selectedSlotId: id,
        // Open it for typing immediately — adding a text box and then having to
        // double-click it to type would be a pointless second step.
        cropSlotId: id,
        cropSnapshot: edit,
        selectedBridgeId: null,
      };
    }),

  // One generic patch over a text box's style, mirroring updateBridge. Eight
  // controls would otherwise mean eight setters doing the same three lines.
  updateTextSlot: (slideId, slotId, patch) =>
    set((s) => ({
      slides: s.slides.map((sl) =>
        sl.id !== slideId
          ? sl
          : {
              ...sl,
              extraSlots: (sl.extraSlots ?? []).map((slot) =>
                slot.id === slotId ? { ...slot, ...patch } : slot,
              ),
            },
      ),
    })),

  // Bridges: one photo shared by two adjacent slides, positioned in a
  // combined-spread coordinate space where x/y/w/h/rotation are fractions
  // of ONE slide's width/height (spread width = 2 units, height = 1 unit),
  // so the boundary between the slides always sits at x = 1.
  addOrOpenBridge: (leftSlideId, rightSlideId) =>
    set((s) => {
      let bridge = s.bridges.find(
        (b) => b.leftSlideId === leftSlideId && b.rightSlideId === rightSlideId,
      );
      let bridges = s.bridges;
      if (!bridge) {
        bridge = {
          id: makeId(),
          leftSlideId,
          rightSlideId,
          image: null,
          // frame (independent of regular slide frames)
          x: 0.6,
          y: 0.15,
          w: 0.8,
          h: 0.7,
          rotation: 0,
          cornerRadius: 0,
          borderWidth: 0,
          borderColor: '#ffffff',
          padding: 0,
          zIndex: 0,
          lockAspectRatio: false,
          // image transform (crop) — reuses the same fill/fit + zoom/pan
          // math as regular slot photos, non-destructively (source image
          // untouched, this only says where/how to draw it)
          zoom: 1,
          panX: 0,
          panY: 0,
          fitMode: 'fill',
        };
        bridges = [...s.bridges, bridge];
      }
      return { bridges, selectedBridgeId: bridge.id, selectedSlotId: null, cropSlotId: null, cropSnapshot: null };
    }),

  // A bridge and a photo layer are alternative selections — picking one always
  // drops the other, so the properties panel never has to guess what it is
  // showing.
  selectBridge: (id) =>
    set({ selectedBridgeId: id, selectedSlotId: null, cropSlotId: null, cropSnapshot: null }),

  setBridgeImage: (id, dataUrl) =>
    set((s) => ({
      bridges: s.bridges.map((b) =>
        b.id === id ? { ...b, image: dataUrl, zoom: 1, panX: 0, panY: 0, fitMode: 'fill' } : b,
      ),
    })),

  updateBridge: (id, patch) =>
    set((s) => ({ bridges: s.bridges.map((b) => (b.id === id ? { ...b, ...patch } : b)) })),

  // "Reset the frame": position/size/rotation back to the default box.
  resetBridgeFrame: (id) =>
    set((s) => ({
      bridges: s.bridges.map((b) => (b.id === id ? { ...b, x: 0.6, y: 0.15, w: 0.8, h: 0.7, rotation: 0 } : b)),
    })),

  // "Reset the crop": image transform back to plain fill, untouched — frame
  // geometry and style (border/padding/radius) are left alone.
  resetBridgeCrop: (id) =>
    set((s) => ({
      bridges: s.bridges.map((b) => (b.id === id ? { ...b, zoom: 1, panX: 0, panY: 0, fitMode: 'fill' } : b)),
    })),

  deleteBridge: (id) =>
    set((s) => ({
      bridges: s.bridges.filter((b) => b.id !== id),
      selectedBridgeId: s.selectedBridgeId === id ? null : s.selectedBridgeId,
    })),

  // Templates: the current frame/layout setup (no photos), saved under a
  // name so it can be reused later or in another project.
  saveAsTemplate: (name) => {
    const { aspectRatio, slides, bridges } = get();
    return saveTemplate(name, stripPhotoData({ aspectRatio, slides, bridges }));
  },
  listTemplates: () => listTemplates(),
  deleteTemplate: (id) => deleteTemplate(id),
  loadTemplate: (id) =>
    set(() => {
      const template = listTemplates().find((t) => t.id === id);
      if (!template) return {};
      const { slides, bridges } = remapIds(template.data.slides, template.data.bridges);
      return {
        aspectRatio: template.data.aspectRatio,
        slides,
        bridges,
        selectedSlideId: null,
        selectedSlotId: null,
        cropSlotId: null,
        cropSnapshot: null,
        selectedBridgeId: null,
      };
    }),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      // Photos are intentionally NOT persisted — only the frame/layout setup
      // (which frame each slide uses, frame overrides, captions, bridge
      // geometry/style). Refreshing restores your layout with empty photo
      // slots, ready to re-upload into, instead of ever storing image data.
      partialize: (s) => ({
        ...stripPhotoData({ aspectRatio: s.aspectRatio, slides: s.slides, bridges: s.bridges }),
        selectedSlideId: s.selectedSlideId,
        snappingEnabled: s.snappingEnabled,
        lockAspect: s.lockAspect,
        canvasZoom: s.canvasZoom,
        exportWidth: s.exportWidth,
        projectName: s.projectName,
        exportFormat: s.exportFormat,
        customFrames: s.customFrames,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) bumpNextIdPast(state.slides, state.bridges);
      },
    },
  ),
);


// Record history by watching the document rather than by calling a push helper
// from ~15 mutating actions: one subscription covers every current and future
// mutation, including drags, and cannot be forgotten at a new call site.
prevDoc = docOf(useStore.getState());

flushHistory = () => {
  clearTimeout(coalesceTimer);
  if (!pendingSnapshot) return;
  const snapshot = pendingSnapshot;
  pendingSnapshot = null;
  // Any new edit invalidates the redo stack, as everywhere else.
  useStore.setState((s) => ({ past: [...s.past, snapshot].slice(-HISTORY_LIMIT), future: [] }));
};

useStore.subscribe((state) => {
  const doc = docOf(state);
  if (sameDoc(doc, prevDoc)) return;
  // Undo/redo rewrite the document themselves; recording that would trap the
  // user in a loop between two states.
  if (restoring) {
    prevDoc = doc;
    return;
  }
  if (!pendingSnapshot) pendingSnapshot = prevDoc;
  prevDoc = doc;
  clearTimeout(coalesceTimer);
  coalesceTimer = setTimeout(flushHistory, COALESCE_MS);
});

// Built-ins first, then the user's saved layouts. Custom ids carry a `custom-`
// prefix, so the two sets can never collide. An id that matches neither — a
// deleted custom layout, or a project from a build that had different
// presets — still falls back to the first built-in rather than crashing.
export function frameById(frameId) {
  return (
    FRAMES.find((f) => f.id === frameId) ??
    (useStore.getState().customFrames ?? []).find((f) => f.id === frameId) ??
    FRAMES[0]
  );
}

// Everything the picker can offer, in one list.
export const allFrames = (customFrames) => [...FRAMES, ...customFrames];
