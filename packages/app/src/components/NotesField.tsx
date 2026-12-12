import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { continueList, toggleTask } from '../markdown';
import { Markdown } from './Markdown';

// Types `text` over the field's selection, keeping it in the field's own undo
// history where the browser allows.
function insert(field: HTMLTextAreaElement, text: string) {
  field.focus();
  const done = text
    ? document.execCommand('insertText', false, text)
    : document.execCommand('delete');
  if (done) return;
  field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
// Cmd+B and Cmd+I make the selection bold or italic, and Enter carries a
// list on to its next item. Returns whether the key was used.
function markdownKey(e: KeyboardEvent<HTMLTextAreaElement>) {
  const field = e.currentTarget;
  const mod = e.metaKey || e.ctrlKey;
  const key = e.key.toLowerCase();
  if (mod && !e.altKey && !e.shiftKey && (key === 'b' || key === 'i')) {
    e.preventDefault();
    const mark = key === 'b' ? '**' : '*';
    const { selectionStart: start, selectionEnd: end, value } = field;
    const chosen = value.slice(start, end);
    insert(field, mark + chosen + mark);
    field.setSelectionRange(
      start + mark.length,
      start + mark.length + chosen.length,
    );
    return true;
  }
  if (
    e.key !== 'Enter' ||
    e.shiftKey ||
    mod ||
    e.altKey ||
    field.selectionStart !== field.selectionEnd
  )
    return false;
  const { selectionStart: at, value } = field;
  const lineStart = value.lastIndexOf('\n', at - 1) + 1;
  const after = value.indexOf('\n', at);
  // Only at the end of the item's text.
  if (value.slice(at, after < 0 ? value.length : after).trim()) return false;
  const next = continueList(value.slice(lineStart, at));
  if (!next) return false;
  e.preventDefault();
  if (next.replace) field.setSelectionRange(lineStart, at);
  insert(field, next.text);
  return true;
}

// Notes in Markdown: formatted until clicked, then edited as text, and back
// once the field loses focus. Empty notes show the field itself. A ticked box
// in a task list saves straight away; following a link leaves them be.
export function NotesField({
  value,
  change,
  className,
  label,
  rows,
  maxLength,
  onEscape,
}: {
  value: string;
  change: (value: string) => void;
  className: string;
  label: string;
  rows: number;
  maxLength: number;
  onEscape?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = field.current;
    if (!editing || !el || document.activeElement === el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);
  if (!editing && value.trim())
    return (
      <div
        className={`${className} notes-view`}
        tabIndex={0}
        aria-label={`${label}. Press Enter to edit`}
        onClick={(e) => {
          // Selecting text to copy it, or using a link or box, isn't editing.
          if (
            getSelection()?.toString() ||
            (e.target as Element).closest('a, button')
          )
            return;
          setEditing(true);
        }}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            setEditing(true);
          } else if (e.key === 'Escape') onEscape?.();
        }}
      >
        <Markdown
          text={value}
          toggle={(line) => change(toggleTask(value, line))}
        />
      </div>
    );
  return (
    <textarea
      ref={field}
      className={className}
      maxLength={maxLength}
      aria-label={label}
      placeholder="Notes"
      rows={rows}
      value={value}
      onChange={(e) => change(e.target.value)}
      onFocus={() => setEditing(true)}
      onBlur={() => setEditing(false)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || markdownKey(e)) return;
        if (e.key === 'Escape') onEscape?.();
      }}
    />
  );
}
