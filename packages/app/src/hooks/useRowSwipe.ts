import { useEffect } from 'react';
import { haptic } from '../platform';
import { phoneQuery } from './usePhone';

const settle = 'transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)';
// The share of a row's width past which letting go trashes it.
const fullSwipe = 0.55;

// On the phone, swiping a to-do to the left slides it over its actions (the
// `.row-actions` buttons its item renders): letting go past half of them
// leaves them open, and swiping on past most of the row presses the last
// action, Move to Trash. A tap anywhere else closes open actions without
// doing anything else. Swiping right is left to going back.
export function useRowSwipe() {
  useEffect(() => {
    let start: { x: number; y: number; item: HTMLElement } | null = null;
    let swipe: {
      item: HTMLElement;
      row: HTMLElement;
      width: number;
      reveal: number;
      from: number;
      dx: number;
      armed: boolean;
    } | null = null;
    // The item whose actions are open.
    let open: HTMLElement | null = null;
    let swallowClick = false;
    const rowOf = (item: HTMLElement) =>
      item.querySelector<HTMLElement>(':scope > .task-row');
    const revealOf = (item: HTMLElement) =>
      item.querySelector<HTMLElement>(':scope > .row-actions')?.offsetWidth ??
      0;
    function place(item: HTMLElement, x: number, transition = '') {
      const row = rowOf(item);
      if (!row) return;
      row.style.transition = transition;
      row.style.transform = x ? `translateX(${x}px)` : '';
      item.style.setProperty('--swipe', `${-x}px`);
    }
    function shut(item: HTMLElement) {
      place(item, 0, settle);
      setTimeout(() => {
        if (open !== item) item.classList.remove('is-sliding');
      }, 300);
      if (open === item) open = null;
    }
    const touchstart = (e: TouchEvent) => {
      start = null;
      swallowClick = false;
      if (!phoneQuery.matches || e.touches.length !== 1) return;
      const target = e.target instanceof Element ? e.target : null;
      if (open && !open.contains(target)) {
        shut(open);
        swallowClick = true;
        return;
      }
      const item = target?.closest<HTMLElement>('.task-item[data-swipe]');
      if (!item || target?.closest('.row-actions')) return;
      const touch = e.touches[0];
      start = { x: touch.clientX, y: touch.clientY, item };
    };
    const touchmove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (swipe) {
        e.preventDefault();
        const dx = Math.min(0, swipe.from + touch.clientX - (start?.x ?? 0));
        // Past the actions, the row follows more slowly until it arms.
        const x =
          -dx <= swipe.reveal ? dx : -swipe.reveal + (dx + swipe.reveal) * 0.9;
        const armed = -x > swipe.width * fullSwipe;
        if (armed !== swipe.armed) {
          swipe.armed = armed;
          swipe.item.classList.toggle('is-armed', armed);
          haptic('selection');
        }
        swipe.dx = x;
        place(swipe.item, x);
        return;
      }
      if (!start) return;
      const dx = touch.clientX - start.x;
      const dy = Math.abs(touch.clientY - start.y);
      if (Math.abs(dx) < 10 && dy < 10) return;
      const from = open === start.item ? -revealOf(start.item) : 0;
      // A mostly sideways move to the left, or either way on open actions.
      if (dy > Math.abs(dx) / 2 || (dx > 0 && !from)) {
        start = null;
        return;
      }
      e.preventDefault();
      const row = rowOf(start.item);
      if (!row) return;
      start.item.classList.add('is-sliding');
      swipe = {
        item: start.item,
        row,
        width: start.item.offsetWidth,
        reveal: revealOf(start.item),
        from,
        dx: from,
        armed: false,
      };
      start = { ...start, x: touch.clientX };
    };
    const touchend = () => {
      const current = swipe;
      swipe = null;
      start = null;
      if (!current) return;
      const { item, dx, reveal, width, armed } = current;
      item.classList.remove('is-armed');
      if (armed) {
        place(item, -width, settle);
        open = null;
        setTimeout(
          () =>
            item
              .querySelector<HTMLButtonElement>('.row-actions .row-trash')
              ?.click(),
          180,
        );
        return;
      }
      if (-dx > reveal / 2) {
        if (open && open !== item) shut(open);
        open = item;
        place(item, -reveal, settle);
      } else shut(item);
    };
    // Pressing an action closes the actions after it runs.
    const click = (e: MouseEvent) => {
      if (swallowClick) {
        swallowClick = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const target = e.target instanceof Element ? e.target : null;
      if (open && target?.closest('.row-actions')) {
        const item = open;
        setTimeout(() => shut(item), 0);
      }
    };
    document.addEventListener('touchstart', touchstart, { passive: true });
    document.addEventListener('touchmove', touchmove, { passive: false });
    document.addEventListener('touchend', touchend, { passive: true });
    document.addEventListener('touchcancel', touchend, { passive: true });
    document.addEventListener('click', click, true);
    return () => {
      document.removeEventListener('touchstart', touchstart);
      document.removeEventListener('touchmove', touchmove);
      document.removeEventListener('touchend', touchend);
      document.removeEventListener('touchcancel', touchend);
      document.removeEventListener('click', click, true);
    };
  }, []);
}
