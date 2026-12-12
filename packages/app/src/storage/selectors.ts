// Pure queries over the stored state that decide what each view shows.
import type { View } from '../views';
import type { State, Task } from './model';
import { position, rank } from './ops';
import { checklistText } from './checklist';

export const completedTime = (t: Task) => t.completedAt || t.created;

// Areas, sections and epics by their position, oldest first unless moved.
const byPosition = (a: Task, b: Task) =>
  position(a) - position(b) || a.id.localeCompare(b.id);

// The live areas, projects, sections, epics and to-dos, and how they belong
// to each other.
export function organize(state: State) {
  const live = Object.values(state.tasks).filter((t) => !t.deleted);
  const areas = live.filter((t) => t.kind === 'area').sort(byPosition);
  // Projects newest first, unless moved by hand.
  const projects = live
    .filter((t) => t.kind === 'project')
    .sort((a, b) => rank(b) - rank(a) || a.id.localeCompare(b.id));
  const lists = Object.fromEntries(
    [...areas, ...projects].map((l) => [l.id, l]),
  );
  const todos = live.filter((t) => t.kind === 'task');
  const sections = live.filter((t) => t.kind === 'section').sort(byPosition);
  // Records grouped by their list, so each lookup is direct.
  const byList = (records: Task[]) => {
    const map = new Map<string, Task[]>();
    for (const r of records) {
      const group = map.get(r.list);
      if (group) group.push(r);
      else map.set(r.list, [r]);
    }
    return map;
  };
  const sectionMap = byList(sections);
  const none: Task[] = [];
  // A project's sections, in the order they were added unless moved.
  const sectionsOf = (project: string) => sectionMap.get(project) ?? none;
  const epics = live.filter((t) => t.kind === 'epic').sort(byPosition);
  const epicMap = byList(epics);
  const epicById = new Map(epics.map((e) => [e.id, e]));
  // A project's epics, in the order they were added unless moved.
  const epicsOf = (project: string) => epicMap.get(project) ?? none;
  // A to-do's epic, if it is still one of its project's.
  const epicOf = (t: Task) => {
    const epic = t.epic ? epicById.get(t.epic) : undefined;
    return epic?.list === t.list ? epic : undefined;
  };
  // To-dos whose project was deleted on another device fall back to the Inbox.
  const listOf = (t: Task) => (lists[t.list] ? t.list : '');
  const areaOf = (p: Task) => (lists[p.list]?.kind === 'area' ? p.list : '');
  // How many of each list's to-dos are not trashed, and how many of those
  // are completed.
  const tally = new Map<string, [number, number]>();
  for (const t of todos)
    if (!t.trashed) {
      const [all, done] = tally.get(t.list) ?? [0, 0];
      tally.set(t.list, [all + 1, done + (t.completed ? 1 : 0)]);
    }
  // The share of a list's to-dos that are completed.
  function progress(id: string) {
    const [all, done] = tally.get(id) ?? [0, 0];
    return all ? done / all : 0;
  }
  const inboxCount = todos.filter(
    (t) => !listOf(t) && !t.trashed && !t.completed && t.title.trim(),
  ).length;
  // The Inbox ('') and every list, in sidebar order: projects outside an
  // area, then each area followed by its projects.
  const order = [
    '',
    ...projects.filter((p) => !areaOf(p)).map((p) => p.id),
    ...areas.flatMap((a) => [
      a.id,
      ...projects.filter((p) => areaOf(p) === a.id).map((p) => p.id),
    ]),
  ];
  return {
    areas,
    projects,
    lists,
    todos,
    sectionsOf,
    epicsOf,
    epicOf,
    listOf,
    areaOf,
    progress,
    inboxCount,
    order,
  };
}
export type Library = ReturnType<typeof organize>;

// For the day `today`: the open to-dos due then or overdue, earliest first,
// and the to-dos picked for its goal.
export function dayPlan({ todos }: Library, today: string) {
  const due = todos
    .filter(
      (t) =>
        !t.trashed &&
        !t.completed &&
        t.date &&
        t.date <= today &&
        t.title.trim(),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  const goal = todos.filter((t) => t.planned === today && !t.trashed);
  return { due, goal };
}
export type Day = ReturnType<typeof dayPlan>;

// Text in lower case without accents, so searches ignore both.
const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// Each to-do's folded title, notes and checklist. Records are replaced, never changed,
// so a record's text is folded once.
const folded = new WeakMap<Task, string>();
function textOf(t: Task) {
  let text = folded.get(t);
  if (text === undefined) {
    text = fold(`${t.title}\n${t.notes}\n${checklistText(t.checklist)}`);
    folded.set(t, text);
  }
  return text;
}
// The folded words of the last query, which every to-do is matched against.
let last = { query: '', words: [''] };
// Whether every word of `query` is in the to-do's title or notes. An empty
// query matches every to-do.
export function matches(t: Task, query: string) {
  if (last.query !== query) last = { query, words: fold(query).split(/\s+/) };
  const text = textOf(t);
  return last.words.every((word) => text.includes(word));
}

// The to-dos `view` shows, in display order. `list` is the open project or
// area ('' for the Inbox), `epic` the project's epic to show alone ('' for
// all), `today` the current day, and `query` the text searched for in Search
// and the Logbook. Search shows the open to-dos matching it, and nothing
// until it is typed. The to-do being edited stays visible, and so does one
// just completed while it lingers; the goal keeps them all.
export function visibleTasks(
  { todos, listOf }: Library,
  view: View,
  options: {
    list: string;
    epic?: string;
    today: string;
    query?: string;
    editing: string | null;
    lingering: Record<string, true>;
  },
) {
  const { list, epic, today, query = '', editing, lingering } = options;
  const open = (t: Task) => !t.completed || lingering[t.id];
  const shows = (t: Task) =>
    view === 'logbook'
      ? t.completed && !lingering[t.id] && matches(t, query)
      : view === 'search'
        ? open(t) && !!query.trim() && matches(t, query)
        : view === 'today'
          ? !!t.date && t.date <= today && open(t)
          : view === 'goal'
            ? t.planned === today
            : listOf(t) === list && open(t) && (!epic || t.epic === epic);
  return todos
    .filter((t) =>
      view === 'trash'
        ? t.trashed
        : !t.trashed && (t.id === editing || shows(t)),
    )
    .sort(
      view === 'logbook'
        ? (a, b) => completedTime(b) - completedTime(a)
        : view === 'trash'
          ? (a, b) => b.trashedAt - a.trashedAt
          : (a, b) => rank(b) - rank(a) || a.id.localeCompare(b.id),
    );
}

// `list` is the project or area ('' for the Inbox) of a group by list.
export type Group = {
  key: string;
  section?: Task;
  list?: string;
  tasks: Task[];
};

// The Logbook groups to-dos by the day they were completed. A project with
// `sections` groups by section, after any to-dos in none, keeping empty
// sections. Other views show a single group.
export function groupTasks(
  tasks: Task[],
  view: View,
  sections: Task[] = [],
): Group[] {
  if (sections.length) {
    const ids = new Set(sections.map((s) => s.id));
    const loose = tasks.filter((t) => !ids.has(t.section));
    return [
      ...(loose.length ? [{ key: 'none', tasks: loose }] : []),
      ...sections.map((section) => ({
        key: section.id,
        section,
        tasks: tasks.filter((t) => t.section === section.id),
      })),
    ];
  }
  const groups: Group[] = [];
  for (const task of tasks) {
    const key =
      view === 'logbook' ? new Date(completedTime(task)).toDateString() : view;
    if (groups.at(-1)?.key !== key) groups.push({ key, tasks: [] });
    groups.at(-1)!.tasks.push(task);
  }
  return groups;
}

// Today, Search and the goal group to-dos by their list, in sidebar order.
export function groupByList(tasks: Task[], { order, listOf }: Library) {
  return order
    .map((list) => ({
      key: list || 'inbox',
      list,
      tasks: tasks.filter((t) => listOf(t) === list),
    }))
    .filter((g) => g.tasks.length > 0);
}

// The goal groups its open to-dos by list, and gathers the completed ones at
// the end in the order they were completed, so opening one again returns it
// to its list.
export function groupGoal(tasks: Task[], library: Library): Group[] {
  const done = tasks
    .filter((t) => t.completed)
    .sort((a, b) => completedTime(a) - completedTime(b));
  return [
    ...groupByList(
      tasks.filter((t) => !t.completed),
      library,
    ),
    ...(done.length ? [{ key: 'completed', tasks: done }] : []),
  ];
}
