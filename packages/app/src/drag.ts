import type { DragEvent } from 'react';
import type { Task } from './storage/model';

// To-dos are dragged by id under their own type, so drop targets can tell
// them from dragged projects and text while the drag is under way. Dragging
// one of several selected to-dos drags them all, as `ids`.
export const taskType = 'application/x-sunto-task';
const type = taskType;
export function startTaskDrag(e: DragEvent, task: Task, ids = [task.id]) {
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData(type, ids.join('\n'));
  e.dataTransfer.setData('text/plain', task.title);
}
// Handlers for an element that accepts dropped to-dos, calling `drop` for
// each. `hover` reports when a to-do is dragged over or away from it.
export function taskDropTarget(
  hover: (over: boolean) => void,
  drop: (id: string) => void,
) {
  return {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(type)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      hover(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (
        e.relatedTarget instanceof Node &&
        e.currentTarget.contains(e.relatedTarget)
      )
        return;
      hover(false);
    },
    onDrop: (e: DragEvent) => {
      const ids = e.dataTransfer.getData(type);
      if (!ids) return;
      e.preventDefault();
      e.stopPropagation();
      hover(false);
      ids.split('\n').forEach(drop);
    },
  };
}
// The to-dos being dragged, read on drop.
export const draggedTasks = (e: DragEvent) =>
  e.dataTransfer.getData(type).split('\n').filter(Boolean);

// Sections and epics are dragged by id under their own types, and dropped
// before or after one of their kind to take its place.
export const sectionType = 'application/x-sunto-section';
export const epicType = 'application/x-sunto-epic';
const sides = ['drop-before', 'drop-after'];
// Whether the pointer is past the middle of the element under it, across
// for a row of chips or columns, down for a column of rows.
function after(e: DragEvent, across: boolean) {
  const r = e.currentTarget.getBoundingClientRect();
  return across
    ? e.clientX > r.left + r.width / 2
    : e.clientY > r.top + r.height / 2;
}
// Handlers for an element that something dragged as `kind` lands before or
// after, calling `drop` with its id.
export function placeTarget(
  kind: string,
  across: boolean,
  drop: (id: string, after: boolean) => void,
) {
  return {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(kind)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      const past = after(e, across);
      e.currentTarget.classList.toggle(sides[0], !past);
      e.currentTarget.classList.toggle(sides[1], past);
    },
    onDragLeave: (e: DragEvent) => {
      if (
        e.relatedTarget instanceof Node &&
        e.currentTarget.contains(e.relatedTarget)
      )
        return;
      e.currentTarget.classList.remove(...sides);
    },
    onDrop: (e: DragEvent) => {
      e.currentTarget.classList.remove(...sides);
      const id = e.dataTransfer.getData(kind);
      if (!id) return;
      e.preventDefault();
      e.stopPropagation();
      drop(id, after(e, across));
    },
  };
}
// Starts dragging the record `id` as `kind`, showing `image` (or the dragged
// element) under the pointer.
export function startPlaceDrag(
  e: DragEvent,
  kind: string,
  id: string,
  image?: Element | null,
) {
  e.stopPropagation();
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData(kind, id);
  if (image) e.dataTransfer.setDragImage(image, 16, 16);
}
type Handlers = Partial<
  Record<'onDragOver' | 'onDragLeave' | 'onDrop', (e: DragEvent) => void>
>;
// Handlers that run both sets of handlers in turn.
export function bothTargets(a: Handlers, b: Handlers): Handlers {
  const keys = ['onDragOver', 'onDragLeave', 'onDrop'] as const;
  return Object.fromEntries(
    keys.map((k) => [
      k,
      (e: DragEvent) => {
        a[k]?.(e);
        b[k]?.(e);
      },
    ]),
  );
}
// Where to place a record dropped `after` (or before) `target` among
// `siblings`: the record it then goes before, or null for the end.
export function beforeOf(
  siblings: { id: string }[],
  dragged: string,
  target: string,
  after: boolean,
) {
  if (!after) return target;
  const rest = siblings.filter((s) => s.id !== dragged);
  const at = rest.findIndex((s) => s.id === target);
  return rest[at + 1]?.id ?? null;
}
