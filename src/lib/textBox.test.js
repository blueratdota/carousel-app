import assert from 'node:assert';
import {
  DEFAULT_TEXT_STYLE,
  fontCSS,
  fontStack,
  presetTextStyle,
  textBoxDOMStyle,
  wrapText,
} from './textBox.js';

// --- wrapText ---------------------------------------------------------------
// A fake monospace-ish measurer: 10 units per character. Injecting it is the
// point — the real one is ctx.measureText, and node has no canvas.
const measure = (s) => s.length * 10;

// Greedy fill: as many words as fit, then break.
assert.deepStrictEqual(wrapText('aa bb cc dd', 50, measure), ['aa bb', 'cc dd']);

// A width that fits everything produces one line.
assert.deepStrictEqual(wrapText('aa bb cc dd', 1000, measure), ['aa bb cc dd']);

// Explicit newlines are hard breaks, and wrapping still applies within each.
assert.deepStrictEqual(wrapText('aa bb\ncc dd', 50, measure), ['aa bb', 'cc dd']);
assert.deepStrictEqual(wrapText('aaaaa\nbb', 1000, measure), ['aaaaa', 'bb']);

// A blank line between paragraphs survives as a blank line.
assert.deepStrictEqual(wrapText('a\n\nb', 1000, measure), ['a', '', 'b']);

// A single word wider than the box gets its own line and overflows rather than
// being broken mid-word — matching CSS word-break:normal, and, more to the
// point, terminating instead of looping forever.
assert.deepStrictEqual(wrapText('supercalifragilistic', 50, measure), ['supercalifragilistic']);
assert.deepStrictEqual(wrapText('hi supercalifragilistic', 50, measure), ['hi', 'supercalifragilistic']);

// Empty text draws nothing at all, rather than one empty line.
assert.deepStrictEqual(wrapText('', 100, measure), []);
assert.deepStrictEqual(wrapText(null, 100, measure), []);
assert.deepStrictEqual(wrapText(undefined, 100, measure), []);

// --- editor/export parity ---------------------------------------------------
// The whole reason fontSize is stored as a fraction of slide width: the canvas
// multiplies it by the export width, the DOM expresses it in `cqw` (1% of the
// slide's inline size). Both must land on the same pixel size for any slide
// width, or the editor and the export would wrap at different points.
for (const slideW of [1440, 400, 987.5]) {
  const style = { ...DEFAULT_TEXT_STYLE, fontSize: 0.05 };
  const cqw = parseFloat(textBoxDOMStyle(style).fontSize);
  assert.strictEqual((cqw / 100) * slideW, 0.05 * slideW, `cqw drifted at ${slideW}`);
  assert.ok(fontCSS(style, slideW).includes(`${0.05 * slideW}px`), `canvas px drifted at ${slideW}`);
}

// Both consumers must name the identical family list — a different fallback
// chain on either side would re-wrap the text.
assert.ok(fontCSS({ fontFamily: 'serif' }, 1440).endsWith(fontStack('serif')));
assert.strictEqual(textBoxDOMStyle({ fontFamily: 'serif' }).fontFamily, fontStack('serif'));

// An unknown family falls back rather than emitting an invalid ctx.font (which
// canvas silently ignores, leaving the previous font in place).
assert.strictEqual(fontStack('nope'), fontStack('sans'));

// Canvas font shorthand order is `style weight size family`; italic is omitted
// entirely when off rather than written as `normal`.
assert.strictEqual(
  fontCSS({ italic: true, fontWeight: 700, fontSize: 0.1 }, 1000),
  `italic 700 100px ${fontStack('sans')}`,
);
assert.ok(!fontCSS({ italic: false }, 1000).includes('italic'));

// Transparent is the absence of a background, and must reach CSS as a real
// keyword rather than as "null".
assert.strictEqual(textBoxDOMStyle({ background: null }).background, 'transparent');
assert.strictEqual(textBoxDOMStyle({ background: '#ff0000' }).background, '#ff0000');

// --- preset captions --------------------------------------------------------
// The 7 layout caption slots map onto the same style object, so one renderer
// draws both them and user-added boxes.
assert.strictEqual(presetTextStyle({ align: 'center', size: 'large' }).fontWeight, 700);
assert.strictEqual(presetTextStyle({ align: 'center', size: 'quote' }).italic, true);
assert.strictEqual(presetTextStyle({ align: 'center' }).align, 'center');
assert.strictEqual(presetTextStyle({}).align, 'left');
// Every preset is fully populated, so the renderer never reads an undefined.
for (const size of [undefined, 'large', 'quote']) {
  const s = presetTextStyle({ size });
  for (const key of Object.keys(DEFAULT_TEXT_STYLE)) {
    assert.ok(key in s, `preset style missing ${key} for size=${size}`);
  }
  assert.ok(s.fontSize > 0, `preset fontSize must be positive for size=${size}`);
}

console.log('textBox: ok');
