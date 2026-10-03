// Every drag in the editor — frame move/resize, photo pan, bridge
// move/resize/rotate — runs through here.
//
// Each of those used to hand-roll the same lifecycle: add `pointermove` and
// `pointerup` to `window`, remove both on up. That leaks in the one case that
// happens constantly here. The slide canvas is an `overflow-x-auto snap-x`
// scroller, so the browser is entitled to claim a horizontal drag as a scroll
// gesture — and when it does it fires `pointercancel`, NOT `pointerup`. The
// old handlers only listened for `pointerup`, so the move listener stayed
// attached and the box kept following the cursor long after the button was
// released.
//
// Pointer capture is the other half: it claims the pointer for `target` up
// front, so the gesture doesn't get stolen mid-drag and the drag keeps
// tracking even when the cursor leaves the element or the window.
//
// The third job is swallowing the click a finished drag leaves behind. A drag
// handler can only stopPropagation() the POINTERDOWN; the browser still
// synthesizes a `click` on pointerup, which bubbles to the slide wrapper's
// onClick -> selectSlide -> "clear every selection". That is why a dragged
// bridge (or a resized layer) dropped out of selection the moment you let go.
export function startPointerDrag(e, onMove, onEnd) {
  const target = e.currentTarget;
  const { pointerId } = e;
  const downX = e.clientX;
  const downY = e.clientY;
  let moved = false;

  // Capture can throw if the pointer is already gone (a very fast click).
  // Losing capture is survivable — the listeners below still fire.
  try {
    target.setPointerCapture(pointerId);
  } catch {
    /* no capture available; fall through */
  }

  // A second finger or pen moving at the same time must not drive this drag.
  function handleMove(ev) {
    if (ev.pointerId !== pointerId) return;
    // A few pixels of jitter is a click, not a drag — a plain click must keep
    // reaching the handlers below, or selecting anything would stop working.
    if (Math.abs(ev.clientX - downX) > DRAG_SLOP || Math.abs(ev.clientY - downY) > DRAG_SLOP) {
      moved = true;
    }
    onMove(ev);
  }

  function finish(ev) {
    if (ev.pointerId !== pointerId) return;
    target.removeEventListener('pointermove', handleMove);
    target.removeEventListener('pointerup', finish);
    target.removeEventListener('pointercancel', finish);
    try {
      target.releasePointerCapture(pointerId);
    } catch {
      /* already released */
    }
    if (moved) swallowNextClick();
    onEnd?.();
  }

  target.addEventListener('pointermove', handleMove);
  target.addEventListener('pointerup', finish);
  target.addEventListener('pointercancel', finish);
}

const DRAG_SLOP = 3; // px

// Capture phase, so it runs before any onClick on the way down, and one-shot.
// The timeout is the cleanup for a drag that ends WITHOUT a click at all
// (pointercancel, a drag released outside the window): the click dispatch
// follows pointerup inside the same task, so a 0ms timer lands after it.
function swallowNextClick() {
  const swallow = (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
}
