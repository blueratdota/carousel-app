// Frame slots are fractional boxes {x, y, w, h} in 0-1 canvas space, so a
// frame adapts to any project aspect ratio without per-ratio branching.
// See docs/frames-v1.md for the full spec and rationale.

const g = 0.02; // default grid gap
const m = 0.05; // default margin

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
