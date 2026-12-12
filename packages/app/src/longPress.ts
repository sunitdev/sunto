import type { MouseEvent, PointerEvent } from 'react';
import { haptic } from './platform';

// Touch has no right-click, so holding a finger still on an element opens
// its menu instead, at the finger. The tap that ends the hold does nothing
// else. Only one hold can be under way, so its state is shared. A moment
// into the hold the element starts to sink, so the hold shows before the
// menu opens with a tap of the iPhone's haptics.
let timer = 0;
let sink = 0;
let start: { x: number; y: number } | null = null;
let pressed: Element | null = null;
let held = false;
function cancel() {
  clearTimeout(timer);
  clearTimeout(sink);
  pressed?.classList.remove('is-pressing');
  pressed = null;
  start = null;
}
export function longPress(open: (x: number, y: number) => void) {
  return {
    onPointerDown: (e: PointerEvent) => {
      held = false;
      cancel();
      if (e.pointerType !== 'touch') return;
      const { clientX: x, clientY: y } = e;
      const el = e.currentTarget;
      start = { x, y };
      pressed = el;
      sink = window.setTimeout(() => el.classList.add('is-pressing'), 120);
      timer = window.setTimeout(() => {
        cancel();
        held = true;
        haptic('medium');
        open(x, y);
      }, 500);
    },
    // Scrolling or dragging the finger away is not a hold.
    onPointerMove: (e: PointerEvent) => {
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10)
        cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onClickCapture: (e: MouseEvent) => {
      if (!held) return;
      held = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
