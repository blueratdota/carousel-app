// Shared text model for the DOM editor and the canvas exporter. Everything the
// two must agree on — the font string, the padding, where lines break — lives
// here and nowhere else, exactly as computeImageRect does for photos. A text
// box that wrapped differently in the editor than in the export would be the
// same class of bug as a photo that cropped differently.

// fontSize/lineHeight are fractions of the SLIDE WIDTH, not px. The editor
// slide has no fixed CSS width (it is aspect-ratio + height:100%), so there is
// no constant that converts editor px to export px. Storing a fraction is what
// makes the question go away: the canvas multiplies by 1440, the DOM multiplies
// by the slide's own width via `cqw`. Same model as bridge.borderWidth/padding.
export const DEFAULT_TEXT_STYLE = {
  fontFamily: 'sans',
  fontSize: 0.05,
  fontWeight: 400,
  italic: false,
  align: 'left',
  lineHeight: 1.25,
  color: '#111111',
  background: null, // null = transparent
};

// One stack per entry, used verbatim as both `ctx.font`'s family list and the
// DOM's font-family — if these two ever differed the wrap points would drift.
// ponytail: system stacks only. A webfont needs a document.fonts.load() gate
// before renderCarousel draws, or the export silently rasterizes the fallback
// face while the editor shows the real one. Add the gate with the first webfont.
export const FONTS = [
  { id: 'sans', label: 'Sans', stack: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  { id: 'serif', label: 'Serif', stack: 'Georgia, "Times New Roman", Times, serif' },
  { id: 'mono', label: 'Mono', stack: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace' },
  { id: 'display', label: 'Display', stack: 'Impact, "Arial Narrow Bold", "Helvetica Neue", sans-serif' },
];

export const fontStack = (id) => (FONTS.find((f) => f.id === id) ?? FONTS[0]).stack;

// Inset between the box edge and the glyphs, as a fraction of slide width so it
// scales with everything else. Without it a background colour touches the text.
export const TEXT_PAD = 0.012;

// Fills in every default so consumers never have to `?? something` a style
// field. Slots carry geometry keys too; harmless, nothing here reads them.
export const textStyle = (slot) => ({ ...DEFAULT_TEXT_STYLE, ...slot });

// The CSS/canvas font shorthand. `slidePx` is the slide's width in the caller's
// pixel space — EXPORT_SLIDE_WIDTH on the canvas, the measured slide width in
// the DOM — and is the only thing that differs between the two consumers.
export function fontCSS(style, slidePx) {
  const s = textStyle(style);
  return `${s.italic ? 'italic ' : ''}${s.fontWeight} ${s.fontSize * slidePx}px ${fontStack(s.fontFamily)}`;
}

// React style shared by the read-only div and the editing textarea, so
// switching between them cannot shift a single glyph. `cqw` is 1% of the
// slide's inline size, which makes the DOM text track the slide live with no
// measuring and no resize listener — it requires `container-type: inline-size`
// on the slide box in Canvas.jsx.
export function textBoxDOMStyle(slot) {
  const s = textStyle(slot);
  return {
    fontFamily: fontStack(s.fontFamily),
    fontSize: `${s.fontSize * 100}cqw`,
    fontWeight: s.fontWeight,
    fontStyle: s.italic ? 'italic' : 'normal',
    lineHeight: s.lineHeight,
    textAlign: s.align,
    color: s.color,
    background: s.background ?? 'transparent',
    padding: `${TEXT_PAD * 100}cqw`,
  };
}

// The 7 preset layouts describe their caption with `align` plus an optional
// `size` ('large' | 'quote'). Mapping that onto the same style object a
// user-added text box carries is what lets ONE renderer draw both, instead of
// the two text systems this app used to be heading for.
export function presetTextStyle(slot) {
  const size =
    slot.size === 'large'
      ? { fontSize: 0.06, fontWeight: 700 }
      : slot.size === 'quote'
        ? { fontSize: 0.045, italic: true }
        : { fontSize: 0.035 };
  return { ...DEFAULT_TEXT_STYLE, align: slot.align ?? 'left', ...size };
}

// Greedy word wrap, honouring explicit newlines. `measure` is injected rather
// than taken from a canvas context so this stays pure — `node --test` has no
// canvas, and this is the one piece of text logic worth a test.
//
// A single word wider than the box becomes its own overflowing line rather than
// being broken mid-word, which is what CSS `word-break: normal` does too, and
// is also what stops this looping forever.
export function wrapText(text, maxWidth, measure) {
  const src = String(text ?? '');
  if (src === '') return [];
  const out = [];
  for (const para of src.split('\n')) {
    if (para === '') {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of para.split(' ')) {
      const next = line === '' ? word : `${line} ${word}`;
      if (line !== '' && measure(next) > maxWidth) {
        out.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  return out;
}
