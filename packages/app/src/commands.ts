// What the desktop menus and keyboard shortcuts do. The Mac app's menus
// (apps/desktop/main.cjs) send these by name, with the same shortcuts.
export const commands = [
  'new-todo',
  'new-project',
  'new-area',
  'find',
  'complete',
  'today',
  'tomorrow',
  'set-date',
  'move',
  'checklist',
  'trash',
  'show-inbox',
  'show-today',
  'show-goal',
  'show-logbook',
  'show-trash',
  'show-settings',
  'shortcuts',
] as const;
export type Command = (typeof commands)[number];
export const isCommand = (value: unknown): value is Command =>
  commands.includes(value as Command);
// A shortcut: Cmd (Ctrl elsewhere) with `key`, and Shift or Option if set.
export type Shortcut = {
  command: Command;
  key: string;
  shift?: boolean;
  alt?: boolean;
};
export const shortcuts: Shortcut[] = [
  { command: 'new-todo', key: 'n' },
  { command: 'new-project', key: 'n', shift: true },
  { command: 'find', key: 'f' },
  { command: 'complete', key: 'k' },
  { command: 'today', key: 't' },
  { command: 'tomorrow', key: 't', shift: true },
  { command: 'set-date', key: 'd', shift: true },
  { command: 'move', key: 'm', shift: true },
  { command: 'checklist', key: 'c', shift: true },
  { command: 'show-inbox', key: '1' },
  { command: 'show-today', key: '2' },
  { command: 'show-goal', key: '3' },
  { command: 'show-logbook', key: '4' },
  { command: 'show-trash', key: '5' },
  { command: 'show-settings', key: ',' },
  { command: 'shortcuts', key: '/' },
];
// The shortcut a key press makes, if any.
export function shortcutFor(e: KeyboardEvent) {
  if (!(e.metaKey || e.ctrlKey) || e.isComposing) return undefined;
  // With Shift, some keys report the character they type, like '?' for '/'.
  const key = e.code.startsWith('Key')
    ? e.code.slice(3).toLowerCase()
    : e.code.startsWith('Digit')
      ? e.code.slice(5)
      : e.code === 'Comma'
        ? ','
        : e.code === 'Slash'
          ? '/'
          : e.key.toLowerCase();
  return shortcuts.find(
    (s) => s.key === key && !!s.shift === e.shiftKey && !!s.alt === e.altKey,
  );
}
// How a command's shortcut reads, as in a Mac menu.
export function keysOf(command: Command) {
  const s = shortcuts.find((x) => x.command === command);
  if (!s) return '';
  return `${s.alt ? '⌥' : ''}${s.shift ? '⇧' : ''}⌘${s.key.toUpperCase()}`;
}
