import {
  useLayoutEffect,
  useRef,
  type ClipboardEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import {
  formatChecklist,
  newItem,
  parseChecklist,
  type ChecklistItem,
} from '../storage/checklist';

// Where to put the caret once the checklist has rendered: an item and an
// offset into its title (-1 for its end).
export type ItemFocus = { id: string; at: number } | null;
// List markers and boxes that pasted lines start with, left out of titles.
const marker = /^\s*(?:[-*+]|\d{1,9}[.)])?\s*(?:\[[ xX]\]\s*)?/;

// A to-do's checklist, edited in place. Enter adds the next item, splitting
// this one at the caret; Backspace at the start of one joins it to the one
// above, or removes it when empty. The arrow keys move between items, and
// Cmd+Option with an arrow moves the item itself. Pasting several lines adds
// an item for each.
export function Checklist({
  text,
  change,
  focusRef,
  onEscape,
}: {
  text: string;
  change: (text: string) => void;
  focusRef: RefObject<ItemFocus>;
  onEscape: () => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const items = parseChecklist(text);
  useLayoutEffect(() => {
    const target = focusRef.current;
    if (!target) return;
    const field = list.current?.querySelector<HTMLInputElement>(
      `[data-item="${target.id}"]`,
    );
    if (!field) return;
    focusRef.current = null;
    field.focus();
    const at = target.at < 0 ? field.value.length : target.at;
    field.setSelectionRange(at, at);
  });
  if (!items.length) return null;
  function save(next: ChecklistItem[], then?: ItemFocus) {
    focusRef.current = then ?? null;
    change(formatChecklist(next));
  }
  const edit = (id: string, patch: Partial<ChecklistItem>) =>
    items.map((item) => (item.id === id ? { ...item, ...patch } : item));
  function key(e: KeyboardEvent<HTMLInputElement>, i: number) {
    if (e.nativeEvent.isComposing) return;
    const item = items[i];
    const field = e.currentTarget;
    const { selectionStart: start, selectionEnd: end } = field;
    const caret = start ?? 0;
    const collapsed = start === end;
    if (e.key === 'Escape') {
      e.preventDefault();
      onEscape();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Enter on an empty last item ends the checklist there.
      if (!item.title.trim() && i === items.length - 1) {
        save(items.slice(0, -1));
        field.blur();
        return;
      }
      const next = newItem(item.title.slice(end ?? caret));
      save(
        [
          ...edit(item.id, { title: item.title.slice(0, caret) }).slice(
            0,
            i + 1,
          ),
          next,
          ...items.slice(i + 1),
        ],
        { id: next.id, at: 0 },
      );
    } else if (e.key === 'Backspace' && collapsed && caret === 0) {
      const above = items[i - 1];
      if (!item.title && !above) {
        e.preventDefault();
        save(items.slice(1), items[1] && { id: items[1].id, at: 0 });
      } else if (above) {
        e.preventDefault();
        save(
          edit(above.id, { title: above.title + item.title }).filter(
            (x) => x.id !== item.id,
          ),
          { id: above.id, at: above.title.length },
        );
      }
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey) {
      const step = e.key === 'ArrowUp' ? -1 : 1;
      const other = items[i + step];
      if (!other) return;
      e.preventDefault();
      if ((e.metaKey || e.ctrlKey) && e.altKey) {
        const next = [...items];
        next[i] = other;
        next[i + step] = item;
        save(next, { id: item.id, at: caret });
      } else {
        const el = list.current?.querySelector<HTMLInputElement>(
          `[data-item="${other.id}"]`,
        );
        const at = Math.min(caret, other.title.length);
        el?.focus();
        el?.setSelectionRange(at, at);
      }
    }
  }
  function paste(e: ClipboardEvent<HTMLInputElement>, i: number) {
    const lines = e.clipboardData
      .getData('text/plain')
      .split(/\r?\n/)
      .map((l) => l.replace(marker, '').trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    e.preventDefault();
    const item = items[i];
    const field = e.currentTarget;
    const start = field.selectionStart ?? item.title.length;
    const end = field.selectionEnd ?? start;
    const added = lines.slice(1).map((l) => newItem(l));
    const last = added[added.length - 1];
    added[added.length - 1] = {
      ...last,
      title: last.title + item.title.slice(end),
    };
    save(
      [
        ...items.slice(0, i),
        { ...item, title: item.title.slice(0, start) + lines[0] },
        ...added,
        ...items.slice(i + 1),
      ],
      { id: last.id, at: last.title.length },
    );
  }
  const done = items.filter((i) => i.done).length;
  return (
    <ul
      ref={list}
      className="checklist"
      aria-label={`Checklist, ${done} of ${items.length} done`}
    >
      {items.map((item, i) => (
        <li
          key={item.id}
          className={`checklist-item${item.done ? ' is-done' : ''}`}
        >
          <button
            className="checklist-check"
            role="checkbox"
            aria-checked={item.done}
            aria-label={item.title || 'Checklist item'}
            onClick={() => save(edit(item.id, { done: !item.done }))}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 12.5l4 4L18 8" />
            </svg>
          </button>
          <input
            data-item={item.id}
            className="checklist-title"
            aria-label="Checklist item"
            maxLength={1000}
            enterKeyHint="next"
            value={item.title}
            onChange={(e) => save(edit(item.id, { title: e.target.value }))}
            onKeyDown={(e) => key(e, i)}
            onPaste={(e) => paste(e, i)}
          />
        </li>
      ))}
    </ul>
  );
}
