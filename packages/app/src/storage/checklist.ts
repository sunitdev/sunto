// A to-do's checklist: steps ticked off on their own, kept in the to-do's
// `checklist` field as JSON. Text that isn't a checklist reads as none.
export type ChecklistItem = { id: string; title: string; done: boolean };

export function parseChecklist(text: string): ChecklistItem[] {
  if (!text) return [];
  try {
    const items: unknown = JSON.parse(text);
    if (!Array.isArray(items)) return [];
    return items.flatMap((item: Partial<ChecklistItem> | null) =>
      item &&
      typeof item.id === 'string' &&
      typeof item.title === 'string' &&
      typeof item.done === 'boolean'
        ? [{ id: item.id, title: item.title, done: item.done }]
        : [],
    );
  } catch {
    return [];
  }
}
export const formatChecklist = (items: ChecklistItem[]) =>
  items.length ? JSON.stringify(items) : '';
// A new item, ready to be named.
export const newItem = (title = ''): ChecklistItem => ({
  id: crypto.randomUUID(),
  title,
  done: false,
});
// How many of a checklist's items are ticked, of how many, leaving out
// unnamed ones; undefined without any.
export function checklistProgress(text: string) {
  const items = parseChecklist(text).filter((i) => i.title.trim());
  return items.length
    ? { done: items.filter((i) => i.done).length, total: items.length }
    : undefined;
}
// The same steps, none ticked, for a repeating to-do's next occurrence.
export const resetChecklist = (text: string) =>
  formatChecklist(
    parseChecklist(text).map((item) => ({ ...item, done: false })),
  );
// The items' titles, one to a line, for searching.
export const checklistText = (text: string) =>
  parseChecklist(text)
    .map((i) => i.title)
    .join('\n');
