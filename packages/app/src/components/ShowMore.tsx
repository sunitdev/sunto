import { useEffect, useRef } from 'react';
// Shows `count` more to-dos when pressed, or as soon as it scrolls into
// view, so a long Logbook renders a page at a time.
export function ShowMore({ count, more }: { count: number; more: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = button.current;
    if (!el) return;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) more();
      },
      { rootMargin: '400px' },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, [more]);
  return (
    <button ref={button} className="show-more" onClick={more}>
      Show {count} More
    </button>
  );
}
