# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

An Instagram carousel maker: React + Vite + Tailwind v4 + Zustand. Users pick a project aspect ratio, build slides from a library of fractional-box "frames," crop/pan/zoom photos non-destructively, optionally bridge a photo across the seam between two adjacent slides, and export all slides as a ZIP of pixel-matched images. See `instagram-carousel-maker-plan.md` for the original product spec and `docs/frames-v1.md` for the frame-slot spec/conventions (fractional `{x,y,w,h}` boxes, `gap`/`margin` conventions, per-frame ratio adaptation notes).

## Commands

- `npm run dev` — start the Vite dev server
- `npm run build` — production build (also the fastest way to typecheck-by-compile; this is a plain JS/JSX project with no TypeScript, so `vite build` completion is the main correctness signal besides tests)
- `npm run preview` — serve the production build locally
- `npm test` — runs `node --test src/**/*.test.js`. There's currently one test file (`src/frames/frames-v1.test.js`), written as a plain assert script (not `node:test`'s `test()` blocks) — `node --test` still picks it up and reports pass/fail. Run it directly with `node src/frames/frames-v1.test.js` when iterating.

No lint script is configured.

## Architecture

### The core invariant: one renderer, many consumers

`src/lib/renderCarousel.js` (`renderCarousel()` + `sliceSlides()`) is the **single source of truth** for what a slide looks like. It draws every slide's frame photos and every bridge photo onto one canvas-wide "master" strip, then slices it into per-slide canvases. Everything that needs to show or export final pixels calls this same pair of functions instead of re-deriving layout:
- `CarouselPreview.jsx` (continuous swipeable preview)
- `exportBridge.js` (`exportBridgePair`, the two-slide export from the bridge editor)
- `exportZip.js` (`downloadAllSlides`, the "Download all" ZIP)

The main editor (`Canvas.jsx`) and the bridge editor (`BridgeEditor.jsx`) render the *same* data with DOM/CSS instead of canvas (so they stay interactive/editable), but use the exact same geometry and image-fit math (`src/lib/imageEdit.js`) — never a separately-computed layout. When adding a new place that needs to show slide content, reuse `renderCarousel`/`sliceSlides` (for a static raster) or `SlideContent` from `Canvas.jsx` (for an interactive/DOM view) rather than inventing new positioning math.

### Frames are fractional boxes

`src/frames/frames-v1.js` defines frame presets as arrays of `{x, y, w, h}` boxes in `0–1` space relative to the slide canvas — this is what makes one frame definition work across every aspect ratio with no per-ratio branching. `frameById()` looks one up; `frame.lockedFrame: true` (currently only `full-bleed`) means that frame's box can never be resized/moved by the user — it always renders at its literal defined geometry, ignoring any saved override, because a full-bleed frame by definition must cover the whole slide.

### Frame transform vs. image transform (non-destructive editing)

For a regular slide photo, two independent things are stored per slot in `slide.imageEdits[slotId]`:
- **Frame transform** — `frameOverride: {x,y,w,h}`, an optional override of the frame's default slot box (move/resize the frame itself).
- **Image transform** — `zoom, panX, panY, rotation, fitMode` (`'fill'` = cover/crop, `'fit'` = contain/letterbox), which say how the *original, untouched* photo is drawn inside that box.

Resizing the frame never touches the crop, and vice versa. `computeImageRect(boxAspect, imgAspect, edit)` in `imageEdit.js` is the shared formula for both: it returns the drawn-image rect as a fraction of the box, so the exact same numbers apply whether multiplied by CSS `%` (DOM) or by real export pixels (canvas) — this is what keeps editor/preview/export pixel-identical. On first upload, a slot is seeded with `fitMode: 'fit'` pre-zoomed to *look* like an old-style `fill` crop (see the comment in `Canvas.jsx`'s `onImgLoad`), so the user can always zoom back out to recover parts of the photo that a plain cover-crop would have permanently hidden — nothing is ever destructively cropped; the original photo URL is always what's stored and re-drawn.

Bridge photos (`store.js`'s `bridges` array) use the same `computeImageRect`/fill-fit model for their crop, plus their own frame styling (`cornerRadius`, `borderWidth`, `borderColor`, `padding`, `lockAspectRatio`) — but unlike regular frames, a bridge's `rotation` rotates the *whole prop* (frame + border + photo together), not just the photo content inside a fixed frame. See the comments in `renderCarousel.js`'s `drawBridge()` vs. the regular-photo drawing loop for exactly how the clip-then-rotate order differs between the two.

### Bridges: one photo shared across a seam

A bridge (`addOrOpenBridge`, `updateBridge`, etc. in `store.js`) is a photo that spans the boundary between two *adjacent* slides, positioned in a combined-spread coordinate space where `x/y/w/h/rotation` are fractions of **one slide's** width/height — so `x=0` is the left slide's left edge, `x=1` is the seam, `x=2` is the right slide's right edge, regardless of which two slides it's attached to. `BridgeEditor.jsx` is the dedicated modal for editing one bridge; it renders the two affected slides' *final composited output* (including any other bridges touching them, e.g. Bridge A still showing in Slide 2 while Bridge B is being edited) as a non-interactive clipped background layer, with the active bridge drawn separately, unclipped, on top with its own move/resize/rotate handles — this split is why `SlideContent` in `Canvas.jsx` takes optional `leftBridge`/`rightBridge` props (only ever the *other* bridges, never the one currently being edited, to avoid double-rendering).

### Snapping

`src/lib/snapping.js` is a pure, framework-agnostic snap engine (`getStaticGuides`, `snapMove`, `snapResize`) operating in the same fractional spread-coordinate space bridges use. It's wired up in `BridgeEditor.jsx`'s drag handlers; guide types (slide edge, seam, center, grid, frame, equal-spacing) are color-coded and rendered as temporary lines during a drag.

### State and persistence

Everything lives in one Zustand store (`store.js`), wrapped in `persist`. Only the **frame/layout setup** is auto-persisted to `localStorage` — `src/lib/templates.js`'s `stripPhotoData()` strips out every photo URL and photo-specific crop/zoom/pan/rotation before saving, so refreshing the page restores your layout with empty photo slots rather than storing image data. The same `stripPhotoData()` output is what gets saved as a named "template" (a separate, non-autosaved `localStorage` list) via `saveAsTemplate`/`loadTemplate`. Loading a template remaps every slide/bridge id (`remapIds`) so ids from a previous session never collide with the live project's.

### HEIC/HEIF uploads

`src/lib/imageUpload.js`'s `readImageFile()` is the single upload entry point used by every file input (regular slot photo, bridge photo, replace-photo) in `Canvas.jsx`, `FramePicker.jsx`, and `BridgeEditor.jsx`. It detects HEIC/HEIF by extension *and* MIME (case-insensitively, tolerating an empty or `application/octet-stream` MIME), lazily `import()`s `heic2any` only when actually needed, and converts to a full-resolution **PNG** (not JPEG — avoids compounding lossy compression before the photo even reaches export) before handing back a data URL in the same shape every other format uses.

### Export formats

Export defaults to lossless PNG (`store.js`'s `exportFormat`); JPEG is offered but bumped to quality `0.98` since it's inherently lossy. `EXPORT_SLIDE_WIDTH` (1080px) in `renderCarousel.js` is the fixed export width; slide height is derived from the project's aspect ratio.
