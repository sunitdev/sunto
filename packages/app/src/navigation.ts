import { flushSync } from 'react-dom';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
// Changes the screen with `change` under a view transition that slides it
// in `direction`, which the stylesheet animates: a pushed screen comes in
// from the right over the last, and going back reverses it. Returns false,
// changing nothing, where view transitions are missing or motion is reduced.
export function slideScreen(direction: 'push' | 'pop', change: () => void) {
  if (!document.startViewTransition || reduced.matches) return false;
  const root = document.documentElement;
  root.dataset.nav = direction;
  const transition = document.startViewTransition(() => flushSync(change));
  void transition.finished.finally(() => {
    if (root.dataset.nav === direction) delete root.dataset.nav;
  });
  return true;
}
