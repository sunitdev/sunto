import { useEffect, useLayoutEffect, useRef } from 'react';
import { useDismiss } from '../hooks/useDismiss';
import { useSheet } from '../hooks/useSheet';
import { place } from '../hooks/usePhone';
import { EpicDot } from './icons';

// A command, optionally checked as one of a set of choices, styled as
// destructive or marked with a colour dot; a heading over the commands that
// follow; or a divider.
export type MenuItem =
  | {
      label: string;
      action: () => void;
      checked?: boolean;
      danger?: boolean;
      dot?: string;
    }
  | { heading: string }
  | 'divider';
export function ContextMenu({
  x,
  y,
  items,
  close,
}: {
  x: number;
  y: number;
  items: MenuItem[];
  close: () => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Keep the menu inside the window, like a native context menu.
    const el = menu.current!;
    // Offset sizes ignore the scale the popover opens with.
    const { offsetWidth: width, offsetHeight: height } = el;
    place(
      el,
      Math.max(4, Math.min(x, innerWidth - width - 4)),
      Math.max(4, Math.min(y, innerHeight - height - 4)),
    );
    el.querySelector('button')?.focus();
  }, [x, y]);
  useDismiss(menu, true, close);
  useSheet(menu, close);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const buttons = [...menu.current!.querySelectorAll('button')];
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const step = e.key === 'ArrowDown' ? 1 : -1;
        buttons[(i + step + buttons.length) % buttons.length].focus();
      }
    };
    document.addEventListener('scroll', close, true);
    document.addEventListener('keydown', keys);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('scroll', close, true);
      document.removeEventListener('keydown', keys);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
    };
  }, [close]);
  const checks = items.some((i) => typeof i === 'object' && 'checked' in i);
  return (
    <div
      ref={menu}
      className={`context-menu${checks ? ' has-checks' : ''}`}
      role="menu"
    >
      {items.map((item, i) =>
        item === 'divider' ? (
          <div key={i} className="menu-rule" role="separator" />
        ) : 'heading' in item ? (
          <div key={i} className="menu-heading" role="presentation">
            {item.heading}
          </div>
        ) : (
          <button
            key={i}
            className={item.danger ? 'menu-danger' : undefined}
            role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={item.checked}
            onClick={() => {
              close();
              item.action();
            }}
          >
            {item.dot && <EpicDot color={item.dot} />}
            {item.label}
          </button>
        ),
      )}
    </div>
  );
}
