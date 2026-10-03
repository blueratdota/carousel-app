# First 12 Frame Variations

Spec for the plan's "Recommended Next Step." Covers slot structure, default
spacing, image behavior, text support, and ratio adaptation for each frame.

## Conventions

- All slots are defined as **fractional boxes** `{x, y, w, h}` in `0–1` space
  relative to the slide canvas. This is what makes a frame adapt to 4:5, 1:1,
  and 9:16 automatically — no per-ratio branching needed. A frame only needs
  ratio-specific overrides when the layout would look broken at an extreme
  (called out per-frame below; only one frame needs this for the first 12).
- `gap` / `margin` are also fractional (of the shorter canvas side), so they
  scale with slide size instead of using fixed px.
- `fit` describes default image behavior: `cover` (fill slot, crop overflow)
  or `contain` (letterbox, no crop). All default to `cover` — it's the
  common case for a photo grid; `contain` is a per-image override the user
  picks later, not a frame concern.
- **No two photo slots in a preset may overlap** (enforced by
  `frames-v1.test.js`) — in a tiling layout an overlap is an arithmetic slip.
  A frame that overlaps on purpose sets `allowOverlap: true`; the test then
  requires that it *does* overlap, so the flag can't be copied on blindly.
  Paint order is array order, so list the backdrop first.
- An image slot may carry `mat: { pad, chin?, color? }` — a border around the
  photo, painted by both renderers via `slotInnerRect()` in `imageEdit.js`.
  `pad` is every edge, `chin` replaces it on the bottom edge (defaults to
  `pad`), both as fractions of the **slot's own width**; `color` defaults to
  white. The slot box is the *outer* card. Needed whenever a card sits over
  another photo, since there is no white slide showing through to be the card.
- An image slot may set `locked: true` to pin just that slot (a photo-over-photo
  backdrop), where the frame-wide `lockedFrame` would freeze the card too.
- A preset caption that must stack *above* a photo goes in `images` as a
  `kind: 'text'` slot, not in `text`: `text` slots have no z-index in the
  editor and paint under every photo.

| # | Frame | Category | Slots | Default gap | Default margin | Text |
|---|-------|----------|-------|-------------:|----------------:|------|
| 1 | Full bleed | 1 photo | 1 image, full canvas | 0 | 0 | none |
| 2 | Equal margins | 1 photo | 1 image, inset | — | 0.05 | none |
| 3 | Image above / text below | 1 photo | 1 image (top 70%), 1 text (bottom 30%) | 0.03 | 0.05 | 1 block, bottom |
| 4 | Text above / image below | 1 photo | 1 text (top 30%), 1 image (bottom 70%) | 0.03 | 0.05 | 1 block, top |
| 5 | Centered with whitespace | 1 photo | 1 image, centered, 70% of shorter side | — | 0.15 | none |
| 6 | Vertical split | 2 photo | 2 images, left/right halves | 0.02 | 0 | none |
| 7 | Horizontal split | 2 photo | 2 images, top/bottom halves | 0.02 | 0 | none |
| 8 | Large + small | 2 photo | 1 image 65% area, 1 image 35% area, corner-anchored | 0.03 | 0.03 | none |
| 9 | Three-photo grid | 3 photo | 1 large (top, 60%) + 2 small (bottom row) | 0.02 | 0.02 | none |
| 10 | Four-photo grid | 4 photo | 2×2 equal grid | 0.02 | 0.02 | none |
| 11 | Cover / title | Text | 0 images | — | 0.1 | 1 block, centered, large |
| 12 | Quote | Text | 0 images | — | 0.12 | 1 block, centered, quote style |

## Per-frame detail

### 1. Full bleed
- Slots: `image: {x:0, y:0, w:1, h:1}`
- Fit: cover, no crop anchor override (defaults to center)
- Ratio adaptation: none needed — full-bleed is ratio-agnostic by definition.

### 2. Equal margins
- Slots: `image: {x:m, y:m, w:1-2m, h:1-2m}` where `m = 0.05`
- Ratio adaptation: none.

### 3. Image above / text below
- Slots: `image: {x:0, y:0, w:1, h:0.7}`, `text: {x:0.05, y:0.73, w:0.9, h:0.22}`
- Text: single block, bottom-anchored, left-aligned by default.
- Ratio adaptation: at 9:16 the image region is tall enough that `cover`
  crops aggressively — allow the user's per-image crop to override, no frame
  change required.

### 4. Text above / image below
- Slots: `text: {x:0.05, y:0.05, w:0.9, h:0.22}`, `image: {x:0, y:0.3, w:1, h:0.7}`
- Mirror of #3.

### 5. Centered image with whitespace
- Slots: `image: {x:0.15, y:0.15, w:0.7, h:0.7}`
- Fit: contain preferred over cover here (whitespace is the point) — default
  still `cover` per convention above, but this is the one frame where
  flipping the per-image fit to `contain` is the expected common case.

### 6. Vertical split
- Slots: `left: {x:0, y:0, w:0.5-g/2, h:1}`, `right: {x:0.5+g/2, y:0, w:0.5-g/2, h:1}`, `g = 0.02`
- Ratio adaptation: none — each half keeps the full slide height regardless
  of ratio.

### 7. Horizontal split
- Slots: mirror of #6 on the y-axis.
- Ratio adaptation: at 9:16 each half becomes a very short wide strip;
  acceptable for MVP, flagged as the one case worth revisiting post-MVP.

### 8. Large + small supporting image
- Slots: `large: {x:0, y:0, w:0.65, h:1}`, `small: {x:0.65+g, y:0, w:0.35-g, h:0.4}` anchored top-right of the remaining column, `g = 0.03`
- Ratio adaptation: none.

### 9. Three-photo grid
- Slots: `top: {x:0, y:0, w:1, h:0.6-g/2}`, `bottomLeft: {x:0, y:0.6+g/2, w:0.5-g/2, h:0.4-g/2}`, `bottomRight: {x:0.5+g/2, y:0.6+g/2, w:0.5-g/2, h:0.4-g/2}`, `g = 0.02`

### 10. Four-photo grid
- Slots: 2×2, each `{w:0.5-g/2, h:0.5-g/2}` at the four quadrant origins, `g = 0.02`

### 11. Cover / title
- Slots: `text: {x:0.1, y:0.35, w:0.8, h:0.3}`, centered alignment, large default font size.
- No image slot — this is a text-focused frame per the plan.

### 12. Quote
- Slots: `text: {x:0.1, y:0.3, w:0.8, h:0.4}`, centered, quote styling (larger
  line height, optional quotation marks handled by theme, not the frame).

## What's deliberately excluded from v1

Polaroid, offset image, overlapping images, stacked photos, before/after,
film strip, scrapbook, collage, location/date, chapter divider, closing
message, and call-to-action are all in the plan's full list but not in this
first 12 — they're compositions of the same slot-and-text primitives above
and can be added once the editor actually renders these 12. No frame engine
changes anticipated for adding them later.
