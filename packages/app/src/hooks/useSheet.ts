import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { haptic } from '../platform';
import { phoneQuery } from './usePhone';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
// How long a sheet takes to leave, matching the stylesheet.
const leaveTime = 320;
// How far down a sheet is dragged, or how fast it is flicked (px per ms),
// for letting go to close it.
const dismissDistance = 110;
const dismissSpeed = 0.5;

// For a popover or menu in `ref`, shown while `open`: once it closes, a
// copy of it is left where it was to animate away (a sheet slides down on
// the phone), since React has already removed it. On the phone it can also
// be dragged down by its top, or anywhere once scrolled to the top, to
// `close` it.
export function useSheet(
  ref: RefObject<HTMLElement | null>,
  close: () => void,
  open = true,
) {
  const latest = useRef(close);
  useLayoutEffect(() => {
    latest.current = close;
  });
  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!open || !el || !parent) return;
    return () => {
      if (reduced.matches) return;
      const copy = el.cloneNode(true) as HTMLElement;
      // React may only be pretending to remove it (as in development), or
      // may have removed its parent too.
      queueMicrotask(() => {
        if (el.isConnected || !parent.isConnected) return;
        copy.classList.add('is-exiting');
        copy.inert = true;
        copy.setAttribute('aria-hidden', 'true');
        parent.append(copy);
        copy.scrollTop = el.scrollTop;
        const done = () => copy.remove();
        copy.addEventListener('animationend', done, { once: true });
        setTimeout(done, leaveTime + 100);
      });
    };
  }, [ref, open]);
  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    let start: { y: number; x: number; time: number } | null = null;
    let dragging = false;
    let last = { y: 0, time: 0, speed: 0 };
    const touchstart = (e: TouchEvent) => {
      const touch = e.touches[0];
      start =
        phoneQuery.matches && e.touches.length === 1 && el.scrollTop <= 0
          ? { x: touch.clientX, y: touch.clientY, time: e.timeStamp }
          : null;
      dragging = false;
      last = { y: touch.clientY, time: e.timeStamp, speed: 0 };
    };
    const touchmove = (e: TouchEvent) => {
      if (!start) return;
      const touch = e.touches[0];
      const dy = touch.clientY - start.y;
      if (!dragging) {
        if (Math.abs(dy) < 8) return;
        // Only a mostly downward move, not in a field, drags the sheet.
        if (
          dy < 0 ||
          Math.abs(touch.clientX - start.x) > dy ||
          (e.target instanceof Element && e.target.closest('input, textarea'))
        ) {
          start = null;
          return;
        }
        dragging = true;
        el.style.transition = 'none';
      }
      e.preventDefault();
      last = {
        y: touch.clientY,
        time: e.timeStamp,
        speed: (touch.clientY - last.y) / Math.max(1, e.timeStamp - last.time),
      };
      el.style.transform = `translateY(${Math.max(0, dy)}px)`;
    };
    const touchend = () => {
      if (!start || !dragging) {
        start = null;
        return;
      }
      const dy = last.y - start.y;
      start = null;
      dragging = false;
      if (dy > dismissDistance || (last.speed > dismissSpeed && dy > 30)) {
        haptic('light');
        latest.current();
        return;
      }
      el.style.transition = 'transform 0.32s var(--spring)';
      el.style.transform = '';
    };
    el.addEventListener('touchstart', touchstart, { passive: true });
    el.addEventListener('touchmove', touchmove, { passive: false });
    el.addEventListener('touchend', touchend, { passive: true });
    el.addEventListener('touchcancel', touchend, { passive: true });
    return () => {
      el.removeEventListener('touchstart', touchstart);
      el.removeEventListener('touchmove', touchmove);
      el.removeEventListener('touchend', touchend);
      el.removeEventListener('touchcancel', touchend);
    };
  }, [ref, open]);
}
