import { useEffect, useLayoutEffect, useRef } from 'react';
import { isCommand, shortcutFor, type Command } from '../commands';

// Calls `run` with each command chosen from the Mac app's menus, or typed as
// its shortcut. The Mac app's menus own the shortcuts there, so only in the
// browser does a key press run one here. "?" outside a text field shows the
// shortcuts everywhere.
export function useShortcuts(run: (command: Command) => void) {
  const latest = useRef(run);
  useLayoutEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    const desktop = window.sunto;
    const stop = desktop?.onCommand((command) => {
      if (isCommand(command)) latest.current(command);
    });
    const keydown = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented) return;
      if (
        e.key === '?' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !(
          e.target instanceof Element &&
          e.target.closest('input, textarea, [contenteditable]')
        )
      ) {
        e.preventDefault();
        latest.current('shortcuts');
        return;
      }
      if (desktop) return;
      const shortcut = shortcutFor(e);
      if (!shortcut || e.repeat) return;
      e.preventDefault();
      latest.current(shortcut.command);
    };
    document.addEventListener('keydown', keydown);
    return () => {
      stop?.();
      document.removeEventListener('keydown', keydown);
    };
  }, []);
}
