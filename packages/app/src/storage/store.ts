import {
  emptyState,
  mutate,
  reconcile,
  restore,
  type Fields,
  type State,
} from './model';
import { native, request } from './driver';
import * as widget from './widget';
import {
  arranging,
  completion,
  epicDeletion,
  listDeletion,
  newEpic,
  newList,
  newTask,
  reordering,
  sectionDeletion,
  trashing,
  type Changes,
} from './ops';
export { epicColors } from './ops';
let state = emptyState();
let ready = false;
let error = '';
let syncStatus = native ? 'Choose a sync folder' : 'Stored in this browser';
let folder = '';
// When the sync folder was last checked without a problem (ms, 0 for never),
// and whether the last check failed.
let syncedAt = 0;
let syncFailed = false;
let queue = Promise.resolve();
const listeners = new Set<() => void>();
let snapshot = {
  state,
  ready,
  error,
  syncStatus,
  folder,
  syncedAt,
  syncFailed,
};
function emit() {
  snapshot = {
    state,
    ready,
    error,
    syncStatus,
    folder,
    syncedAt,
    syncFailed,
  };
  listeners.forEach((f) => f());
}
function run<T>(work: () => Promise<T>) {
  const next = queue.then(work).catch((e) => {
    error = String(e instanceof Error ? e.message : e);
    emit();
    return undefined;
  });
  queue = next.then(() => undefined);
  return next;
}
// The state as last saved, or '' while a save is under way or failed, and
// as last written to the sync folder, and when. A sync saves and writes only
// what changed, so an idle app leaves the disk and iCloud alone.
let saved = '';
let pushed = '';
let pushedAt = 0;
// A device's file is rewritten at least this often, so other devices never
// mistake a quiet one for gone.
const heartbeat = 24 * 60 * 60 * 1000;
async function persist(next: State, text = JSON.stringify(next)) {
  state = next;
  emit();
  saved = '';
  await request('save', text);
  saved = text;
  if (error) {
    error = '';
    emit();
  }
  await widget.publish(next);
}
function pending() {
  if (!folder || syncStatus === 'Changes pending') return;
  syncStatus = 'Changes pending';
  emit();
}
// A version 2 database loads as it was saved; anything else is saved again
// as one, as is a new device's empty state so its id stays.
const current = /^\s*\{\s*"version"\s*:\s*2\b/;
let started: Promise<void> | undefined;
export function start() {
  return (started ??= run(async () => {
    const result = await request('load');
    state = result.data ? restore(result.data) : emptyState();
    if (result.data && current.test(result.data)) {
      saved = JSON.stringify(state);
      await widget.publish(state);
    } else await persist(state);
    folder = result.folder ?? '';
    ready = true;
    emit();
  }));
}
export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const getSnapshot = () => snapshot;

// Undo and Redo. Each recorded edit keeps the changes that reverse it,
// worked out from the state before it, and those that make it again.
// Permanent deletions can't be reversed, so they are not recorded, and an
// edit that adds a record can't be redone once undone, since undoing it
// deletes that record.
type Entry = {
  id: number;
  label: string;
  undo: Changes;
  redo: Changes;
  // Records the edit added.
  added: string[];
};
let past: Entry[] = [];
let future: Entry[] = [];
let entries = 0;
const textKeys = new Set(['title', 'notes', 'checklist']);
// Whether `changes` only change the title, notes or checklist of the record
// `id`.
const textOnly = (changes: Changes, id: string) =>
  changes.every(
    ([changed, patch]) =>
      changed === id && Object.keys(patch).every((k) => textKeys.has(k)),
  );
function record(before: State, changes: Changes, label: string) {
  if (changes.some(([, patch]) => patch.deleted)) {
    // An untitled to-do deleted as its editor closes was never really added.
    const [[id]] = changes;
    const top = past.at(-1);
    if (changes.length === 1 && top?.added.length === 1 && top.added[0] === id)
      past.pop();
    return undefined;
  }
  const reverse = new Map<string, Partial<Fields>>();
  const added: string[] = [];
  for (const [id, patch] of changes) {
    const old = before.tasks[id];
    if (!old) {
      if (!added.includes(id)) added.push(id);
      reverse.set(id, { deleted: true });
      continue;
    }
    const undo = reverse.get(id) ?? {};
    for (const key of Object.keys(patch) as (keyof Fields)[])
      if (!(key in undo)) Object.assign(undo, { [key]: old[key] });
    reverse.set(id, undo);
  }
  // Typing into the same to-do in pauses is one edit, as is naming a to-do
  // just added.
  const top = past.at(-1);
  const [first] = changes;
  if (
    top &&
    first &&
    textOnly(changes, first[0]) &&
    (textOnly(top.redo, first[0]) ||
      (top.added.length === 1 && top.added[0] === first[0]))
  ) {
    const undo = top.undo.find(([id]) => id === first[0]);
    if (undo && !undo[1].deleted)
      for (const [key, value] of Object.entries(reverse.get(first[0]) ?? {}))
        if (!(key in undo[1])) Object.assign(undo[1], { [key]: value });
    top.redo = [...top.redo, ...changes];
    future = [];
    return top.id;
  }
  const entry = {
    id: ++entries,
    label,
    undo: [...reverse].reverse(),
    redo: changes,
    added,
  };
  past = [...past.slice(-99), entry];
  future = [];
  return entry.id;
}
// Applies `changes`, returning the id of the recorded edit, if recorded.
async function change(changes: Changes, label: string | null) {
  if (!ready) throw Error('Storage is not ready');
  if (!changes.length) return undefined;
  const before = state;
  await persist(
    changes.reduce((next, [id, patch]) => mutate(next, id, patch), state),
  );
  pending();
  return label === null ? undefined : record(before, changes, label);
}
export const updateAll = (changes: Changes, label = 'Edit') =>
  run(() => change(changes, label));
export const update = (id: string, patch: Partial<Fields>, label?: string) =>
  updateAll([[id, patch]], label);
// Whether an edit still has a record left to change.
const live = (entry: Entry) =>
  entry.undo.some(([id]) => state.tasks[id] && !state.tasks[id].deleted);
// Undoes the last edit, or the edit `id` if given, and returns its label.
export function undo(id?: number) {
  return run(async () => {
    while (past.length) {
      const at =
        id === undefined ? past.length - 1 : past.findIndex((e) => e.id === id);
      if (at < 0) return undefined;
      const [entry] = past.splice(at, 1);
      if (!live(entry)) {
        if (id !== undefined) return undefined;
        continue;
      }
      await change(entry.undo, null);
      if (!entry.added.length) future.push(entry);
      return entry.label;
    }
    return undefined;
  });
}
// Makes the last undone edit again, and returns its label.
export function redo() {
  return run(async () => {
    const entry = future.pop();
    if (!entry) return undefined;
    await change(entry.redo, null);
    past.push(entry);
    return entry.label;
  });
}

export const setTrashed = (id: string, trashed: boolean) =>
  setTrashedAll([id], trashed);
export const setTrashedAll = (ids: string[], trashed: boolean) =>
  updateAll(
    ids.map((id) => [id, trashing(trashed)]),
    trashed ? 'Move to Trash' : 'Put Back',
  );
export const setCompleted = (id: string, completed: boolean, forever = false) =>
  updateAll(
    completion(state, id, completed, forever),
    completed ? 'Complete' : 'Mark as Not Completed',
  );
// Picks the to-dos `ids` for the goal of `day`, dropping any others.
export function setPlan(day: string, ids: string[]) {
  const picked = new Set(ids);
  return updateAll(
    Object.values(state.tasks)
      .filter((t) => !t.deleted && (t.planned === day) !== picked.has(t.id))
      .map((t): [string, Partial<Fields>] => [
        t.id,
        { planned: picked.has(t.id) ? day : '' },
      ]),
    'Plan',
  );
}
// Moves the to-dos `ids` just above `before` among `shown`, the group they
// are dropped in, in display order; `patch` also moves them there, such as
// to another section.
export const reorder = (
  shown: Parameters<typeof reordering>[0],
  ids: string[],
  before: string | null,
  patch: Partial<Fields> = {},
) =>
  updateAll(
    reordering(shown, ids, before).map(([id, order]) => [
      id,
      { ...order, ...patch },
    ]),
    'Reorder',
  );
// Moves the areas, sections or epics `ids` just before `before` among
// `shown`, the others of their kind in display order.
export const arrange = (
  shown: Parameters<typeof arranging>[0],
  ids: string[],
  before: string | null,
) => updateAll(arranging(shown, ids, before), 'Reorder');
// Moves the record `id` a place up or down among `siblings`, the records of
// its kind shown beside it, in display order. Projects place like to-dos;
// areas, sections and epics by position.
export function nudge(
  siblings: (Fields & { id: string })[],
  id: string,
  step: -1 | 1,
) {
  const at = siblings.findIndex((s) => s.id === id);
  const to = at + step;
  if (at < 0 || to < 0 || to >= siblings.length) return;
  const before = step < 0 ? siblings[to].id : (siblings[to + 1]?.id ?? null);
  const place = siblings[at].kind === 'project' ? reordering : arranging;
  return updateAll(place(siblings, [id], before), 'Reorder');
}
// Applies the to-dos completed or opened again in the iPhone's widget, each
// as of when it was ticked, then lets the widget forget them.
export function applyWidget() {
  return run(async () => {
    if (!ready) return;
    const ticked = await widget.ticks();
    if (!ticked.length) return;
    const last = new Map(ticked.map((t) => [t.id, t]));
    const changes = [...last.values()]
      .filter(
        ({ id, completed }) =>
          state.tasks[id] &&
          !state.tasks[id].deleted &&
          state.tasks[id].completed !== completed,
      )
      .flatMap(({ id, completed, at }) =>
        completion(state, id, completed).map(
          ([changed, patch]): [string, Partial<Fields>] => [
            changed,
            changed === id && completed ? { ...patch, completedAt: at } : patch,
          ],
        ),
      );
    await change(changes, null);
    await widget.clearTicks(ticked.length);
  });
}
// Trashed to-dos are permanently deleted three months after being trashed.
export function purgeTrash() {
  return run(async () => {
    if (!ready) return;
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - 3);
    const expired = Object.values(state.tasks).filter(
      (t) => t.trashed && !t.deleted && t.trashedAt && t.trashedAt < +cutoff,
    );
    await change(
      expired.map((t) => [t.id, { deleted: true }]),
      null,
    );
  });
}
// `fields` can give the new to-do a date or plan it for a day.
export async function add(
  list = '',
  section = '',
  fields: Partial<Fields> = {},
) {
  const id = crypto.randomUUID();
  await update(id, { ...newTask(list, section), ...fields }, 'New To-Do');
  return id;
}
// A new project or area, or a section of the project `list`.
export async function addList(kind: 'project' | 'area' | 'section', list = '') {
  const id = crypto.randomUUID();
  await update(
    id,
    newList(kind, list),
    kind === 'project'
      ? 'New Project'
      : kind === 'area'
        ? 'New Area'
        : 'New Section',
  );
  return id;
}
export const move = (id: string, list: string) =>
  update(id, { list, section: '', epic: '' }, 'Move');
// Moves the to-dos `ids` to `list`, into its `section` if given. Each keeps
// its epic only when it stays in its project.
export const moveAll = (ids: string[], list: string, section = '') =>
  updateAll(
    ids.map((id) => [
      id,
      state.tasks[id]?.list === list
        ? { section }
        : { list, section, epic: '' },
    ]),
    'Move',
  );
// A new, untitled epic of `project`, taking the next colour in turn.
export async function addEpic(project: string) {
  const id = crypto.randomUUID();
  await update(id, newEpic(state, project), 'New Epic');
  return id;
}
export const deleteEpic = (id: string) => updateAll(epicDeletion(state, id));
export const deleteSection = (id: string) =>
  updateAll(sectionDeletion(state, id));
export const deleteList = (id: string) => updateAll(listDeletion(state, id));
export function sync() {
  return run(async () => {
    if (!ready || !native || !folder) return;
    syncStatus = 'Syncing…';
    emit();
    try {
      // A save that failed is tried again before anything is merged.
      if (!saved) {
        const text = JSON.stringify(state);
        await request('save', text);
        saved = text;
      }
      const result = reconcile(
        state,
        await request('pull', state.device),
        Date.now(),
      );
      const text = JSON.stringify(result.state);
      if (text !== saved) await persist(result.state, text);
      // Legacy files are removed only once this device's file holds them.
      const now = Date.now();
      if (
        text !== pushed ||
        result.retired.length ||
        result.imported.length ||
        now - pushedAt > heartbeat
      ) {
        await request(
          'push',
          JSON.stringify({
            device: state.device,
            snapshot: JSON.stringify({ ...state, saved: now }),
            retired: result.retired,
            legacy: result.imported,
          }),
        );
        pushed = text;
        pushedAt = now;
      }
      const { failures } = result;
      if (failures.length)
        throw Error(
          `${failures.length} sync file(s) could not be imported. ${failures[0]}`,
        );
      syncStatus = `Folder checked ${new Date().toLocaleTimeString()}`;
      syncedAt = Date.now();
      syncFailed = false;
    } catch (e) {
      syncStatus = 'Sync pending — retry';
      syncFailed = true;
      throw e;
    } finally {
      emit();
    }
  });
}
export function chooseFolder() {
  return run(async () => {
    const r = await request('choose');
    if (r.folder) {
      folder = r.folder;
      error = '';
      // A newly chosen folder gets this device's file at once.
      pushed = '';
      syncStatus = 'Folder connected';
      emit();
    }
  }).then(sync);
}
export function disconnect() {
  return run(async () => {
    await request('disconnect');
    folder = '';
    syncedAt = 0;
    syncFailed = false;
    syncStatus = 'Choose a sync folder';
    emit();
  });
}
export function retry() {
  if (!ready) {
    started = undefined;
    return start();
  }
  return run(async () => {
    await persist(state);
  }).then(sync);
}
