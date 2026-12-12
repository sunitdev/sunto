import { useLayoutEffect, useRef, type RefObject } from 'react';

// The to-dos and group headings that glide, and the name each keeps when it
// moves to another group.
const movers = '[data-task], [data-group] > h2';
const nameOf = (el: HTMLElement) =>
  el.dataset.task ?? `group:${el.parentElement?.dataset.group}`;
// Where `el` sits in `root`, which must be positioned, ignoring transforms
// and scrolling.
function offsetIn(el: HTMLElement, root: HTMLElement) {
  let top = 0;
  let left = 0;
  for (
    let at: Element | null = el;
    at instanceof HTMLElement && at !== root;
    at = at.offsetParent
  ) {
    top += at.offsetTop;
    left += at.offsetLeft;
  }
  return { top, left };
}
type Spot = {
  el: HTMLElement;
  top: number;
  left: number;
  width: number;
  height: number;
};
const spotOf = (el: HTMLElement, root: HTMLElement): Spot => ({
  el,
  ...offsetIn(el, root),
  width: el.offsetWidth,
  height: el.offsetHeight,
});
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
// Past this many rows coming and going at once, as when a search narrows,
// the list simply changes.
const most = 40;

// Leaves a copy of a row that has gone where it was, fading away, while the
// rows around it glide into its place.
function fadeAway({ el, top, left, width, height }: Spot, root: HTMLElement) {
  const ghost = el.cloneNode(true) as HTMLElement;
  ghost.classList.add('glide-ghost');
  ghost.removeAttribute('data-task');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  Object.assign(ghost.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    width: `${width}px`,
    height: `${height}px`,
    margin: '0',
    pointerEvents: 'none',
    transformOrigin: '0 50%',
  });
  // Its old list keeps its styles, if that is still there.
  const parent = el.dataset.parent
    ? root.querySelector(`[data-group="${CSS.escape(el.dataset.parent)}"] > ul`)
    : null;
  (parent ?? root).append(ghost);
  const at = offsetIn(ghost, root);
  ghost.style.top = `${top - at.top}px`;
  ghost.style.left = `${left - at.left}px`;
  const fade = ghost.animate(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'scale(0.97)' },
    ],
    { duration: 220, easing: 'ease-out', fill: 'forwards' },
  );
  fade.onfinish = fade.oncancel = () => ghost.remove();
}

// While `on`, glides the to-dos and group headings in `root` from where they
// were to where they are whenever rows come, go or change order, or the
// to-do being edited (`editing`) changes, and fades rows in and out. `slow`
// glides at the goal's calmer pace, after a moment for a tick to show. A
// glide interrupted by another change carries on from where it got to.
export function useGlide(
  root: RefObject<HTMLElement | null>,
  {
    on,
    slow = false,
    editing = null,
  }: {
    on: boolean;
    slow?: boolean;
    editing?: string | null;
  },
) {
  const last = useRef({
    box: null as HTMLElement | null,
    spots: new Map<string, Spot>(),
    key: '',
  });
  const glides = useRef(new WeakMap<HTMLElement, Animation>());
  useLayoutEffect(() => {
    const box = root.current;
    const before = last.current;
    if (!on || !box) {
      last.current = { box: null, spots: new Map(), key: '' };
      return;
    }
    const els = [...box.querySelectorAll<HTMLElement>(movers)];
    for (const el of els)
      if (el.dataset.task)
        el.dataset.parent =
          el.closest<HTMLElement>('[data-group]')?.dataset.group;
    const spots = new Map(els.map((el) => [nameOf(el), spotOf(el, box)]));
    const key = `${[...spots.keys()].join()}|${editing ?? ''}`;
    last.current = { box, spots, key };
    if (
      before.box !== box ||
      !before.spots.size ||
      before.key === key ||
      reduced.matches
    )
      return;
    const gone = [...before.spots].filter(([name]) => !spots.has(name));
    const added = [...spots.keys()].filter((name) => !before.spots.has(name));
    if (gone.length + added.length > most) return;
    for (const [, spot] of gone) if (!spot.el.isConnected) fadeAway(spot, box);
    const easing = getComputedStyle(box).getPropertyValue('--ease-out');
    for (const el of els) {
      const name = nameOf(el);
      const was = before.spots.get(name);
      const running = glides.current.get(el);
      // How far along an interrupted glide had got.
      const partway = running
        ? new DOMMatrix(getComputedStyle(el).transform).m42
        : 0;
      running?.cancel();
      glides.current.delete(el);
      if (was === undefined) {
        el.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: slow ? 320 : 240,
          delay: gone.length ? 60 : 0,
          easing: 'ease',
          fill: 'backwards',
        });
        continue;
      }
      const shift = was.top - spots.get(name)!.top + partway;
      if (Math.abs(shift) < 1) continue;
      const glide = el.animate(
        [{ transform: `translateY(${shift}px)` }, { transform: 'none' }],
        {
          duration: slow ? 700 : 340,
          delay: slow && !running ? 220 : 0,
          easing,
          fill: 'backwards',
        },
      );
      glides.current.set(el, glide);
      glide.onfinish = () => glides.current.delete(el);
    }
  });
}
