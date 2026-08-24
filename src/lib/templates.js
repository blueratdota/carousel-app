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
      images: {},
      texts: sl.texts,
      imageEdits: Object.fromEntries(
        Object.entries(sl.imageEdits ?? {})
          .filter(([, edit]) => edit.frameOverride)
          .map(([slotId, edit]) => [slotId, { ...DEFAULT_IMAGE_EDIT, frameOverride: edit.frameOverride }]),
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
