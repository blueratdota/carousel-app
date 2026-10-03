# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

An Instagram carousel maker: React + Vite + Tailwind v4 + Zustand. Users pick a project aspect ratio, build slides from a library of fractional-box "frames," crop/pan/zoom photos non-destructively, optionally bridge a photo across the seam between two adjacent slides, and export all slides as a ZIP of pixel-matched images. See `instagram-carousel-maker-plan.md` for the original product spec and `docs/frames-v1.md` for the frame-slot spec/conventions (fractional `{x,y,w,h}` boxes, `gap`/`margin` conventions, per-frame ratio adaptation notes).

## Glossary: UI words vs. code words

The UI was renamed for clarity; code identifiers deliberately were **not** (a
~2000-line rename buys no behaviour change). This is the mapping — when the UI
or a bug report says "layer", the code means *slot*.

| UI term | Code identifier(s) | What it is |
|---|---|---|
| Layout | `frame`, `frameId`, `FRAMES`, `frameById()`, `setFrame()`, `FramePicker.jsx`, `frames-v1.js` | The preset arrangement of boxes on a slide (Full bleed, 2-up…) |
| Layer | `slot`, `slotId`, `frame.images[]`, `selectedSlotId`, `selectSlot()`, `ImageSlot` | One individual photo box on a slide |
| Photo | `slide.images[slotId]`, `slide.imageEdits[slotId]` | The image inside a layer |
| Text box | `kind: 'text'` entry in `slide.extraSlots`, `addTextSlot()`, `updateTextSlot()`, `TextBoxSlot`, `textBox.js` | A movable, stylable, stackable box of words the user adds to a slide |
| Caption | `frame.text[]`, `TextSlot`, `presetTextStyle()` | The *layout's* own fixed text slot (Polaroid chin, Cover title, Quote) |
| Reframe / edit text | `cropSlotId`, `enterCropMode()`, `exitCropMode()`, `cropSnapshot`, "crop mode" in comments | "This slot's CONTENT is being edited" — pan/zoom a photo inside its fixed box, or type in a text box. Nothing is ever destructively cropped |
| Layer size/position | `frameOverride`, `setFrameOverride()`, `resetFrameOverride()`, `effectiveSlotBox()` | Per-slide move/resize of a layer's box |
| Stacking | `zIndex`, `moveSlotZ()`, `stackedImageSlots()` | Which overlapping photo wins |
| Slide / Bridge / Project | unchanged | — a bridge's own bordered picture-frame prop keeps the word "frame" in the UI too |

## Commands

- `npm run dev` — start the Vite dev server
- `npm run build` — production build (also the fastest way to typecheck-by-compile; this is a plain JS/JSX project with no TypeScript, so `vite build` completion is the main correctness signal besides tests)
- `npm run preview` — serve the production build locally
- `npm test` — runs `node --test`, which discovers every `*.test.js` under the
  repo recursively (skipping `node_modules`). Tests are plain assert scripts
  rather than `node:test` `test()` blocks; `node --test` still reports each file
  as pass/fail. Run one directly while iterating, e.g.
  `node src/store.test.js`. (It used to be `node --test src/**/*.test.js`, which
  silently skipped anything not exactly one directory deep — `sh` does not
  expand `**` recursively.)

No lint script is configured.

## Architecture

### The core invariant: one renderer, many consumers

`src/lib/renderCarousel.js` (`renderCarousel()` + `sliceSlides()`) is the **single source of truth** for what a slide looks like. It draws every slide's frame photos and every bridge photo onto one canvas-wide "master" strip, then slices it into per-slide canvases. Everything that needs to show or export final pixels calls this same pair of functions instead of re-deriving layout:
- `CarouselPreview.jsx` (continuous swipeable preview)
- `exportZip.js` (`downloadSlides`, the download button)

`downloadSlides` takes an optional `indices` (0-based) to save only some
slides — one slide comes down as a plain image, several as a ZIP. It still
renders the **whole** carousel first and filters only the slices: a bridge's
pixels come from the spread it crosses, so a slide is only correct when its
neighbours were drawn alongside it. Files are numbered by the slide's real
carousel position (`slideFileName`, tested), so a partial export drops into
the full set.

Two UI entry points call it and both go through `src/lib/useDownloadSlides.js`
(store reads, progress text, error handling): the toolbar's "Download all" and
the per-slide download action on each row of `SlideList`. (A chevron menu for
ticking an arbitrary subset existed briefly and was removed — one slide is
downloaded from the row you are already looking at, so the menu was a second
way to do the same job.) The
hook reads the store with `getState()` at click time — an export is a one-shot
snapshot, and subscribing would re-render every slide row on every keystroke in
the project-name field.

`renderCarousel` draws text too, via its `drawTextBox()`. Both kinds go through
it: user-added text boxes (in the slide's stacking order, so they interleave
with photos) and the layout's own caption slots (`frame.text`, drawn after the
photos with `presetTextStyle`). Everything the canvas and the DOM must agree on
— the font shorthand, the padding, where lines break — lives in
`src/lib/textBox.js` and nowhere else, which is the same discipline
`computeImageRect` enforces for photos. Text used to render in the editor only
and vanish from every export; that is fixed, and the way to keep it fixed is to
add to `textBox.js` rather than to either consumer.

The main editor (`Canvas.jsx`) renders the *same* data with DOM/CSS instead of canvas (so it stays interactive/editable), but uses the exact same geometry and image-fit math (`src/lib/imageEdit.js`) — never a separately-computed layout. When adding a new place that needs to show slide content, reuse `renderCarousel`/`sliceSlides` (for a static raster) or `SlideContent` from `Canvas.jsx` (for an interactive/DOM view) rather than inventing new positioning math.

### Frames are fractional boxes

`src/frames/frames-v1.js` defines frame presets as arrays of `{x, y, w, h}` boxes in `0–1` space relative to the slide canvas — this is what makes one frame definition work across every aspect ratio with no per-ratio branching. Each frame is `{id, name, category, images: [...], text: [...]}` — two separate slot arrays, both in the same fractional space (image slots also carry a default `fit`; text slots an `align`/`size`). `frameById()` (exported from `store.js`, not `frames-v1.js`) looks one up and falls back to `FRAMES[0]` for an unknown id; `frame.lockedFrame: true` (currently only `full-bleed`) means that frame's box can never be resized/moved by the user — it always renders at its literal defined geometry, ignoring any saved override, because a full-bleed frame by definition must cover the whole slide.

### Custom layouts and share codes

`src/frames/customLayouts.js` turns a live slide into a reusable preset
(`captureLayout` — every tile it currently shows, pasted ones included, at the
box it is drawn at, with overrides flattened and slot ids renumbered). The
result is an **ordinary frame**, so the picker, `setFrame`, the exporter and
`bridgeBoxFromFrame` all handle it with no special case; the only thing that had
to change is `frameById`, which now searches `FRAMES` then
`useStore.getState().customFrames` before falling back to `FRAMES[0]`. Use
`allFrames(customFrames)` wherever the full offering is needed.

`customFrames` is a **library, not the document**: outside `initialState()` so
"Clear project" keeps it, outside `docOf()` so saving a layout is not an undo
step, and in the `partialize` whitelist so it persists. A slide pointing at a
deleted layout falls back through `frameById` like any unknown id.

Sharing has no server, so the *code is the layout*: `encodeLayout` is URL-safe
base64 of a short-key JSON (rounded to 4dp, which is sub-pixel at
`EXPORT_SLIDE_WIDTH`), prefixed `CL1-` so a future format can be rejected with a
real message. `decodeLayout` treats its input as hostile — it arrives pasted
from somewhere else — validating shape, number ranges and slot counts, and
always minting a fresh local id so importing can never overwrite an existing
layout. It throws with a user-readable message; callers catch and show it.
Covered by `customLayouts.test.js`.

### Picking a layout adds a slide, it does not overwrite one

Clicking a preset in `FramePicker` calls `setFrame` (which wipes the slide's
photos, texts and extra slots) **only** when the current slide is blank, or
when Shift is held. Otherwise it calls `addSlide(frame.id, slide.id)`, which
inserts a new slide directly after the current one and selects it. Clicking a
thumbnail used to destroy whatever you had on screen; `setFrame` itself was left
alone, since undo depends on it staying a plain replace.

### A layout is a starting point, not a cage

`frame.images` is the *preset's* slot list. What a given slide actually holds is
`slideImageSlots(frame, slide)` in `imageEdit.js` — the preset's slots plus
`slide.extraSlots`, the tiles the user pasted onto that slide (each marked
`extra: true`, with its box baked in rather than carried as a `frameOverride`).
Every slide-context consumer must go through it, or the DOM editor and the
exporter will disagree about how many photos a slide has; `stackedImageSlots`
already does, which is what makes `renderCarousel` and `SlideLayers` correct for
free. Only code showing a *preset* with no slide involved (the picker's
thumbnails) still reads `frame.images`.

`lockedFrame` (full-bleed) therefore became per-slot: `slotLocked(frame, slot)`,
because the layout's own box must not move but a tile pasted on top of it is the
user's to drag. `copySlot`/`pasteSlot`/`deleteSlot` in `store.js` are the
actions (⌘C/⌘V; `deleteSlot` refuses anything that isn't an `extra`), and
`slotClipboard` deliberately sits outside `docOf()` so a copy is not an undo
step. `setFrame` clears `extraSlots` along with the photos — same "a layout
change is a fresh start" rule, and undo brings them all back together.
Snapping's static bridge guides still read the preset only.

### Frame transform vs. image transform (non-destructive editing)

For a regular slide photo, two independent things are stored per slot in `slide.imageEdits[slotId]`:
- **Frame transform** — `frameOverride: {x,y,w,h}`, an optional override of the frame's default slot box (move/resize the frame itself).
- **Stacking** — `zIndex`, which of two overlapping photos on the same slide
  wins. `stackedImageSlots(frame, slide)` in `imageEdit.js` is the single
  ordering both the DOM editor and the exporter sort by; `store.js`'s
  `moveSlotZ` writes it as max+1 / min-1 so no renumbering pass is needed. The
  DOM converts that order to CSS ranks `1..n` rather than using the raw value,
  because a negative z-index would paint the photo behind the slide's own
  white background, and bridges must stay above every photo to match the
  exporter drawing them last.
- **Image transform** — `zoom, panX, panY, rotation, fitMode` (`'fill'` = cover/crop, `'fit'` = contain/letterbox), which say how the *original, untouched* photo is drawn inside that box. Switching `fitMode` must go through `fitModePatch()`, which also resets `zoom` to 1 and pan to 0: `fit` only means "the whole photo" at zoom 1 (`computeImageRect` returns `w,h <= 1` there, and `> 1` — a crop — at any higher zoom), so carrying a zoom across the toggle made "Fit" show a cropped photo. Covered by `imageEdit.test.js`.

`resizeFrameBox(start, dx, dy, handle, lockAspect)` is the one resize formula
both a layer's eight handles and a bridge's corner go through; `lockAspect`
(the toolbar's "Lock ratio" switch, `store.lockAspect`, a bridge's own
`lockAspectRatio`, or Shift held mid-drag) keeps `w/h` fixed — the on-screen
aspect differs from that fraction by one constant factor, the slide ratio, so
holding the fraction holds the shape. A locked resize skips snapping: snapping
pulls a single edge to a guide, which is the ratio the lock exists to keep.

Resizing the frame never touches the crop, and vice versa. `computeImageRect(boxAspect, imgAspect, edit)` in `imageEdit.js` is the shared formula for both: it returns the drawn-image rect as a fraction of the box, so the exact same numbers apply whether multiplied by CSS `%` (DOM) or by real export pixels (canvas) — this is what keeps editor/preview/export pixel-identical. **Fill is Fit zoomed until an axis fills the box.** Photos are stored as
`fitMode: 'fit'` with the zoom carrying the meaning, so `zoom` means one thing
everywhere: magnification relative to the *whole* photo. 100% = all of it
visible; `coverZoom(boxAspect, imgAspect)` = exactly fills the box. Both toolbar
buttons are presets on that one scale, which is why pressing Fill moves the zoom
readout instead of silently redefining what 100% means. `fit + coverZoom` is
pixel-identical to the older `fitMode: 'fill'` at zoom 1 (asserted in
`imageEdit.test.js`), so nothing changed in the export. `MAX_ZOOM` must stay
above the largest cover factor (~10 for the extreme aspect pairs) or Fill would
clamp short and letterbox. `onImgLoad` seeds a fresh upload to fill, and records
`naturalAspect` on the edit so the properties panel can compute cover.

**Mats (photo-over-photo).** An image slot may carry `mat: {pad, chin?, color?}`
— a white border around the photo, so a card laid over another photo reads as a
card. `slotInnerRect(boxAspect, mat)` in `imageEdit.js` is the only place the
mat's geometry is computed: it returns the photo's opening as fractions of the
**outer** box (same contract as `computeImageRect`), so neither renderer ever
handles a length. A falsy mat returns the identity rect, which is why every
mat-less slot is unchanged. Both renderers clip to and **rotate about the
opening's centre** (with a chin it is not the card's centre), and the exporter
paints the mat *before* its `if (!url) continue` guard so an empty card is still
a white card. `slotBoxAspect` returns the opening's aspect, so Fill/cover zoom
are right. Parity was verified by pixel-diffing editor against export for
matted, panned and rotated cards.

`allowOverlap: true` on a frame exempts it from the no-overlap test (and
requires it to actually overlap); `slot.locked` pins one slot, which is how the
overlay presets lock their backdrop but not their card. Their chin caption is a
`kind: 'text'` slot in `images`, deliberately not `frame.text` — see the next
known divergence.

Bridge photos (`store.js`'s `bridges` array) use the same `computeImageRect`/fill-fit model for their crop, plus their own frame styling (`cornerRadius`, `borderWidth`, `borderColor`, `padding`, `lockAspectRatio`) — but unlike regular frames, a bridge's `rotation` rotates the *whole prop* (frame + border + photo together), not just the photo content inside a fixed frame. See the comments in `renderCarousel.js`'s `drawBridge()` vs. the regular-photo drawing loop for exactly how the clip-then-rotate order differs between the two.

### Slot selection vs. crop mode

A click on a layer always **selects first**, whether or not it holds a photo —
an empty layer is still a box with a size and a position, and opening the file
dialog on that first click (what `onSlotClick` used to do) meant an empty box
could never be moved or resized. The picker is the second click on an
already-selected empty layer, or the panel's "Add photo".

Three store fields drive the editor's modality and are easy to conflate:
`selectedSlotId` (single click — shows frame move/resize handles, unless the
frame is `lockedFrame`), `cropSlotId` (double click / "Edit crop" — pan/zoom the
photo inside a fixed box), and `cropSnapshot`, which captures the slot's
`imageEdit` on entering crop mode so `exitCropMode(false)` (Cancel/Escape) can
restore it. Selecting a different slot or slide always clears all three — any
new code that changes selection should go through `selectSlot`/`clearSlotSelection`
rather than setting `selectedSlotId` directly, or crop mode leaks across slots.

### Keyboard shortcuts

All global keys live in `src/lib/shortcuts.js` (pure `keyCommand(event) -> command
name`, tested by `shortcuts.test.js`) plus `useShortcuts.js`, one `keydown`
listener mounted by `App.jsx`. Add a binding in the map, not in a component —
the undo/redo listener in `Toolbar.jsx` and the crop Esc/Enter listener in
`Canvas.jsx` used to be separate and drifted. Photoshop is the reference: ⌘Z/⇧⌘Z
undo/redo, ⌘D deselect, ⌘J duplicate slide, ⌘[ / ⌘] stacking, ⌘P preview,
⌘+/⌘−/⌘0 view zoom, arrows nudge the selected layer or bridge (Shift = 10x), Delete clears the
selected layer's photo (or removes a selected bridge), Esc/Enter cancel/apply a
reframe, +/- zoom while reframing. Two guards matter: anything focused in an
`input`/`textarea` keeps the browser's own keys, and the preview dialog owns its
keys while open.

### Bridges: one photo shared across a seam

A bridge (`addOrOpenBridge`, `updateBridge`, etc. in `store.js`) is a photo that spans the boundary between two *adjacent* slides, positioned in a combined-spread coordinate space where `x/y/w/h/rotation` are fractions of **one slide's** width/height — so `x=0` is the left slide's left edge, `x=1` is the seam, `x=2` is the right slide's right edge, regardless of which two slides it's attached to. Bridges are edited **directly on the canvas**, not in a modal (the old
`BridgeEditor.jsx` is gone). Three pieces make that work:

- Slides butt together with no horizontal gap (`Slide`'s wrapper has `py-8` but
  no `px-*`), so the canvas is one continuous filmstrip and the seam a bridge
  spans is a real edge.
- `BridgeProp` draws the bridge clipped inside each slide it touches, mirroring
  `drawBridge()` — border/padding mat, corner radius, fill/fit, zoom and pan.
  Clicking it calls `selectBridge`.
- `BridgeChrome` draws the selection outline, 8 resize handles, a rotate grip
  and a pan grip. It is rendered **by the left slide of the pair and outside
  `frameRef`**, so it is unclipped and reaches across the seam. This works
  because a bridge's coordinates are already measured in slide-widths, so a
  plain CSS percentage against the left slide's box lands exactly on the spread.

Selecting a bridge (`selectedBridgeId`) and selecting a photo layer
(`selectedSlotId`) are mutually exclusive — each clears the other — so the
right-hand panel always knows which one it is showing. Bridge styling lives in
`FramePicker.jsx`'s `BridgePanel`. Snapping (`snapping.js`) is wired into
`BridgeChrome`; Alt/Option still suspends it mid-drag.

### UI layer: shadcn/ui

All chrome is built from shadcn/ui components vendored into `src/components/ui/`
(added via `npx shadcn@latest add <name>`, configured by `components.json` —
note `"tsx": false`, this is a JSX project). They import `cn` from the `cn`
package rather than a local `lib/utils`, and are written against the CSS
variables defined in `src/index.css` — that token block must exist or every
component renders unstyled. The `@` alias maps to `src/` (`vite.config.js` +
`jsconfig.json`).

Three app-level wrappers in `src/components/common/` exist because the same
pattern appeared in four or more places; prefer them over a bare shadcn
primitive:
- `SliderField` — labelled slider with a live formatted readout and
  double-click-to-reset. Every numeric control (zoom, rotation, corner radius,
  border, padding) is one of these.
- `Confirm` — `AlertDialog` wrapper that replaced `window.confirm()`.
- `UploadButton` — wraps `readImageFile()` with HEIC progress state and an
  inline error, replacing the `window.alert()` each call site used to do.

`Canvas.jsx` keeps its hand-written pointer/geometry code — shadcn has nothing
to offer there, and that math is the app. Only the surrounding chrome is shadcn.

### Undo/redo

`store.js` keeps `past`/`future` stacks of **document** snapshots
(`{slides, bridges, aspectRatio}` — never selection, since a snapshot can hold
ids that no longer exist). Two things make it work:

- **Snapshots are cheap.** Zustand updates immutably, so a snapshot is an array
  of references; unchanged slides and the photo data-URL strings are shared, not
  copied. That is also what makes `undo` able to bring back a photo that
  `setFrame` wiped — the old slide object, images and all, is still referenced.
- **History is recorded by subscription, not by call sites.** One
  `useStore.subscribe` watches the document, so every mutation past and future is
  covered and no new action can forget to push. Changes are coalesced over
  `COALESCE_MS` so a drag (dozens of updates a second) collapses into one step;
  see the `ponytail:` note there for the tradeoff. `restoring` guards against
  undo/redo recording themselves.

History is memory-only — `partialize` is a whitelist, so it is never persisted
(and photos aren't persisted either, so a refresh has nothing to undo to).

### Editor/export parity: position by rect, never object-fit

The DOM places every photo with `computeImageRect` — the same call the exporter
makes — as `left/top/width/height` in `%`, and lets the parent's
`overflow-hidden` do the cropping, exactly as the canvas clip does.

It must not go back to `object-fit` plus a transform. `object-cover` crops to a
BOX-SIZED element, so the element can only be shifted by `(zoom-1)/2` before
background shows through, while the correct pan range is `overflow/2` — larger at
every zoom, including zoom 1 where the element cannot shift at all. Panning
therefore slid the photo off its own box and exposed the slide behind it, while
the export showed a correctly covered box. `max-w-none` on the image is
load-bearing too: Tailwind preflight's `img { max-width: 100% }` would clamp any
rect wider than the box, i.e. every cover crop. Rotation sits on a box-sized
wrapper so it pivots about the box centre, matching the exporter's
clip → rotate → draw order.

### Snapping

`src/lib/snapping.js` is pure and framework-agnostic. Two guide sets feed it:
`getStaticGuides` for the bridge's two-slide spread (x spans 0-2, seam at 1) and
`getSlotGuides` for photo layers within one slide (x spans 0-1). `getSlotGuides`
excludes the dragged layer — a box snapping to its own edges would pin itself —
and uses each other layer's *effective* box, so layers snap to where they have
been dragged rather than where the preset put them. `snapResize` only snaps
right/bottom (right for the bridge's single corner handle); the layer box's eight
handles use `snapResizeHandle`, which snaps whichever edges the handle moves and
pins the rest. Both wired up in `Canvas.jsx`; Alt/Option suspends snapping
mid-drag.

### Pointer drags

Every drag in the editor (frame move/resize, photo pan, bridge
move/resize/rotate) goes through `startPointerDrag` in `src/lib/pointerDrag.js`
— do not hand-roll another one. It sets pointer capture and listens for
`pointercancel` as well as `pointerup`, which matters because the slide canvas
is an `overflow-x-auto snap-x` scroller: the browser will claim a horizontal
drag as a scroll gesture and then fire `pointercancel`, never `pointerup`. The
four handlers that each hand-rolled `window.addEventListener('pointermove'…)`
all leaked their move listener in exactly that case, leaving the dragged box
stuck to the cursor after release. Draggable elements also need `touch-none`
(and their container `select-none`) so the gesture isn't stolen in the first
place.

It also swallows the `click` a finished drag leaves behind (capture phase,
one-shot, only past a 3px slop). A drag handler can stop the *pointerdown* from
bubbling but not the click the browser synthesizes on pointerup, and that click
reached `Slide`'s `onClick` -> `selectSlide` -> "clear every selection" — so a
bridge or layer dropped out of selection the instant you released it, and had
to be re-selected before the next drag. Fixed here rather than per call site;
`pointerDrag.test.js` covers it.

### Editor chrome is an unclipped sibling

`ImageSlot` renders **two absolutely-positioned siblings** at the same box: the
content (`overflow-hidden`, so the photo can never paint outside its box — that
clip is what keeps the DOM identical to the exporter) and the chrome (unclipped:
outline, 8 resize handles, rotate grip, reframe scrim and thirds grid).

They must stay siblings, and chrome must stay *inside* `ImageSlot`. Putting
chrome inside the content element is the bug this replaced: Tailwind `ring-*`
and `outline-*` paint **outside** the border box, so `overflow-hidden` clipped
every selection ring to nothing. Hoisting chrome out to `SlideContent` instead
would make it recompute `effectiveSlotBox` — the one place editor/export
geometry could silently drift. Inside `ImageSlot` it reads the same `box` const.

Handles are drawn small (an edge handle is 6px across) but must not be *hit*
small: `HANDLE_CLASS`/`GRIP_CLASS` in `Canvas.jsx` add an invisible `before:`
halo so the press is taken from ~8px out, and both the layer handles and the
bridge handles use those same two consts. A missed 6px handle is not a no-op —
the press lands on whatever is underneath, and for a bridge handle hanging over
the neighbouring slide that is the next slide's photo, which promptly selects
itself. Every chrome root must also `stopPropagation` the **click**, or the
click that follows the press reaches `Slide`'s `onClick` -> `selectSlide` ->
"clear every selection" and the thing you just grabbed is deselected on
release.

Two consequences worth knowing: chrome sits on top, so the non-passive
wheel-to-zoom listener must bind to `chromeRef` (a wheel event on chrome never
bubbles down to a sibling); and chrome's z-index is `CHROME_Z + rank`, so the
front photo's chrome is also in front. `src/components/SlideLayers.jsx` owns
photo reordering — the properties panel no longer has Front/Back buttons. It is
not a panel of its own: it renders *inside the selected slide's card* in
`SlideList`, so clicking a slide expands it to reveal what is in it. That card's
own onClick selects the slide (which clears the slot selection), so the layers
block stops click propagation — without that, selecting a layer would instantly
undo itself. `SlideList` also treats "no slide selected yet" as the first slide,
matching `App`'s own fallback, so slide 1 reads as selected on a cold load.

### Known divergence: text wrapping

The DOM wraps a text box with the browser's own line breaker; `drawTextBox`
greedy-wraps on spaces. Same font, same box width and same padding come from
`textBox.js`, so ordinary prose breaks identically — but they can disagree on a
very long unbreakable word or on exotic break opportunities. If that starts
mattering, wrap in `textBox.js` and feed the DOM pre-broken lines, rather than
teaching the canvas the full Unicode line-breaking algorithm.

Related: only system font stacks are offered. A webfont would need a
`document.fonts.load()` gate before `renderCarousel` draws, or the export
silently rasterizes the fallback face while the editor shows the real one.

### Known divergence: bridge mat (do not copy it)

`drawBridge` and `BridgeProp` disagree on every part of the bridge's mat. CSS
`border-width` rejects `%`, so the DOM drops the border entirely; `padding: X%`
resolves against the slide's width, not the bridge's; `borderRadius: N%` is
elliptical in CSS but circular in the exporter; and the DOM feeds
`computeImageRect` the outer aspect where the exporter feeds the inner one. Any
bridge with a border or padding therefore downloads differently from how it
looks. Not yet fixed. The photo mat avoids all four by going through
`slotInnerRect` — fix the bridge the same way rather than patching its CSS.
(`textBox.js`'s comment claiming bridges share its slide-width model describes
the intent, not the code.)

### Known divergence: preset captions under photos

`frame.text` captions (`TextSlot`) get no z-index in the DOM, so they paint
under every photo, while the exporter draws them after the photo loop. Invisible
while a caption sits over empty slide — true of every preset that has one — but
a caption over a photo would vanish in the editor and appear in the export. A
preset caption that must sit on a photo goes in `images` as a `kind: 'text'`
slot, which rides the shared stacking order.

### Known divergence: rotation

`edit.rotation` composes differently in the DOM and the exporter. The DOM
rotates about the **image's** centre with pan applied outside the rotation; the
exporter clips to the box, rotates about the **box** centre, then draws at the
pan-offset rect. With `rotation ≠ 0` *and* `pan ≠ 0` these disagree. Pre-existing
and not yet fixed, but the new rotate handle makes it much easier to hit.

### Snapping

`src/lib/snapping.js` is a pure, framework-agnostic snap engine (`getStaticGuides`, `snapMove`, `snapResize`) operating in the same fractional spread-coordinate space bridges use. It's wired up in `Canvas.jsx`'s `BridgeChrome` drag handlers; guide types (slide edge, seam, center, grid, frame, equal-spacing) are color-coded and rendered as temporary lines during a drag.

### State and persistence

Everything lives in one Zustand store (`store.js`), wrapped in `persist`. Only the **frame/layout setup** is auto-persisted to `localStorage` — `src/lib/templates.js`'s `stripPhotoData()` strips out every photo URL and photo-specific crop/zoom/pan/rotation before saving, so refreshing the page restores your layout with empty photo slots rather than storing image data. The same `stripPhotoData()` output is what gets saved as a named "template" (a separate, non-autosaved `localStorage` list) via `saveAsTemplate`/`loadTemplate`. Loading a template remaps every slide/bridge id (`remapIds`) so ids from a previous session never collide with the live project's.

### HEIC/HEIF uploads

`src/lib/imageUpload.js`'s `readImageFile()` is the single upload entry point used by every file input (regular slot photo, bridge photo, replace-photo) in `Canvas.jsx`, `FramePicker.jsx`, and the bridge panel. It detects HEIC/HEIF by extension *and* MIME (case-insensitively, tolerating an empty or `application/octet-stream` MIME), lazily `import()`s `heic2any` only when actually needed, and converts to a full-resolution **PNG** (not JPEG — avoids compounding lossy compression before the photo even reaches export) before handing back a data URL in the same shape every other format uses.

### View zoom

`canvasZoom` (store, 0.25–4, `zoomCanvasBy`/`setCanvasZoom`, ⌘+/⌘−/⌘0 or the
toolbar control) only changes the **drawn size** of a slide in the editor: the
slide box's `height`/`maxHeight` are multiplied by it and past 100% the canvas
scroller takes over. No geometry depends on it — every drag measures the box
with `getBoundingClientRect`, so fractional boxes and the export are identical
at any zoom. It is a view setting: outside `docOf()` (never an undo step),
inside `partialize` (persisted).

### Export formats and resolution

Export defaults to lossless PNG (`store.js`'s `exportFormat`); JPEG is offered but bumped to quality `0.98` since it's inherently lossy. `EXPORT_SLIDE_WIDTH` (1440px) in `renderCarousel.js` is the default export width — Instagram's maximum served width, so nothing is thrown away before upload; slide height is always derived from the project's aspect ratio, never chosen.

The width is now a project setting (`exportWidth`, offered as `EXPORT_WIDTHS`:
1080 / 1440 / 2160) that both the exporter and the preview pass as
`slideWidth`, so the preview stays the same pixels as the download. Raising it
makes the master canvas — `slideWidth * slideCount` wide — much bigger, and a
canvas past the browser's limits does not throw, it comes back **blank**.
`canvasLimitError()` checks the dimensions up front and `renderCarousel` throws
its message, which the download UI already surfaces. Tested in
`store.test.js`. The master canvas context sets `imageSmoothingQuality = 'high'` because the browser default (`'low'`) visibly aliases the large downscales this app does constantly.
