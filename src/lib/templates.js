// Named "templates": a saved frame/layout setup with NO photos in it, so it
// can be reused across projects. Stored separately from the live project's
// autosave, under its own localStorage key/list.

import { DEFAULT_IMAGE_EDIT } from './imageEdit.js';

const TEMPLATES_KEY = 'carousel-app-templates';

// Strips photo data (image URLs, and any crop/zoom/pan/rotation/fitMode tied
// to a specific photo) from a project, keeping only the frame/layout setup:
// which frame each slide uses, frame size/position overrides, captions, and
// bridge geometry/style. This is what both the autosave and "Save as
// template" persist — never the photos themselves.
export function stripPhotoData({ aspectRatio, slides, bridges }) {
  return {
    aspectRatio,
    slides: slides.map((sl) => ({
      id: sl.id,
      frameId: sl.frameId,
      // Pasted tiles are layout, not photo data — the boxes survive, and the
      // `images: {}` below is what drops the photos that were in them.
      extraSlots: sl.extraSlots ?? [],
      images: {},
      texts: sl.texts,
      // Frame overrides and stacking order are layout, not photo data, so they
      // survive here; zoom/pan/rotation belong to a specific photo and don't.
      imageEdits: Object.fromEntries(
        Object.entries(sl.imageEdits ?? {})
          .filter(([, edit]) => edit.frameOverride || edit.zIndex)
          .map(([slotId, edit]) => [
            slotId,
            // naturalAspect is measured from the photo, so it leaves with it.
            { ...DEFAULT_IMAGE_EDIT, frameOverride: edit.frameOverride ?? null, zIndex: edit.zIndex ?? 0 },
          ]),
      ),
    })),
    bridges: bridges.map((b) => ({
      id: b.id,
      leftSlideId: b.leftSlideId,
      rightSlideId: b.rightSlideId,
      image: null,
      x: b.x,
      y: b.y,
      w: b.w,
      h: b.h,
      rotation: b.rotation,
      cornerRadius: b.cornerRadius,
      borderWidth: b.borderWidth,
      borderColor: b.borderColor,
      padding: b.padding,
      zIndex: b.zIndex,
      lockAspectRatio: b.lockAspectRatio,
      zoom: 1,
      panX: 0,
      panY: 0,
      fitMode: 'fill',
      naturalAspect: null,
    })),
  };
}

export function listTemplates() {
  try {
    return JSON.parse(localStorage.getItem(TEMPLATES_KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function saveTemplate(name, data) {
  const template = { id: `tpl-${Date.now()}`, name, savedAt: new Date().toISOString(), data };
  localStorage.setItem(TEMPLATES_KEY, JSON.stringify([...listTemplates(), template]));
  return template;
}

export function deleteTemplate(id) {
  localStorage.setItem(TEMPLATES_KEY, JSON.stringify(listTemplates().filter((t) => t.id !== id)));
}
