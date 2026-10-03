import assert from 'node:assert/strict';
import { startPointerDrag } from './pointerDrag.js';

// EventTarget is enough of a DOM for this: the only browser-specific calls are
// pointer capture (stubbed) and window's click listener (the thing under test).
function fakeTarget() {
  const t = new EventTarget();
  t.setPointerCapture = () => {};
  t.releasePointerCapture = () => {};
  return t;
}
const ev = (type, props) => Object.assign(new Event(type, { cancelable: true, bubbles: true }), props);

// Returns whether the click that follows the gesture got swallowed.
function gesture(dx, dy) {
  globalThis.window = new EventTarget();
  const target = fakeTarget();
  startPointerDrag({ currentTarget: target, pointerId: 1, clientX: 0, clientY: 0 }, () => {}, () => {});
  target.dispatchEvent(ev('pointermove', { pointerId: 1, clientX: dx, clientY: dy }));
  target.dispatchEvent(ev('pointerup', { pointerId: 1, clientX: dx, clientY: dy }));
  const click = ev('click', {});
  globalThis.window.dispatchEvent(click);
  return click.defaultPrevented;
}

// A real drag: the trailing click is swallowed, so the slide's onClick never
// runs and the dragged bridge/layer stays selected.
assert.equal(gesture(40, 0), true, 'drag swallows its trailing click');
assert.equal(gesture(0, 40), true, 'vertical drag swallows its trailing click');

// A click with a few pixels of hand jitter is still a click.
assert.equal(gesture(2, 2), false, 'jitter within the slop still clicks through');

// The swallow is one-shot: the NEXT click must get through.
{
  globalThis.window = new EventTarget();
  const target = fakeTarget();
  startPointerDrag({ currentTarget: target, pointerId: 1, clientX: 0, clientY: 0 }, () => {}, () => {});
  target.dispatchEvent(ev('pointermove', { pointerId: 1, clientX: 40, clientY: 0 }));
  target.dispatchEvent(ev('pointerup', { pointerId: 1, clientX: 40, clientY: 0 }));
  globalThis.window.dispatchEvent(ev('click', {}));
  const second = ev('click', {});
  globalThis.window.dispatchEvent(second);
  assert.equal(second.defaultPrevented, false, 'only the drag\'s own click is swallowed');
}

// A second pointer's moves must not turn a click into a drag.
{
  globalThis.window = new EventTarget();
  const target = fakeTarget();
  startPointerDrag({ currentTarget: target, pointerId: 1, clientX: 0, clientY: 0 }, () => {}, () => {});
  target.dispatchEvent(ev('pointermove', { pointerId: 2, clientX: 99, clientY: 99 }));
  target.dispatchEvent(ev('pointerup', { pointerId: 1, clientX: 0, clientY: 0 }));
  const click = ev('click', {});
  globalThis.window.dispatchEvent(click);
  assert.equal(click.defaultPrevented, false, 'another pointer does not count as movement');
}

console.log('pointerDrag: ok');
