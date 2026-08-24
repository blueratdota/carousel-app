import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { FRAMES } from './frames/frames-v1.js';
import { DEFAULT_IMAGE_EDIT } from './lib/imageEdit.js';
import { stripPhotoData, listTemplates, saveTemplate, deleteTemplate } from './lib/templates.js';

const STORAGE_KEY = 'carousel-app-project';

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
  return { id: makeId(), frameId, images: {}, texts: {}, imageEdits: {} };
}

function initialState() {
  return {
    aspectRatio: ASPECT_RATIOS[0].id,
    slides: [blankSlide(FRAMES[0].id)],
    selectedSlideId: null,
    bridges: [],
    snappingEnabled: true,
    projectName: '',
    exportFormat: 'png',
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

export const useStore = create(
  persist(
    (set, get) => ({
  ...initialState(),
  editingBridgeId: null,
  previewOpen: false,
  selectedSlotId: null,
  cropSlotId: null,
  cropSnapshot: null,

  setAspectRatio: (aspectRatio) => set({ aspectRatio }),
  setProjectName: (projectName) => set({ projectName }),
  setExportFormat: (exportFormat) => set({ exportFormat }),

  // "Clear": wipes the project back to a single blank slide. Storage is
  // overwritten automatically on the next persisted write (any set() call).
  resetProject: () =>
    set({
      ...initialState(),
      editingBridgeId: null,
      previewOpen: false,
      selectedSlotId: null,
      cropSlotId: null,
      cropSnapshot: null,
    }),

  toggleSnapping: () => set((s) => ({ snappingEnabled: !s.snappingEnabled })),

  openPreview: () => set({ previewOpen: true }),
  closePreview: () => set({ previewOpen: false }),

  addSlide: (frameId = FRAMES[0].id) =>
    set((s) => {
      const slide = blankSlide(frameId);
      return { slides: [...s.slides, slide], selectedSlideId: slide.id };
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

  selectSlide: (id) => set({ selectedSlideId: id, selectedSlotId: null, cropSlotId: null, cropSnapshot: null }),

  setFrame: (slideId, frameId) =>
    set((s) => ({
      slides: s.slides.map((sl) =>
        sl.id === slideId ? { ...sl, frameId, images: {}, texts: {}, imageEdits: {} } : sl,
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
                [slotId]: { ...DEFAULT_IMAGE_EDIT, frameOverride: sl.imageEdits?.[slotId]?.frameOverride ?? null },
              },
            }
          : sl,
      ),
    })),

  // Photo frame selection (single click) vs. crop mode (double click / "Edit
  // crop"). Selecting a different slot, or a different slide, always exits
  // crop mode first.
  selectSlot: (slotId) => set({ selectedSlotId: slotId, cropSlotId: null, cropSnapshot: null }),
  clearSlotSelection: () => set({ selectedSlotId: null, cropSlotId: null, cropSnapshot: null }),

  enterCropMode: (slideId, slotId) =>
    set((s) => {
      const slide = s.slides.find((sl) => sl.id === slideId);
      const edit = slide?.imageEdits?.[slotId] ?? DEFAULT_IMAGE_EDIT;
      return { selectedSlotId: slotId, cropSlotId: slotId, cropSnapshot: { slideId, slotId, edit: { ...edit } } };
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

  setText: (slideId, slotId, value) =>
    set((s) => ({
      slides: s.slides.map((sl) =>
        sl.id === slideId ? { ...sl, texts: { ...sl.texts, [slotId]: value } } : sl,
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
      return { bridges, editingBridgeId: bridge.id };
    }),

  closeBridgeEditor: () => set({ editingBridgeId: null }),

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

  deleteBridge: (id) => set((s) => ({ bridges: s.bridges.filter((b) => b.id !== id) })),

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
        editingBridgeId: null,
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
        projectName: s.projectName,
        exportFormat: s.exportFormat,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) bumpNextIdPast(state.slides, state.bridges);
      },
    },
  ),
);

export function frameById(frameId) {
  return FRAMES.find((f) => f.id === frameId) ?? FRAMES[0];
}
