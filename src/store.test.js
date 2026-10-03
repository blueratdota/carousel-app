import assert from 'node:assert';

// The store is built on zustand/persist, which reaches for localStorage at
// module scope. Stub it before importing so this can run under plain node.
globalThis.localStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

const { useStore } = await import('./store.js');

const s = () => useStore.getState();
// Longer than COALESCE_MS, so each action lands as its own undo step rather
// than merging with the previous one.
const settle = () => new Promise((r) => setTimeout(r, 260));

const PHOTO = 'data:image/png;base64,PHOTO';
const slideId = s().slides[0].id;

// --- the headline case: a layout change wipes photos; undo must bring them back
s().setImage(slideId, 'image', PHOTO);
assert.strictEqual(s().slides[0].images.image, PHOTO, 'photo should be set');
await settle();

s().setFrame(slideId, 'vertical-split');
assert.deepStrictEqual(s().slides[0].images, {}, 'changing layout wipes photos');
await settle();

s().undo();
assert.strictEqual(
  s().slides[0].images.image,
  PHOTO,
  'undo must restore a photo removed by a layout change',
);
assert.strictEqual(s().slides[0].frameId, 'full-bleed', 'undo must restore the old layout too');

// --- redo puts it back
s().redo();
assert.deepStrictEqual(s().slides[0].images, {}, 'redo re-applies the layout change');
assert.strictEqual(s().slides[0].frameId, 'vertical-split');

// --- a new edit clears the redo stack
s().undo();
await settle();
s().addSlide();
await settle();
assert.strictEqual(s().future.length, 0, 'a fresh edit must invalidate redo');

// --- undo survives the most destructive action there is
const before = s().slides.length;
s().resetProject();
assert.strictEqual(s().slides.length, 1, 'reset leaves one blank slide');
s().undo();
assert.strictEqual(s().slides.length, before, 'undo must survive Clear project');

// --- undo/redo must not themselves be recorded, or they trap you in a loop
const pastAfter = s().past.length;
s().redo();
s().undo();
assert.strictEqual(s().past.length, pastAfter, 'undo/redo must not record history');

// --- nothing to undo is a no-op, not a crash
while (s().past.length) s().undo();
s().undo();
assert.ok(s().slides.length >= 1, 'undo past the start is a no-op');

console.log('store undo: ok');

// --- copy/paste a photo tile -------------------------------------------------
// The point of the feature: a layout says how many photos a slide STARTS with,
// not how many it can hold.
const { slideImageSlots, effectiveSlotBox } = await import('./lib/imageEdit.js');
const { stripPhotoData } = await import('./lib/templates.js');
const { frameById } = await import('./store.js');

s().resetProject();
const sid = s().slides[0].id;
s().setFrame(sid, 'vertical-split');
s().setImage(sid, 'left', PHOTO);
s().setFrameOverride(sid, 'left', { x: 0.2, y: 0.1 });

const slotsOf = () => slideImageSlots(frameById(s().slides[0].frameId), s().slides[0]);
assert.strictEqual(slotsOf().length, 2, 'vertical-split starts with two slots');

s().copySlot(sid, 'left');
s().pasteSlot(sid);

const pasted = slotsOf().find((sl) => sl.extra);
assert.strictEqual(slotsOf().length, 3, 'pasting adds a third slot');
assert.ok(pasted, 'the pasted slot is marked extra');
assert.strictEqual(s().selectedSlotId, pasted.id, 'the paste is selected so it can be dragged');
assert.strictEqual(s().slides[0].images[pasted.id], PHOTO, 'the photo comes with the tile');

// The copied box is the one you could SEE — layout box plus any move/resize —
// flattened into the new slot, and offset so it is not hidden under the original.
const src = effectiveSlotBox(
  slotsOf().find((sl) => sl.id === 'left'),
  s().slides[0].imageEdits.left,
);
assert.ok(pasted.x > src.x && pasted.y > src.y, 'the paste is offset from its source');
assert.strictEqual(pasted.w, src.w, 'the paste keeps the source size');
assert.strictEqual(
  s().slides[0].imageEdits[pasted.id].frameOverride,
  null,
  'the box is baked into the slot, so it must not also ride along as an override',
);

// A second paste must not reuse the first one's id, or both tiles would share
// one photo and one crop.
s().pasteSlot(sid);
const extraIds = s().slides[0].extraSlots.map((sl) => sl.id);
assert.strictEqual(new Set(extraIds).size, 2, 'pasted slot ids must be unique');

// Pasted tiles are layout, so they survive a save; their photos do not.
const stripped = stripPhotoData({ aspectRatio: s().aspectRatio, slides: s().slides, bridges: s().bridges });
assert.strictEqual(stripped.slides[0].extraSlots.length, 2, 'templates keep pasted tiles');
assert.deepStrictEqual(stripped.slides[0].images, {}, 'templates keep no photos');

// Only a pasted tile can be deleted — a layout slot belongs to the layout.
s().deleteSlot(sid, 'left');
assert.ok(slotsOf().some((sl) => sl.id === 'left'), 'deleteSlot must not remove a layout slot');
s().deleteSlot(sid, pasted.id);
assert.strictEqual(s().slides[0].extraSlots.length, 1, 'deleteSlot removes a pasted tile');
assert.strictEqual(s().slides[0].images[pasted.id], undefined, 'and its photo with it');

// Changing the layout is a fresh start, tiles included — and undo brings it back.
await settle();
s().setFrame(sid, 'full-bleed');
assert.deepStrictEqual(s().slides[0].extraSlots, [], 'a layout change clears pasted tiles');
await settle();
s().undo();
assert.strictEqual(s().slides[0].extraSlots.length, 1, 'undo restores pasted tiles');

console.log('store copy/paste: ok');

// --- custom layouts ----------------------------------------------------------
const { encodeLayout } = await import('./frames/customLayouts.js');
const { allFrames } = await import('./store.js');

s().resetProject();
const csid = s().slides[0].id;
s().setFrame(csid, 'three-column');
s().copySlot(csid, 'left');
s().pasteSlot(csid);

s().saveCustomLayout(csid, 'My layout');
const saved = s().customFrames[0];
assert.strictEqual(s().customFrames.length, 1, 'saving adds one custom layout');
assert.strictEqual(saved.name, 'My layout');
assert.strictEqual(saved.images.length, 4, 'the saved layout includes the pasted tile');
assert.ok(allFrames(s().customFrames).includes(saved), 'the picker offers it alongside the built-ins');

// It has to behave as an ordinary frame everywhere, which means frameById.
assert.strictEqual(frameById(saved.id), saved, 'a custom layout resolves like a built-in');
s().setFrame(csid, saved.id);
assert.strictEqual(s().slides[0].frameId, saved.id, 'a slide can use a custom layout');

// Saving a layout is a library change, not a document edit: it must not be
// something you can accidentally undo, and Clear project must not destroy it.
assert.ok(
  !s().past.some((d) => 'customFrames' in d),
  'custom layouts are not part of undo history',
);
s().resetProject();
assert.strictEqual(s().customFrames.length, 1, 'Clear project keeps saved layouts');

// A slide left pointing at a deleted layout must not crash — it falls back.
s().deleteCustomLayout(saved.id);
assert.strictEqual(s().customFrames.length, 0, 'a custom layout can be deleted');
assert.strictEqual(frameById(saved.id).id, 'full-bleed', 'a deleted layout falls back to a built-in');

// --- sharing by code ---------------------------------------------------------
const imported = s().importCustomLayout(encodeLayout(saved));
assert.strictEqual(s().customFrames.length, 1, 'a code adds a layout');
assert.deepStrictEqual(imported.images, saved.images, 'the shared layout arrives intact');
assert.notStrictEqual(imported.id, saved.id, 'an imported layout gets a fresh local id');

// Re-importing the same code is a second copy, never an overwrite of the first.
s().importCustomLayout(encodeLayout(saved));
assert.strictEqual(s().customFrames.length, 2, 'importing twice makes two copies');
assert.notStrictEqual(s().customFrames[0].id, s().customFrames[1].id, 'ids stay unique');

// A bad code must reach the dialog as an error, not corrupt the library.
assert.throws(() => s().importCustomLayout('nonsense'), Error, 'a bad code throws');
assert.strictEqual(s().customFrames.length, 2, 'a failed import changes nothing');

console.log('store custom layouts: ok');

// --- addSlide(frameId, afterId) inserts next to a slide ----------------------
s().resetProject();
const first = s().slides[0].id;
s().addSlide('vertical-split');            // appended
s().addSlide('three-column');              // appended
const [a, b, c] = s().slides.map((sl) => sl.id);
assert.strictEqual(a, first, 'appending leaves the original first');

// The layout picker inserts directly after the slide you are on, not at the end.
s().addSlide('full-bleed', a);
const ids = s().slides.map((sl) => sl.id);
assert.strictEqual(ids.length, 4, 'inserting adds one slide');
assert.strictEqual(ids[0], a, 'the slide you were on stays put');
assert.strictEqual(ids[2], b, 'everything after it shifts along');
assert.strictEqual(ids[3], c);
assert.strictEqual(s().slides[1].frameId, 'full-bleed', 'the new slide gets the chosen layout');
assert.strictEqual(s().selectedSlideId, ids[1], 'the new slide is selected');
assert.strictEqual(s().selectedSlotId, null, 'a stale slot selection is dropped');

// An unknown afterId must not silently drop the slide or throw.
s().addSlide('full-bleed', 'slide-does-not-exist');
assert.strictEqual(s().slides.length, 5, 'an unknown afterId appends');
assert.strictEqual(s().slides[4].frameId, 'full-bleed');

console.log('store addSlide: ok');

// --- view zoom and export resolution -----------------------------------------
const { CANVAS_ZOOM_STEP, MAX_CANVAS_ZOOM, MIN_CANVAS_ZOOM } = await import('./store.js');
const { EXPORT_SLIDE_WIDTH, canvasLimitError } = await import('./lib/renderCarousel.js');
s().setCanvasZoom(1);
s().zoomCanvasBy(CANVAS_ZOOM_STEP);
assert.strictEqual(s().canvasZoom, 1.25, 'one step in');
for (let i = 0; i < 20; i++) s().zoomCanvasBy(CANVAS_ZOOM_STEP);
assert.strictEqual(s().canvasZoom, MAX_CANVAS_ZOOM, 'zoom in stops at the ceiling');
for (let i = 0; i < 40; i++) s().zoomCanvasBy(1 / CANVAS_ZOOM_STEP);
assert.strictEqual(s().canvasZoom, MIN_CANVAS_ZOOM, 'zoom out stops at the floor');
s().setCanvasZoom(1);

// Zoom is a view setting: it must never reach the undo history. Settle first,
// or the previous block's pending snapshot lands mid-measurement.
await settle();
const zoomPast = s().past.length;
s().setCanvasZoom(1.5);
await settle();
assert.strictEqual(s().past.length, zoomPast, 'zooming is not an undo step');
s().setCanvasZoom(1);

// Resolution is output-only, same rule.
s().setExportWidth(2160);
assert.strictEqual(s().exportWidth, 2160);
await settle();
assert.strictEqual(s().past.length, zoomPast, 'changing resolution is not an undo step');
s().setExportWidth(EXPORT_SLIDE_WIDTH);

// The master canvas has a hard ceiling; past it the export must say so rather
// than hand back a ZIP of blank white images.
assert.equal(canvasLimitError(1440, 1800, 10), null, 'a normal project renders');
assert.match(
  canvasLimitError(2160, 2700, 40) ?? '',
  /more than the browser can render/,
  'an impossible master canvas is refused',
);

console.log('store view/export settings: ok');

// --- text boxes -------------------------------------------------------------
// A text box is an extraSlot with kind:'text'. That is what buys it selection,
// dragging, stacking, deletion and persistence for free, so these assert the
// contract the rest of the app relies on rather than the styling.
const { stackedImageSlots } = await import('./lib/imageEdit.js');

s().resetProject();
await settle();
const tSlide = s().slides[0].id;
s().setFrame(tSlide, 'vertical-split');
await settle();

s().addTextSlot(tSlide);
const slide0 = () => s().slides[0];
const tId = s().selectedSlotId;
const textSlot = () => slide0().extraSlots.find((x) => x.id === tId);

assert.ok(textSlot(), 'a text box lives in extraSlots');
assert.strictEqual(textSlot().kind, 'text', 'it is marked as text');
assert.strictEqual(textSlot().extra, true, 'extra:true keeps it unlocked on a full-bleed layout');
assert.strictEqual(slide0().texts[tId], '', 'its words live in slide.texts, like a layout caption');
assert.strictEqual(s().cropSlotId, tId, 'a new box opens for typing straight away');
assert.ok(textSlot().fontFamily && textSlot().color, 'it carries a complete default style');

// It must reach every consumer that walks a slide's slots, or the editor and
// the exporter would disagree about what is on the slide.
assert.ok(
  slideImageSlots(frameById(slide0().frameId), slide0()).some((sl) => sl.id === tId),
  'a text box must come back from slideImageSlots',
);

// Ids can never collide with the layout's own, nor with a second text box.
s().addTextSlot(tSlide);
const tId2 = s().selectedSlotId;
assert.notStrictEqual(tId2, tId, 'a second text box gets its own id');
assert.strictEqual(new Set(slide0().extraSlots.map((x) => x.id)).size, 2, 'ids stay unique');

// Stacking is the whole reason text had to reach the exporter: it interleaves
// with photos in the one sorted order both the DOM and the canvas walk.
s().moveSlotZ(tSlide, tId, 'back');
const order = stackedImageSlots(frameById(slide0().frameId), slide0()).map((sl) => sl.id);
assert.strictEqual(order[0], tId, 'sent to back, the text box paints first');
s().moveSlotZ(tSlide, tId, 'front');
const order2 = stackedImageSlots(frameById(slide0().frameId), slide0()).map((sl) => sl.id);
assert.strictEqual(order2[order2.length - 1], tId, 'brought to front, it paints last');

// Styling is one generic patch, and it must not disturb the geometry.
s().setText(tSlide, tId, 'hello');
s().updateTextSlot(tSlide, tId, { color: '#ff0000', background: null, fontSize: 0.08 });
assert.strictEqual(textSlot().color, '#ff0000');
assert.strictEqual(textSlot().fontSize, 0.08);
assert.strictEqual(textSlot().x, 0.1, 'patching style leaves the box where it was');
assert.strictEqual(slide0().texts[tId], 'hello', 'and leaves the words alone');

// Copy/paste has to carry the kind and the style, or a pasted text box would
// come back as a broken photo tile.
s().copySlot(tSlide, tId);
s().pasteSlot(tSlide);
const pastedText = slide0().extraSlots.find((x) => x.id === s().selectedSlotId);
assert.strictEqual(pastedText.kind, 'text', 'a pasted text box is still text');
assert.strictEqual(pastedText.color, '#ff0000', 'its style came along');
assert.strictEqual(slide0().texts[pastedText.id], 'hello', 'so did its words');
s().deleteSlot(tSlide, pastedText.id);

// Deleting must take the string too, or it leaks into persisted state forever.
await settle();
s().deleteSlot(tSlide, tId);
assert.ok(!textSlot(), 'the box is gone');
assert.ok(!(tId in slide0().texts), 'and so is its entry in slide.texts');
assert.strictEqual(s().selectedSlotId, null, 'deleting clears the selection');

// Undo restores the whole thing — box, style and words together.
s().undo();
assert.ok(textSlot(), 'undo brings the box back');
assert.strictEqual(slide0().texts[tId], 'hello', 'with its words');

console.log('store text boxes: ok');
