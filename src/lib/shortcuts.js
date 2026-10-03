// Photoshop-style key map. Pure on purpose: the event -> command name decision
// is the part worth testing, the wiring in useShortcuts.js is just a switch.
//
// Nothing here knows about the store, and nothing in useShortcuts.js decides
// what a key means — add a binding in one place.

export const NUDGE = 0.01; // fraction of a slide; Shift = 10x, like Photoshop
export const NUDGE_BIG = 0.1;
export const ZOOM_STEP = 0.1;

export const ARROWS = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export function keyCommand(e) {
  if (ARROWS[e.key]) return 'nudge';
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;

  if (mod) {
    switch (k) {
      case 'z':
        return e.shiftKey ? 'redo' : 'undo';
      case 'y':
        return 'redo';
      case 'd':
        return 'deselect';
      case 'j':
        return 'duplicate-slide';
      case 'c':
        return 'copy-slot';
      case 'v':
        return 'paste-slot';
      // Photoshop separates "bring forward" from "bring to front"; the store
      // only has front/back (any order is reachable by repeating them), so
      // both spellings land on the same command.
      case ']':
        return 'front';
      case '[':
        return 'back';
      case 'p':
        return 'preview';
      // View zoom, Photoshop's ⌘+ / ⌘− / ⌘0. The BARE +/- keys stay on the
      // photo's own zoom inside a reframe, which is a different thing.
      case '+':
      case '=':
        return 'view-zoom-in';
      case '-':
      case '_':
        return 'view-zoom-out';
      case '0':
        return 'view-zoom-reset';
      default:
        return null;
    }
  }

  switch (k) {
    case 'Escape':
      return 'escape';
    case 'Enter':
      return 'commit';
    case 'Delete':
    case 'Backspace':
      return 'delete';
    case '+':
    case '=':
      return 'zoom-in';
    case '-':
    case '_':
      return 'zoom-out';
    // Photoshop's type tool. Bare `t` is safe because inTextField below already
    // hands every key to whatever field has focus — including a text box being
    // typed into, so this can never fire mid-sentence.
    case 't':
      return 'add-text';
    default:
      return null;
  }
}

// A key press inside a caption, the project name or a template name belongs to
// that field — including the browser's own undo.
export const inTextField = (t) =>
  t instanceof HTMLElement && (t.isContentEditable || !!t.closest('input, textarea'));
