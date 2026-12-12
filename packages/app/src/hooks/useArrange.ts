import { useCallback, useLayoutEffect, useRef, type PointerEvent } from 'react';
import { haptic } from '../platform';

const sides = ['drop-above', 'drop-below'];
// How close to the scrolling area's top or bottom edge, in pixels, the
// finger scrolls it, and how fast at most, per frame.
const edge = 64;
const speed = 14;

// On the phone, while reordering: a finger on a to-do's grip lifts the to-do
// and drags it up or down, scrolling near the edges, and letting go puts it
// above or below the to-do it is over, through `drop`. Returns the grip's
// pointerdown handler.
export function useArrange(
  drop: (id: string, target: string, below: boolean) => void,
) {
  const latest = useRef(drop);
  useLayoutEffect(() => {
    latest.current = drop;
  });
  return useCallback((e: PointerEvent<HTMLElement>) => {
    const grip = e.currentTarget;
    const item = grip.closest<HTMLElement>('.task-item');
    const id = item?.dataset.task;
    const scroller = item?.closest<HTMLElement>('.task-scroll');
    if (!item || !id || !scroller) return;
    // The to-do's own hold, which opens its menu, doesn't start.
    e.stopPropagation();
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    item.classList.add('is-lifted');
    haptic('medium');
    const startY = e.clientY;
    const startScroll = scroller.scrollTop;
    let y = startY;
    let over: { el: HTMLElement; below: boolean } | null = null;
    let frame = 0;
    function update() {
      item!.style.transform = `translateY(${y - startY + scroller!.scrollTop - startScroll}px)`;
      let next: typeof over = null;
      for (const el of scroller!.querySelectorAll<HTMLElement>(
        '.task-item[data-task]',
      )) {
        if (el === item) continue;
        const r = el.getBoundingClientRect();
        if (y >= r.top && y < r.bottom) {
          next = { el, below: y > r.top + r.height / 2 };
          break;
        }
      }
      if (next?.el !== over?.el || next?.below !== over?.below) {
        over?.el.classList.remove(...sides);
        next?.el.classList.add(sides[next.below ? 1 : 0]);
        if (next) haptic('selection');
        over = next;
      }
    }
    // Near an edge, the list scrolls on while the finger rests there.
    function tick() {
      const r = scroller!.getBoundingClientRect();
      const step =
        y < r.top + edge
          ? -speed * Math.min(1, (r.top + edge - y) / edge)
          : y > r.bottom - edge
            ? speed * Math.min(1, (y - (r.bottom - edge)) / edge)
            : 0;
      if (step) {
        scroller!.scrollTop += step;
        update();
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    const move = (m: globalThis.PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      y = m.clientY;
      update();
    };
    const end = (m: globalThis.PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      cancelAnimationFrame(frame);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      item!.classList.remove('is-lifted');
      item!.style.transform = '';
      over?.el.classList.remove(...sides);
      const target = over?.el.dataset.task;
      if (m.type === 'pointerup' && target)
        latest.current(id!, target, over!.below);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  }, []);
}
