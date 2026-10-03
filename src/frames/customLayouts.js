// Custom layouts: one slide's arrangement saved as a reusable preset, and the
// share code that carries it between browsers.
//
// A saved layout is an ordinary frame — same fractional `{x,y,w,h}` boxes as
// frames-v1.js — so everything that already renders a frame (the picker's
// thumbnails, setFrame, the exporter, bridgeBoxFromFrame) works on one with no
// special case. Only `frameById` had to learn where to find them.
//
// There is no server, so "sharing" is the layout itself encoded into a string
// someone pastes into their own browser. A layout is tiny — a name and a
// handful of numbers — so base64 of JSON is short enough to paste and needs no
// dependency. The code is self-contained: nothing is fetched to resolve it.

import { effectiveSlotBox, slotLocked, stackedImageSlots } from '../lib/imageEdit.js';

export const CUSTOM_CATEGORY = 'custom';

// Versioned so a future format change can be rejected with a real message
// instead of decoding into nonsense.
const CODE_PREFIX = 'CL1';

const MAX_SLOTS = 40;
const MAX_NAME = 60;
const MAX_CODE = 20000;

// 4 decimals of a slide is well under a pixel at EXPORT_SLIDE_WIDTH, and it
// roughly halves the length of the code people have to paste.
const r4 = (n) => Math.round(n * 1e4) / 1e4;
const box = (b) => ({ x: r4(b.x), y: r4(b.y), w: r4(b.w), h: r4(b.h) });

let seq = 0;
const makeLayoutId = () => `custom-${Date.now().toString(36)}-${(seq++).toString(36)}`;

// Flattens a live slide into a reusable preset: every photo tile it currently
// shows — layout slots and pasted ones alike — at the box it is drawn at, with
// move/resize overrides baked in. Slots are renumbered because the source ids
// ('left', 'extra-1') describe where they came from, not what they now are,
// and captured in paint order so overlapping tiles keep their stacking.
// `lockedFrame` is deliberately not carried over: full-bleed is locked because
// the *preset* must cover the slide, which says nothing about a copy of it.
export function captureLayout(frame, slide, name) {
  return {
    id: makeLayoutId(),
    name: String(name).trim().slice(0, MAX_NAME) || 'Custom layout',
    category: CUSTOM_CATEGORY,
    // Text boxes share the stacking order with photos but are content, not
    // layout — captured as an image slot one would come back as a broken photo
    // tile. A saved layout stays a skeleton of photo boxes.
    // ponytail: dropped, not carried. Capture them (box + style, not the words)
    // if people start saving layouts for their typography.
    images: stackedImageSlots(frame, slide)
      .filter((slot) => slot.kind !== 'text')
      .map((slot, i) => ({
        id: `image-${i + 1}`,
        ...box(slotLocked(frame, slot) ? slot : effectiveSlotBox(slot, slide.imageEdits?.[slot.id])),
        fit: slot.fit ?? 'cover',
        // The mat is layout, not photo data, so it travels with the preset —
        // without this, saving a photo-over-photo slide would come back as a
        // card with no border, i.e. a hard cut over the backdrop.
        ...(cleanMat(slot.mat) ? { mat: cleanMat(slot.mat) } : {}),
      })),
    text: (frame.text ?? []).map((slot, i) => ({
      id: `text-${i + 1}`,
      ...box(slot),
      align: slot.align ?? 'left',
      ...(slot.size ? { size: slot.size } : {}),
    })),
  };
}

// btoa works on binary strings, so a name with an accent or an emoji has to be
// UTF-8 encoded first. URL-safe alphabet and no padding, so the code survives
// being pasted into a chat message or a query string.
function toB64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64(code) {
  const bin = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeLayout(layout) {
  // Short keys, and no id: the importer mints its own so two people sharing a
  // layout back and forth can never overwrite each other's copy.
  return `${CODE_PREFIX}-${toB64(JSON.stringify({ n: layout.name, i: layout.images, t: layout.text }))}`;
}

// Everything below this line treats the code as hostile input: it arrives by
// being pasted from somewhere else entirely, so nothing in it is assumed.
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

function cleanBox(b) {
  // Generous bounds rather than 0..1: a box is allowed to bleed off the slide
  // edge on purpose. These only exist to keep a hand-edited code from
  // producing a box so large it hangs the renderer.
  if (!b || typeof b !== 'object') return null;
  if (!finite(b.x, -4, 5) || !finite(b.y, -4, 5)) return null;
  if (!finite(b.w, 0.001, 4) || !finite(b.h, 0.001, 4)) return null;
  return box(b);
}

// A mat is two small numbers, validated on the way back in like every other
// number here — a share code is pasted from somewhere else entirely. A bad mat
// drops just the mat rather than rejecting the layout: the boxes are still
// perfectly good, and slotInnerRect clamps anything that slips through.
// ponytail: pad/chin only. A mat colour would ride along the same way; nothing
// sets one today, so there is nothing to carry.
function cleanMat(m) {
  if (!m || typeof m !== 'object') return null;
  if (!finite(m.pad, 0, 0.45)) return null;
  if (m.chin !== undefined && !finite(m.chin, 0, 2)) return null;
  return { pad: r4(m.pad), ...(m.chin !== undefined ? { chin: r4(m.chin) } : {}) };
}

export function decodeLayout(code) {
  const raw = String(code ?? '').trim();
  if (!raw) throw new Error('Paste a layout code first.');
  if (raw.length > MAX_CODE) throw new Error('That code is too long to be a layout.');
  const [prefix, ...rest] = raw.split('-');
  if (prefix !== CODE_PREFIX || !rest.length) {
    throw new Error(`That does not look like a layout code (it should start with "${CODE_PREFIX}-").`);
  }

  let data;
  try {
    data = JSON.parse(fromB64(rest.join('-')));
  } catch {
    throw new Error('That layout code is damaged — check it was copied whole.');
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.i)) {
    throw new Error('That layout code is damaged — check it was copied whole.');
  }
  if (data.i.length > MAX_SLOTS || (Array.isArray(data.t) && data.t.length > MAX_SLOTS)) {
    throw new Error('That layout has too many layers.');
  }

  const images = [];
  for (const slot of data.i) {
    const b = cleanBox(slot);
    if (!b) throw new Error('That layout code is damaged — one of its layers is invalid.');
    const mat = cleanMat(slot.mat);
    images.push({
      id: `image-${images.length + 1}`,
      ...b,
      fit: slot.fit === 'contain' ? 'contain' : 'cover',
      ...(mat ? { mat } : {}),
    });
  }
  if (!images.length) throw new Error('That layout has no photo layers.');

  const text = [];
  for (const slot of Array.isArray(data.t) ? data.t : []) {
    const b = cleanBox(slot);
    if (!b) continue; // a bad caption box is not worth rejecting the whole layout for
    text.push({
      id: `text-${text.length + 1}`,
      ...b,
      align: ['left', 'center', 'right'].includes(slot.align) ? slot.align : 'left',
      ...(typeof slot.size === 'string' ? { size: slot.size.slice(0, 20) } : {}),
    });
  }

  return {
    id: makeLayoutId(),
    name: (typeof data.n === 'string' ? data.n : '').trim().slice(0, MAX_NAME) || 'Shared layout',
    category: CUSTOM_CATEGORY,
    images,
    text,
  };
}
