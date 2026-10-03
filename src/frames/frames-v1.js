// Frame slots are fractional boxes {x, y, w, h} in 0-1 canvas space, so a
// frame adapts to any project aspect ratio without per-ratio branching.
// See docs/frames-v1.md for the full spec and rationale.

const g = 0.02; // default grid gap
const m = 0.05; // default margin

// A polaroid card is white on a white slide, so it needs no styling at all —
// it *is* the empty slide showing through. Given the card's outer box, this
// returns the photo box inside it: an even mat of `p` on the sides and top,
// and a chin of 4p below (the real Polaroid 600 proportion). Photo sizes are
// picked to come out square at the default 4:5; like every other frame here
// they stretch with the project ratio rather than branching on it.
const polaroid = (id, x, y, w, h, p) => ({
  id,
  x: x + p,
  y: y + p,
  w: w - 2 * p,
  h: h - 5 * p,
  fit: 'cover',
});

// A card laid OVER another photo needs its own white border, because there is
// no empty slide showing through to be the card any more — that is the whole
// difference between these presets and the polaroid ones above. `mat.pad` is
// every edge and `mat.chin` the bottom edge on its own, both as fractions of
// the card's WIDTH, so the mat keeps its proportions when the card is resized.
// chin = 4 * pad is the real Polaroid 600 proportion, the same one polaroid()
// bakes into its geometry.
const MAT_PAD = 0.055;
const matted = (id, x, y, w, h, mat) => ({ id, x, y, w, h, fit: 'cover', mat });

// The backdrop of an overlay preset. `locked` for the same reason full-bleed is
// locked — a backdrop that does not cover the slide is not a backdrop — while
// the card on top stays draggable, which a per-frame lockedFrame could not say.
const backdrop = { id: 'back', x: 0, y: 0, w: 1, h: 1, fit: 'cover', locked: true };

export const FRAMES = [
  {
    id: 'full-bleed',
    name: 'Full bleed',
    category: '1-photo',
    // The photo frame always covers the whole slide by definition — frame
    // move/resize is disabled so it can never be dragged into a partial-
    // coverage state. Image zoom/pan (crop) editing is unaffected.
    lockedFrame: true,
    images: [{ id: 'image', x: 0, y: 0, w: 1, h: 1, fit: 'cover' }],
    text: [],
  },
  {
    id: 'equal-margins',
    name: 'Equal margins',
    category: '1-photo',
    images: [{ id: 'image', x: m, y: m, w: 1 - 2 * m, h: 1 - 2 * m, fit: 'cover' }],
    text: [],
  },
  {
    id: 'image-above-text-below',
    name: 'Image above, text below',
    category: '1-photo',
    images: [{ id: 'image', x: 0, y: 0, w: 1, h: 0.7, fit: 'cover' }],
    text: [{ id: 'text', x: 0.05, y: 0.73, w: 0.9, h: 0.22, align: 'left' }],
  },
  {
    id: 'text-above-image-below',
    name: 'Text above, image below',
    category: '1-photo',
    images: [{ id: 'image', x: 0, y: 0.3, w: 1, h: 0.7, fit: 'cover' }],
    text: [{ id: 'text', x: 0.05, y: 0.05, w: 0.9, h: 0.22, align: 'left' }],
  },
  {
    id: 'centered-whitespace',
    name: 'Centered image with whitespace',
    category: '1-photo',
    images: [{ id: 'image', x: 0.15, y: 0.15, w: 0.7, h: 0.7, fit: 'contain' }],
    text: [],
  },
  {
    id: 'vertical-split',
    name: 'Vertical split',
    category: '2-photo',
    images: [
      { id: 'left', x: 0, y: 0, w: 0.5 - g / 2, h: 1, fit: 'cover' },
      { id: 'right', x: 0.5 + g / 2, y: 0, w: 0.5 - g / 2, h: 1, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'horizontal-split',
    name: 'Horizontal split',
    category: '2-photo',
    images: [
      { id: 'top', x: 0, y: 0, w: 1, h: 0.5 - g / 2, fit: 'cover' },
      { id: 'bottom', x: 0, y: 0.5 + g / 2, w: 1, h: 0.5 - g / 2, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'large-small',
    name: 'Large image with small supporting image',
    category: '2-photo',
    images: [
      { id: 'large', x: 0, y: 0, w: 0.65, h: 1, fit: 'cover' },
      { id: 'small', x: 0.65 + 0.03, y: 0, w: 0.35 - 0.03, h: 0.4, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'three-photo-grid',
    name: 'Three-photo grid',
    category: '3-photo',
    images: [
      { id: 'top', x: 0, y: 0, w: 1, h: 0.6 - g / 2, fit: 'cover' },
      { id: 'bottomLeft', x: 0, y: 0.6 + g / 2, w: 0.5 - g / 2, h: 0.4 - g / 2, fit: 'cover' },
      { id: 'bottomRight', x: 0.5 + g / 2, y: 0.6 + g / 2, w: 0.5 - g / 2, h: 0.4 - g / 2, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'four-photo-grid',
    name: 'Four-photo grid',
    category: '4-photo',
    images: [
      { id: 'topLeft', x: 0, y: 0, w: 0.5 - g / 2, h: 0.5 - g / 2, fit: 'cover' },
      { id: 'topRight', x: 0.5 + g / 2, y: 0, w: 0.5 - g / 2, h: 0.5 - g / 2, fit: 'cover' },
      { id: 'bottomLeft', x: 0, y: 0.5 + g / 2, w: 0.5 - g / 2, h: 0.5 - g / 2, fit: 'cover' },
      { id: 'bottomRight', x: 0.5 + g / 2, y: 0.5 + g / 2, w: 0.5 - g / 2, h: 0.5 - g / 2, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'wide-narrow',
    name: 'Wide + narrow column',
    category: '2-photo',
    images: [
      { id: 'large', x: 0, y: 0, w: 0.65 - g / 2, h: 1, fit: 'cover' },
      { id: 'small', x: 0.65 + g / 2, y: 0, w: 0.35 - g / 2, h: 1, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'tall-short',
    name: 'Tall + short row',
    category: '2-photo',
    images: [
      { id: 'top', x: 0, y: 0, w: 1, h: 0.68 - g / 2, fit: 'cover' },
      { id: 'bottom', x: 0, y: 0.68 + g / 2, w: 1, h: 0.32 - g / 2, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'three-column',
    name: 'Three columns',
    category: '3-photo',
    images: [
      { id: 'left', x: 0, y: 0, w: (1 - 2 * g) / 3, h: 1, fit: 'cover' },
      { id: 'middle', x: (1 - 2 * g) / 3 + g, y: 0, w: (1 - 2 * g) / 3, h: 1, fit: 'cover' },
      { id: 'right', x: 2 * ((1 - 2 * g) / 3 + g), y: 0, w: (1 - 2 * g) / 3, h: 1, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'three-row',
    name: 'Three rows',
    category: '3-photo',
    images: [
      { id: 'top', x: 0, y: 0, w: 1, h: (1 - 2 * g) / 3, fit: 'cover' },
      { id: 'middle', x: 0, y: (1 - 2 * g) / 3 + g, w: 1, h: (1 - 2 * g) / 3, fit: 'cover' },
      { id: 'bottom', x: 0, y: 2 * ((1 - 2 * g) / 3 + g), w: 1, h: (1 - 2 * g) / 3, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'big-left-two-right',
    name: 'Big left, two right',
    category: '3-photo',
    images: [
      { id: 'large', x: 0, y: 0, w: 0.6 - g / 2, h: 1, fit: 'cover' },
      { id: 'topRight', x: 0.6 + g / 2, y: 0, w: 0.4 - g / 2, h: 0.5 - g / 2, fit: 'cover' },
      { id: 'bottomRight', x: 0.6 + g / 2, y: 0.5 + g / 2, w: 0.4 - g / 2, h: 0.5 - g / 2, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'two-top-one-bottom',
    name: 'Two top, one bottom',
    category: '3-photo',
    images: [
      { id: 'topLeft', x: 0, y: 0, w: 0.5 - g / 2, h: 0.4 - g / 2, fit: 'cover' },
      { id: 'topRight', x: 0.5 + g / 2, y: 0, w: 0.5 - g / 2, h: 0.4 - g / 2, fit: 'cover' },
      { id: 'bottom', x: 0, y: 0.4 + g / 2, w: 1, h: 0.6 - g / 2, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'four-column',
    name: 'Four columns',
    category: '4-photo',
    images: [
      { id: 'left', x: 0, y: 0, w: (1 - 3 * g) / 4, h: 1, fit: 'cover' },
      { id: 'midLeft', x: (1 - 3 * g) / 4 + g, y: 0, w: (1 - 3 * g) / 4, h: 1, fit: 'cover' },
      { id: 'midRight', x: 2 * ((1 - 3 * g) / 4 + g), y: 0, w: (1 - 3 * g) / 4, h: 1, fit: 'cover' },
      { id: 'right', x: 3 * ((1 - 3 * g) / 4 + g), y: 0, w: (1 - 3 * g) / 4, h: 1, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'four-row',
    name: 'Four rows',
    category: '4-photo',
    images: [
      { id: 'top', x: 0, y: 0, w: 1, h: (1 - 3 * g) / 4, fit: 'cover' },
      { id: 'midTop', x: 0, y: (1 - 3 * g) / 4 + g, w: 1, h: (1 - 3 * g) / 4, fit: 'cover' },
      { id: 'midBottom', x: 0, y: 2 * ((1 - 3 * g) / 4 + g), w: 1, h: (1 - 3 * g) / 4, fit: 'cover' },
      { id: 'bottom', x: 0, y: 3 * ((1 - 3 * g) / 4 + g), w: 1, h: (1 - 3 * g) / 4, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'one-big-three-strip',
    name: 'Hero + strip of three',
    category: '4-photo',
    images: [
      { id: 'large', x: 0, y: 0, w: 1, h: 0.65 - g / 2, fit: 'cover' },
      { id: 'left', x: 0, y: 0.65 + g / 2, w: (1 - 2 * g) / 3, h: 0.35 - g / 2, fit: 'cover' },
      { id: 'middle', x: (1 - 2 * g) / 3 + g, y: 0.65 + g / 2, w: (1 - 2 * g) / 3, h: 0.35 - g / 2, fit: 'cover' },
      { id: 'right', x: 2 * ((1 - 2 * g) / 3 + g), y: 0.65 + g / 2, w: (1 - 2 * g) / 3, h: 0.35 - g / 2, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'six-photo-grid',
    name: 'Six-photo grid (2×3)',
    category: '4-photo',
    images: [
      { id: 'topLeft', x: 0, y: 0, w: 0.5 - g / 2, h: (1 - 2 * g) / 3, fit: 'cover' },
      { id: 'topRight', x: 0.5 + g / 2, y: 0, w: 0.5 - g / 2, h: (1 - 2 * g) / 3, fit: 'cover' },
      { id: 'midLeft', x: 0, y: (1 - 2 * g) / 3 + g, w: 0.5 - g / 2, h: (1 - 2 * g) / 3, fit: 'cover' },
      { id: 'midRight', x: 0.5 + g / 2, y: (1 - 2 * g) / 3 + g, w: 0.5 - g / 2, h: (1 - 2 * g) / 3, fit: 'cover' },
      { id: 'bottomLeft', x: 0, y: 2 * ((1 - 2 * g) / 3 + g), w: 0.5 - g / 2, h: (1 - 2 * g) / 3, fit: 'cover' },
      { id: 'bottomRight', x: 0.5 + g / 2, y: 2 * ((1 - 2 * g) / 3 + g), w: 0.5 - g / 2, h: (1 - 2 * g) / 3, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'inset-margins-grid',
    name: 'Four-photo grid with margins',
    category: '4-photo',
    images: [
      { id: 'topLeft', x: m, y: m, w: (1 - 2 * m - g) / 2, h: (1 - 2 * m - g) / 2, fit: 'cover' },
      { id: 'topRight', x: m + (1 - 2 * m - g) / 2 + g, y: m, w: (1 - 2 * m - g) / 2, h: (1 - 2 * m - g) / 2, fit: 'cover' },
      { id: 'bottomLeft', x: m, y: m + (1 - 2 * m - g) / 2 + g, w: (1 - 2 * m - g) / 2, h: (1 - 2 * m - g) / 2, fit: 'cover' },
      { id: 'bottomRight', x: m + (1 - 2 * m - g) / 2 + g, y: m + (1 - 2 * m - g) / 2 + g, w: (1 - 2 * m - g) / 2, h: (1 - 2 * m - g) / 2, fit: 'cover' },
    ],
    text: [],
  },
  {
    id: 'polaroid-single',
    name: 'Polaroid',
    category: 'polaroid',
    images: [polaroid('image', 0.1, 0.08, 0.8, 0.84, 0.045)],
    // The chin is what the caption is for — but nothing rasterizes text yet, so
    // it shows in the editor only. See the renderCarousel note in CLAUDE.md.
    text: [{ id: 'text', x: 0.155, y: 0.755, w: 0.69, h: 0.13, align: 'center' }],
  },
  {
    id: 'polaroid-portrait',
    name: 'Polaroid (portrait)',
    category: 'polaroid',
    // Same card width and same mat as polaroid-single — only the card is taller,
    // so the photo comes out portrait (4:5) instead of square. Kept identical on
    // purpose: switching between the two should move the photo, not the margins.
    images: [polaroid('image', 0.1, 0.03, 0.8, 0.94, 0.045)],
    text: [{ id: 'text', x: 0.155, y: 0.805, w: 0.69, h: 0.13, align: 'center' }],
  },
  {
    id: 'polaroid-pair',
    name: 'Two polaroids',
    category: 'polaroid',
    images: [
      polaroid('left', 0.05, 0.28, 0.42, 0.438, 0.03),
      polaroid('right', 0.53, 0.28, 0.42, 0.438, 0.03),
    ],
    text: [],
  },
  {
    id: 'polaroid-grid',
    name: 'Four polaroids',
    category: 'polaroid',
    images: [
      polaroid('topLeft', 0.04, 0.04, 0.44, 0.437, 0.025),
      polaroid('topRight', 0.52, 0.04, 0.44, 0.437, 0.025),
      polaroid('bottomLeft', 0.04, 0.52, 0.44, 0.437, 0.025),
      polaroid('bottomRight', 0.52, 0.52, 0.44, 0.437, 0.025),
    ],
    text: [],
  },
  {
    id: 'polaroid-stack',
    name: 'Stacked polaroids',
    category: 'polaroid',
    // Two cards thrown down at an offset, the lower-right one over the
    // upper-left one's chin. The cards really do overlap; the *photos*
    // deliberately do not, because both cards are white on a white slide and an
    // overlapped photo would be the only thing that reads as a seam.
    // `back` is listed first so the stable sort in stackedImageSlots paints
    // `front` on top — same order the exporter draws in.
    images: [
      polaroid('back', 0.04, 0.023, 0.54, 0.5272, 0.028),
      polaroid('front', 0.42, 0.45, 0.54, 0.5272, 0.028),
    ],
    text: [],
  },
  {
    id: 'polaroid-stack-caption',
    name: 'Stacked polaroids + caption',
    category: 'polaroid',
    // Same stack, shrunk to clear a caption band across the bottom.
    images: [
      polaroid('back', 0.08, 0.02, 0.44, 0.4268, 0.022),
      polaroid('front', 0.48, 0.3528, 0.44, 0.4268, 0.022),
    ],
    text: [{ id: 'text', x: 0.1, y: 0.81, w: 0.8, h: 0.15, align: 'center' }],
  },
  {
    id: 'overlay-inset',
    name: 'Full bleed + inset card',
    category: 'overlay',
    // Overlapping is the POINT of these presets, not the arithmetic slip the
    // no-overlap rule normally catches. See frames-v1.test.js.
    allowOverlap: true,
    images: [backdrop, matted('front', 0.16, 0.26, 0.68, 0.48, { pad: 0.03 })],
    text: [],
  },
  {
    id: 'overlay-polaroid',
    name: 'Full bleed + polaroid',
    category: 'overlay',
    allowOverlap: true,
    // h solved so the opening comes out square at 4:5 with a 4x chin.
    images: [backdrop, matted('card', 0.2, 0.22, 0.6, 0.559, { pad: MAT_PAD, chin: 4 * MAT_PAD })],
    text: [],
  },
  {
    id: 'overlay-polaroid-caption',
    name: 'Full bleed + polaroid, caption',
    category: 'overlay',
    allowOverlap: true,
    images: [
      backdrop,
      matted('card', 0.2, 0.22, 0.6, 0.559, { pad: MAT_PAD, chin: 4 * MAT_PAD }),
      // The caption is a `kind: 'text'` slot in `images`, NOT a frame.text
      // caption. frame.text has no z-index in the DOM, so it paints under every
      // photo — invisible today because a chin is empty slide, but over a
      // backdrop the card would hide it in the editor while the export drew it
      // on top. A kind:'text' slot rides the one shared stacking order both
      // renderers already walk, so it is simply correct.
      { id: 'caption', kind: 'text', x: 0.233, y: 0.682, w: 0.534, h: 0.085, align: 'center', fontSize: 0.03 },
    ],
    text: [],
  },
  {
    id: 'panorama-left',
    name: 'Panorama (left half)',
    category: 'panorama',
    images: [{ id: 'image', x: 0, y: 0, w: 1, h: 1, fit: 'cover', objectPosition: 'left center' }],
    text: [],
  },
  {
    id: 'panorama-right',
    name: 'Panorama (right half)',
    category: 'panorama',
    images: [{ id: 'image', x: 0, y: 0, w: 1, h: 1, fit: 'cover', objectPosition: 'right center' }],
    text: [],
  },
  {
    id: 'cover-title',
    name: 'Cover / title',
    category: 'text',
    images: [],
    text: [{ id: 'text', x: 0.1, y: 0.35, w: 0.8, h: 0.3, align: 'center', size: 'large' }],
  },
  {
    id: 'quote',
    name: 'Quote',
    category: 'text',
    images: [],
    text: [{ id: 'text', x: 0.1, y: 0.3, w: 0.8, h: 0.4, align: 'center', size: 'quote' }],
  },
];

// A bridge is a single photo whose box lives in *spread* coordinates — x runs
// 0..2 across both slides, y stays 0..1 — so a layout preset applies to one by
// taking the frame's biggest photo slot and stretching it over the spread's
// width. Biggest rather than first because that is the slot a one-photo frame
// preset is "about" (the hero in Hero + strip of three, not the strip).
// Text-only frames have no photo slot, so they have nothing to give a bridge.
export function bridgeBoxFromFrame(frame) {
  const slot = frame.images.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a), frame.images[0]);
  return slot && { x: slot.x * 2, y: slot.y, w: slot.w * 2, h: slot.h };
}
