import assert from 'node:assert/strict';
import { keyCommand } from './shortcuts.js';

const k = (key, mods = {}) => keyCommand({ key, metaKey: false, ctrlKey: false, shiftKey: false, ...mods });

// Undo/redo, both spellings, both platforms' modifier.
assert.equal(k('z', { metaKey: true }), 'undo');
assert.equal(k('Z', { ctrlKey: true }), 'undo');
assert.equal(k('z', { metaKey: true, shiftKey: true }), 'redo');
assert.equal(k('y', { ctrlKey: true }), 'redo');

// A bare letter is typing, not a command.
assert.equal(k('z'), null);
assert.equal(k('d'), null);

// Modifier commands only fire with the modifier; plain keys only without it.
assert.equal(k('d', { metaKey: true }), 'deselect');
assert.equal(k(']', { metaKey: true }), 'front');
assert.equal(k('[', { metaKey: true }), 'back');
assert.equal(k(']', { metaKey: true, shiftKey: true }), 'front'); // no separate "bring forward"
assert.equal(k('j', { metaKey: true }), 'duplicate-slide');
assert.equal(k('Escape', { metaKey: true }), null);
assert.equal(k('Escape'), 'escape');
assert.equal(k('Backspace'), 'delete');
assert.equal(k('Delete'), 'delete');
assert.equal(k('='), 'zoom-in');
assert.equal(k('-'), 'zoom-out');

// Arrows nudge regardless of modifiers (Shift only changes the step size).
assert.equal(k('ArrowLeft'), 'nudge');
assert.equal(k('ArrowDown', { shiftKey: true }), 'nudge');

assert.equal(k('F1'), null);
console.log('shortcuts.test.js ok');

// View zoom is a modified key; the bare +/- stay on the reframe's photo zoom.
assert.equal(k('=', { metaKey: true }), 'view-zoom-in');
assert.equal(k('-', { metaKey: true }), 'view-zoom-out');
assert.equal(k('0', { metaKey: true }), 'view-zoom-reset');
assert.equal(k('='), 'zoom-in');
assert.equal(k('-'), 'zoom-out');
assert.equal(k('0'), null);

// Photoshop's type tool. Bare `t` is only safe because inTextField hands every
// key to a focused field, so it can never fire mid-sentence; ⌘T is the
// browser's own new-tab and must stay unclaimed.
assert.equal(k('t'), 'add-text');
assert.equal(k('T', { shiftKey: true }), 'add-text');
assert.equal(k('t', { metaKey: true }), null);
