import { useEffect, useRef } from 'react';
import { keysOf, type Command } from '../commands';

type Row = [label: string, keys: Command | string];
const groups: [string, Row[]][] = [
  [
    'Add',
    [
      ['New to-do, beside the selected one', 'new-todo'],
      ['New project', 'new-project'],
      ['Add a checklist', 'checklist'],
    ],
  ],
  [
    'Selected to-dos',
    [
      ['Complete', 'complete'],
      ['Due today', 'today'],
      ['Due tomorrow', 'tomorrow'],
      ['Set date…', 'set-date'],
      ['Move to another list…', 'move'],
      ['Edit', '↩'],
      ['Move to Trash', '⌫'],
      ['Move up or down', '⌥⌘↑ ⌥⌘↓'],
      ['Select the next or previous', '↑ ↓'],
      ['Select more', '⇧↑ ⇧↓'],
      ['Select all', '⌘A'],
      ['Undo, Redo', '⌘Z ⇧⌘Z'],
    ],
  ],
  [
    'Go to',
    [
      ['Inbox', 'show-inbox'],
      ['Today', 'show-today'],
      ['Today’s Goal', 'show-goal'],
      ['Logbook', 'show-logbook'],
      ['Trash', 'show-trash'],
      ['Search', 'find'],
      ['Settings', 'show-settings'],
    ],
  ],
  [
    'Typing a new to-do’s title',
    [
      ['A day: “today”, “Friday”, “9 May”', ''],
      ['A repeat: “every Monday”, “every 2 weeks”', ''],
      ['A list: “#Garden”, a section: “/Next”', ''],
    ],
  ],
  [
    'Notes',
    [
      ['Bold, italic', '⌘B ⌘I'],
      ['“- ” or “1. ” starts a list, “- [ ] ” a task', ''],
      ['“# ” a heading, “> ” a quote, `code`', ''],
    ],
  ],
  [
    'Checklist',
    [
      ['Next item, or end the checklist', '↩'],
      ['Join to the item above', '⌫'],
      ['Move an item', '⌥⌘↑ ⌥⌘↓'],
    ],
  ],
];
const keysFor = (keys: string) =>
  /^[a-z-]+$/.test(keys) ? keysOf(keys as Command) : keys;

// Every keyboard shortcut, and what titles and notes understand, opened with
// "?" or Help → Keyboard Shortcuts.
export function Shortcuts({ close }: { close: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    root.current?.focus();
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);
  return (
    <div
      className="dialog-scrim"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={root}
        className="dialog shortcuts"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || e.key === '?') {
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        }}
      >
        <div className="shortcuts-head">
          <h2 id="shortcuts-title">Keyboard Shortcuts</h2>
          <button className="shortcuts-close" onClick={close}>
            Done
          </button>
        </div>
        <div className="shortcuts-groups">
          {groups.map(([title, rows]) => (
            <section key={title}>
              <h3>{title}</h3>
              <dl>
                {rows.map(([label, keys]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    {keys && (
                      <dd>
                        {keysFor(keys)
                          .split(' ')
                          .map((k) => (
                            <kbd key={k}>{k}</kbd>
                          ))}
                      </dd>
                    )}
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
