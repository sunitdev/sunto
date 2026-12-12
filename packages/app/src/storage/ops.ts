// The edits behind each action, as changes to apply to `state`. They are
// pure so the app and the MCP server share them.
import type { Fields, State } from './model';
import { nextDate, parseRepeat } from './dates';
import { resetChecklist } from './checklist';

export type Changes = [string, Partial<Fields>][];

export const newTask = (
  list: string,
  section: string,
  epic = '',
): Partial<Fields> => ({
  kind: 'task',
  list,
  section,
  epic,
  title: '',
  notes: '',
  completed: false,
  completedAt: 0,
  trashed: false,
  trashedAt: 0,
  deleted: false,
  created: Date.now(),
});
// A new project or area, or a section of the project `list`.
export const newList = (
  kind: 'project' | 'area' | 'section',
  list = '',
): Partial<Fields> => ({
  kind,
  list,
  icon: '',
  title: '',
  notes: '',
  deleted: false,
  created: Date.now(),
});
// The epic colours, in the order new epics take them.
export const epicColors = [
  '#EF4444',
  '#F59E0B',
  '#10B981',
  '#0EA5E9',
  '#8B5CF6',
  '#EC4899',
];
// A new, untitled epic of `project`, taking the next colour in turn.
export function newEpic(state: State, project: string): Partial<Fields> {
  const count = Object.values(state.tasks).filter(
    (t) => t.kind === 'epic' && t.list === project && !t.deleted,
  ).length;
  return {
    kind: 'epic',
    list: project,
    color: epicColors[count % epicColors.length],
    title: '',
    deleted: false,
    created: Date.now(),
  };
}
export const trashing = (trashed: boolean): Partial<Fields> =>
  trashed
    ? { trashed, trashedAt: Date.now() }
    : { trashed, trashedAt: 0, deletedFrom: '' };
// Moving a to-do's date past the day it was planned for, or removing it,
// takes it out of that day's goal, which holds only to-dos due by then.
export const rescheduling = (
  task: Fields,
  patch: Partial<Fields>,
): Partial<Fields> =>
  patch.date !== undefined &&
  task.planned &&
  !(patch.date && patch.date <= task.planned)
    ? { ...patch, planned: '' }
    : patch;
// Completing a repeating to-do adds its next occurrence in the same place,
// and the completed one stops repeating. Completing it `forever` adds none.
export function completion(
  state: State,
  id: string,
  completed: boolean,
  forever = false,
): Changes {
  const task = state.tasks[id];
  if (completed && forever)
    return [[id, { completed, completedAt: Date.now(), repeat: '' }]];
  const rule =
    completed && task && !task.trashed && task.date
      ? parseRepeat(task.repeat)
      : null;
  if (!rule)
    return [[id, { completed, completedAt: completed ? Date.now() : 0 }]];
  return [
    [id, { completed, completedAt: Date.now(), repeat: '' }],
    [
      crypto.randomUUID(),
      {
        ...newTask(task.list, task.section, task.epic),
        title: task.title,
        notes: task.notes,
        ...(task.checklist && { checklist: resetChecklist(task.checklist) }),
        date: nextDate(task.date, rule),
        repeat: task.repeat,
        created: task.created,
        order: task.order,
      },
    ],
  ];
}
// The epic's to-dos stay in its project, outside any epic.
export function epicDeletion(state: State, id: string): Changes {
  const tasks = Object.values(state.tasks).filter(
    (t) => t.kind === 'task' && t.epic === id && !t.deleted,
  );
  return [
    ...tasks.map((t): [string, Partial<Fields>] => [t.id, { epic: '' }]),
    [id, { deleted: true }],
  ];
}
// The section's to-dos stay in its project, outside any section.
export function sectionDeletion(state: State, id: string): Changes {
  const tasks = Object.values(state.tasks).filter(
    (t) => t.kind === 'task' && t.section === id && !t.deleted,
  );
  return [
    ...tasks.map((t): [string, Partial<Fields>] => [t.id, { section: '' }]),
    [id, { deleted: true }],
  ];
}
// The project or area, and a project's sections and epics, can't be restored;
// its to-dos move to Trash and Put Back returns them to the Inbox, remembering
// the list's name meanwhile. An area's projects are kept, without an area.
export function listDeletion(state: State, id: string): Changes {
  const list = state.tasks[id];
  if (!list) return [];
  const now = Date.now();
  const children = Object.values(state.tasks).filter(
    (t) => t.list === id && !t.deleted,
  );
  return [
    ...children.map((t): [string, Partial<Fields>] => [
      t.id,
      t.kind === 'project'
        ? { list: '' }
        : t.kind === 'task' && t.title.trim()
          ? {
              list: '',
              section: '',
              epic: '',
              deletedFrom:
                list.title ||
                (list.kind === 'area' ? 'New Area' : 'New Project'),
              trashed: true,
              trashedAt: t.trashed ? t.trashedAt : now,
            }
          : { deleted: true },
    ]),
    [id, { deleted: true }],
  ];
}
// Where a to-do sits among its list's: higher comes first. A to-do never
// moved by hand sits where its creation puts it, newest first.
export const rank = (t: Fields) => t.order || t.created;
// The gap left between to-dos placed in turn.
const step = 1000;
// Places the to-dos `ids` together just above `before` among `shown`, a
// group of to-dos in display order, or at its end without `before`. They
// take orders between their new neighbours' ranks, or the whole group is
// numbered again when those are too close to split.
export function reordering(
  shown: (Fields & { id: string })[],
  ids: string[],
  before: string | null,
): Changes {
  const moving = ids.flatMap((id) => shown.find((t) => t.id === id) ?? []);
  const rest = shown.filter((t) => !ids.includes(t.id));
  if (!moving.length) return [];
  const at =
    before === null ? rest.length : rest.findIndex((t) => t.id === before);
  const index = at < 0 ? rest.length : at;
  const above = rest[index - 1];
  const below = rest[index];
  const n = moving.length;
  const hi = above
    ? rank(above)
    : below
      ? rank(below) + (n + 1) * step
      : Date.now();
  // Orders stay above 0, which means none.
  const lo = below ? rank(below) : Math.max(hi - (n + 1) * step, hi / 2);
  const gap = (hi - lo) / (n + 1);
  if (gap > 0.001)
    return moving.map((t, i) => [t.id, { order: hi - gap * (i + 1) }]);
  const final = [...rest.slice(0, index), ...moving, ...rest.slice(index)];
  const top = Math.max(...final.map(rank)) + step;
  return final.map((t, i) => [t.id, { order: top - step * (i + 1) }]);
}
// Where an area, section or epic sits among the others of its kind: lower
// comes first, and one never moved by hand sits where its creation puts it,
// oldest first.
export const position = (t: Fields) => t.order || t.created;
// Places the records `ids` together just before `before` among `shown`, in
// display order by position, or at its end without `before`, as
// `reordering` does for to-dos.
export function arranging(
  shown: (Fields & { id: string })[],
  ids: string[],
  before: string | null,
): Changes {
  const moving = ids.flatMap((id) => shown.find((t) => t.id === id) ?? []);
  const rest = shown.filter((t) => !ids.includes(t.id));
  if (!moving.length || !rest.length) return [];
  const at =
    before === null ? rest.length : rest.findIndex((t) => t.id === before);
  const index = at < 0 ? rest.length : at;
  const above = rest[index - 1];
  const below = rest[index];
  const n = moving.length;
  // Positions stay above 0, which means none.
  const lo = above
    ? position(above)
    : Math.max(position(below) - (n + 1) * step, position(below) / 2);
  const hi = below ? position(below) : lo + (n + 1) * step;
  const gap = (hi - lo) / (n + 1);
  if (gap > 0.001)
    return moving.map((t, i) => [t.id, { order: lo + gap * (i + 1) }]);
  const final = [...rest.slice(0, index), ...moving, ...rest.slice(index)];
  const start = Math.max(Math.min(...final.map(position)), step);
  return final.map((t, i) => [t.id, { order: start + step * i }]);
}
