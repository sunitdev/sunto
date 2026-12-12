import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const compile = (text) =>
  'data:text/javascript;base64,' +
  Buffer.from(
    ts.transpileModule(text, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
  ).toString('base64');
const modelURL = compile(
  readFileSync(
    new URL('../packages/app/src/storage/model.ts', import.meta.url),
    'utf8',
  ),
);
const datesURL = compile(
  readFileSync(
    new URL('../packages/app/src/storage/dates.ts', import.meta.url),
    'utf8',
  ),
);
const checklistURL = compile(
  readFileSync(
    new URL('../packages/app/src/storage/checklist.ts', import.meta.url),
    'utf8',
  ),
);
const opsURL = compile(
  readFileSync(
    new URL('../packages/app/src/storage/ops.ts', import.meta.url),
    'utf8',
  )
    .replace(/(['"])\.\/dates\1/, JSON.stringify(datesURL))
    .replace(/(['"])\.\/checklist\1/, JSON.stringify(checklistURL)),
);
// The iPhone widget's copy of the goal, which the store keeps up to date.
const widgetURL = compile(
  'export const publish = async () => {}; export const ticks = async () => []; export const clearTicks = async () => {};',
);
test('failed local saves retain edits for retry, and export happens only after a successful save', async () => {
  let saved;
  let fail = false;
  let exports = 0;
  globalThis.suntoTestRequest = async (command, data) => {
    if (command === 'load') return { data: saved };
    if (command === 'save') {
      if (fail) throw Error('Disk full');
      saved = data;
      return {};
    }
    if (command === 'choose') return { folder: 'Sunto' };
    if (command === 'pull') return { files: [] };
    if (command === 'push') {
      exports++;
      assert.equal(JSON.parse(saved).version, 2);
      return {};
    }
    return {};
  };
  const driverURL = compile(
    'export const native = true; export const request = (command, data) => globalThis.suntoTestRequest(command, data);',
  );
  const source = readFileSync(
    new URL('../packages/app/src/storage/store.ts', import.meta.url),
    'utf8',
  )
    .replace(/(['"])\.\/model\1/, JSON.stringify(modelURL))
    .replace(/(['"])\.\/driver\1/, JSON.stringify(driverURL))
    .replace(/(['"])\.\/widget\1/, JSON.stringify(widgetURL))
    .replace(/(['"])\.\/ops\1/g, JSON.stringify(opsURL));
  const store = await import(compile(source));
  await store.start();
  await store.chooseFolder();
  const before = exports;
  fail = true;
  const id = await store.add();
  await store.update(id, { title: 'Must survive a failed save' });
  assert.equal(
    store.getSnapshot().state.tasks[id].title,
    'Must survive a failed save',
  );
  assert.match(store.getSnapshot().error, /Disk full/);
  await store.sync();
  assert.equal(exports, before);
  fail = false;
  await store.retry();
  assert.equal(store.getSnapshot().error, '');
  assert.equal(JSON.parse(saved).tasks[id].title, 'Must survive a failed save');
  assert.equal(exports, before + 1);
  delete globalThis.suntoTestRequest;
});
test('sync merges other devices and legacy files, then removes legacy files only after saving', async () => {
  let saved;
  const calls = [];
  const other = {
    version: 2,
    device: '8a3c9d8e-1111-4b6a-9d3e-000000000001',
    clock: 3,
    saved: Date.now(),
    seen: {},
    tasks: {
      remote: {
        id: 'remote',
        title: 'From the phone',
        stamps: { title: [3, '8a3c9d8e-1111-4b6a-9d3e-000000000001'] },
      },
    },
  };
  const legacy = {
    version: 1,
    id: '0e1a1add-90ad-4ef8-87b2-14f53112ac9c',
    device: '1582a77a-e9ae-4db8-86ac-9a6133020af5',
    task: 'old',
    revision: 21,
    patch: { title: 'Project 1', kind: 'project' },
  };
  globalThis.suntoTestRequest = async (command, data) => {
    calls.push(command);
    if (command === 'load') return { data: saved };
    if (command === 'save') saved = data;
    if (command === 'choose') return { folder: 'Sunto' };
    if (command === 'pull')
      return {
        files: [JSON.stringify(other)],
        legacy: [JSON.stringify(legacy)],
      };
    if (command === 'push') {
      const push = JSON.parse(data);
      const snapshot = JSON.parse(push.snapshot);
      assert.equal(push.device, snapshot.device);
      assert.deepEqual(push.legacy, [legacy.id]);
      assert.deepEqual(push.retired, []);
      assert.equal(snapshot.tasks.remote.title, 'From the phone');
      assert.equal(snapshot.tasks.old.title, 'Project 1');
      assert.equal(typeof snapshot.saved, 'number');
      assert.deepEqual(JSON.parse(saved).tasks, snapshot.tasks);
    }
    return {};
  };
  const driverURL = compile(
    'export const native = true; export const request = (command, data) => globalThis.suntoTestRequest(command, data);',
  );
  const source = readFileSync(
    new URL('../packages/app/src/storage/store.ts', import.meta.url),
    'utf8',
  )
    .replace(/(['"])\.\/model\1/, JSON.stringify(modelURL))
    .replace(/(['"])\.\/driver\1/, JSON.stringify(driverURL))
    .replace(/(['"])\.\/widget\1/, JSON.stringify(widgetURL))
    .replace(/(['"])\.\/ops\1/g, JSON.stringify(opsURL));
  const store = await import(compile(source + '\n// sync test instance'));
  await store.start();
  await store.chooseFolder();
  // The state was saved on loading, so a sync saves only what it merged.
  assert.deepEqual(calls.slice(-4), ['choose', 'pull', 'save', 'push']);
  const { state } = store.getSnapshot();
  assert.equal(state.tasks.remote.title, 'From the phone');
  assert.equal(state.tasks.old.kind, 'project');
  assert.equal(state.seen[other.device], 3);
  assert.equal(state.clock, 21);
  delete globalThis.suntoTestRequest;
});
test('trash purges to-dos trashed more than three months ago', async () => {
  let saved;
  globalThis.suntoTestRequest = async (command, data) => {
    if (command === 'save') saved = data;
    return command === 'load' ? { data: saved } : {};
  };
  const driverURL = compile(
    'export const native = false; export const request = (command, data) => globalThis.suntoTestRequest(command, data);',
  );
  const source = readFileSync(
    new URL('../packages/app/src/storage/store.ts', import.meta.url),
    'utf8',
  )
    .replace(/(['"])\.\/model\1/, JSON.stringify(modelURL))
    .replace(/(['"])\.\/driver\1/, JSON.stringify(driverURL))
    .replace(/(['"])\.\/widget\1/, JSON.stringify(widgetURL))
    .replace(/(['"])\.\/ops\1/g, JSON.stringify(opsURL));
  const store = await import(compile(source + '\n// purge test instance'));
  await store.start();
  const old = await store.add();
  const recent = await store.add();
  const kept = await store.add();
  const fourMonthsAgo = new Date();
  fourMonthsAgo.setMonth(fourMonthsAgo.getMonth() - 4);
  await store.update(old, { trashed: true, trashedAt: +fourMonthsAgo });
  await store.update(recent, { trashed: true, trashedAt: Date.now() - 1000 });
  await store.purgeTrash();
  const { tasks } = store.getSnapshot().state;
  assert.equal(tasks[old].deleted, true);
  assert.equal(tasks[recent].deleted, false);
  assert.equal(tasks[kept].deleted, false);
  assert.equal(JSON.parse(saved).tasks[old].deleted, true);
});
test('deleting a project trashes its to-dos, and Put Back returns them to the Inbox', async () => {
  let saved;
  globalThis.suntoTestRequest = async (command, data) => {
    if (command === 'save') saved = data;
    return command === 'load' ? { data: saved } : {};
  };
  const driverURL = compile(
    'export const native = false; export const request = (command, data) => globalThis.suntoTestRequest(command, data);',
  );
  const source = readFileSync(
    new URL('../packages/app/src/storage/store.ts', import.meta.url),
    'utf8',
  )
    .replace(/(['"])\.\/model\1/, JSON.stringify(modelURL))
    .replace(/(['"])\.\/driver\1/, JSON.stringify(driverURL))
    .replace(/(['"])\.\/widget\1/, JSON.stringify(widgetURL))
    .replace(/(['"])\.\/ops\1/g, JSON.stringify(opsURL));
  const store = await import(compile(source + '\n// project test instance'));
  await store.start();
  const project = await store.addList('project');
  await store.update(project, { title: 'Trip' });
  const open = await store.add(project);
  const trashed = await store.add(project);
  const blank = await store.add(project);
  const inbox = await store.add();
  await store.update(open, { title: 'Book flights' });
  await store.update(trashed, {
    title: 'Old idea',
    trashed: true,
    trashedAt: 5,
  });
  const section = await store.addList('section', project);
  await store.update(open, { section });
  await store.deleteList(project);
  let { tasks } = store.getSnapshot().state;
  assert.equal(tasks[project].deleted, true);
  assert.equal(tasks[section].deleted, true);
  assert.equal(tasks[open].section, '');
  assert.equal(tasks[open].trashed, true);
  assert.equal(tasks[open].list, '');
  assert.equal(tasks[open].deletedFrom, 'Trip');
  assert.equal(tasks[trashed].trashedAt, 5);
  assert.equal(tasks[blank].deleted, true);
  assert.equal(tasks[inbox].trashed, false);
  await store.setTrashed(open, false);
  ({ tasks } = store.getSnapshot().state);
  assert.equal(tasks[open].trashed, false);
  assert.equal(tasks[open].deletedFrom, '');
});
test('deleting a section keeps its to-dos in the project, and moving a to-do leaves its section', async () => {
  let saved;
  globalThis.suntoTestRequest = async (command, data) => {
    if (command === 'save') saved = data;
    return command === 'load' ? { data: saved } : {};
  };
  const driverURL = compile(
    'export const native = false; export const request = (command, data) => globalThis.suntoTestRequest(command, data);',
  );
  const source = readFileSync(
    new URL('../packages/app/src/storage/store.ts', import.meta.url),
    'utf8',
  )
    .replace(/(['"])\.\/model\1/, JSON.stringify(modelURL))
    .replace(/(['"])\.\/driver\1/, JSON.stringify(driverURL))
    .replace(/(['"])\.\/widget\1/, JSON.stringify(widgetURL))
    .replace(/(['"])\.\/ops\1/g, JSON.stringify(opsURL));
  const store = await import(compile(source + '\n// section test instance'));
  await store.start();
  const project = await store.addList('project');
  const section = await store.addList('section', project);
  const kept = await store.add(project, section);
  const moved = await store.add(project, section);
  let { tasks } = store.getSnapshot().state;
  assert.equal(tasks[section].kind, 'section');
  assert.equal(tasks[section].list, project);
  assert.equal(tasks[kept].section, section);
  await store.move(moved, '');
  await store.deleteSection(section);
  ({ tasks } = store.getSnapshot().state);
  assert.equal(tasks[section].deleted, true);
  assert.equal(tasks[kept].list, project);
  assert.equal(tasks[kept].section, '');
  assert.equal(tasks[moved].list, '');
  assert.equal(tasks[moved].section, '');
});
test('completing a repeating to-do adds the next one, and the day plan replaces the last', async () => {
  let saved;
  globalThis.suntoTestRequest = async (command, data) => {
    if (command === 'save') saved = data;
    return command === 'load' ? { data: saved } : {};
  };
  const driverURL = compile(
    'export const native = false; export const request = (command, data) => globalThis.suntoTestRequest(command, data);',
  );
  const source = readFileSync(
    new URL('../packages/app/src/storage/store.ts', import.meta.url),
    'utf8',
  )
    .replace(/(['"])\.\/model\1/, JSON.stringify(modelURL))
    .replace(/(['"])\.\/driver\1/, JSON.stringify(driverURL))
    .replace(/(['"])\.\/widget\1/, JSON.stringify(widgetURL))
    .replace(/(['"])\.\/ops\1/g, JSON.stringify(opsURL));
  const store = await import(compile(source + '\n// repeat test instance'));
  await store.start();
  const repeat = JSON.stringify({ freq: 'daily', interval: 2 });
  const water = await store.add('', '', {
    title: 'Water the plants',
    date: '2026-03-10',
    repeat,
    planned: '2026-03-10',
  });
  const once = await store.add('', '', { title: 'Once', date: '2026-03-10' });
  await store.setCompleted(water, true);
  await store.setCompleted(once, true);
  let { tasks } = store.getSnapshot().state;
  assert.equal(tasks[water].completed, true);
  assert.equal(tasks[water].repeat, '');
  const next = Object.values(tasks).filter(
    (t) => t.title === 'Water the plants' && !t.completed,
  );
  assert.equal(next.length, 1);
  assert.equal(next[0].date, '2026-03-12');
  assert.equal(next[0].repeat, repeat);
  assert.equal(next[0].planned, '');
  assert.equal(next[0].created, tasks[water].created);
  assert.equal(
    Object.values(tasks).filter((t) => t.title === 'Once').length,
    1,
  );
  await store.setPlan('2026-03-12', [next[0].id]);
  await store.setPlan('2026-03-10', [once]);
  ({ tasks } = store.getSnapshot().state);
  assert.equal(tasks[water].planned, '');
  assert.equal(tasks[once].planned, '2026-03-10');
  assert.equal(tasks[next[0].id].planned, '2026-03-12');
  // Completing it forever ends the series.
  await store.setCompleted(next[0].id, true, true);
  ({ tasks } = store.getSnapshot().state);
  assert.equal(tasks[next[0].id].completed, true);
  assert.equal(tasks[next[0].id].repeat, '');
  assert.equal(
    Object.values(tasks).filter(
      (t) => t.title === 'Water the plants' && !t.completed,
    ).length,
    0,
  );
});
test('epics take colours in turn, and a to-do leaves its epic when deleted, moved or its project is deleted', async () => {
  let saved;
  globalThis.suntoTestRequest = async (command, data) => {
    if (command === 'save') saved = data;
    return command === 'load' ? { data: saved } : {};
  };
  const driverURL = compile(
    'export const native = false; export const request = (command, data) => globalThis.suntoTestRequest(command, data);',
  );
  const source = readFileSync(
    new URL('../packages/app/src/storage/store.ts', import.meta.url),
    'utf8',
  )
    .replace(/(['"])\.\/model\1/, JSON.stringify(modelURL))
    .replace(/(['"])\.\/driver\1/, JSON.stringify(driverURL))
    .replace(/(['"])\.\/widget\1/, JSON.stringify(widgetURL))
    .replace(/(['"])\.\/ops\1/g, JSON.stringify(opsURL));
  const store = await import(compile(source + '\n// epic test instance'));
  await store.start();
  const project = await store.addList('project');
  const first = await store.addEpic(project);
  const second = await store.addEpic(project);
  const kept = await store.add(project, '', { epic: first });
  const moved = await store.add(project, '', { epic: first });
  const repeating = await store.add(project, '', {
    title: 'Water plants',
    epic: second,
    date: '2026-03-10',
    repeat: JSON.stringify({ freq: 'daily', interval: 1 }),
  });
  let { tasks } = store.getSnapshot().state;
  assert.equal(tasks[first].kind, 'epic');
  assert.equal(tasks[first].list, project);
  assert.equal(tasks[first].color, store.epicColors[0]);
  assert.equal(tasks[second].color, store.epicColors[1]);
  await store.setCompleted(repeating, true);
  ({ tasks } = store.getSnapshot().state);
  const next = Object.values(tasks).find(
    (t) => t.id !== repeating && t.title === 'Water plants',
  );
  assert.equal(next.epic, second);
  await store.move(moved, '');
  await store.deleteEpic(first);
  ({ tasks } = store.getSnapshot().state);
  assert.equal(tasks[first].deleted, true);
  assert.equal(tasks[kept].epic, '');
  assert.equal(tasks[kept].list, project);
  assert.equal(tasks[moved].epic, '');
  await store.update(kept, { title: 'Kept', epic: second });
  await store.deleteList(project);
  ({ tasks } = store.getSnapshot().state);
  assert.equal(tasks[second].deleted, true);
  assert.equal(tasks[kept].trashed, true);
  assert.equal(tasks[kept].epic, '');
});
test('to-dos ticked in the widget are applied as of when they were ticked, then cleared', async () => {
  let saved;
  globalThis.suntoTestRequest = async (command, data) => {
    if (command === 'save') saved = data;
    return command === 'load' ? { data: saved } : {};
  };
  let ticked = [];
  let cleared = 0;
  globalThis.suntoTestWidget = {
    ticks: async () => ticked,
    clear: async (count) => {
      cleared = count;
      ticked = ticked.slice(count);
    },
  };
  const driverURL = compile(
    'export const native = false; export const request = (command, data) => globalThis.suntoTestRequest(command, data);',
  );
  const tickingURL = compile(
    'export const publish = async () => {}; export const ticks = () => globalThis.suntoTestWidget.ticks(); export const clearTicks = (count) => globalThis.suntoTestWidget.clear(count);',
  );
  const source = readFileSync(
    new URL('../packages/app/src/storage/store.ts', import.meta.url),
    'utf8',
  )
    .replace(/(['"])\.\/model\1/, JSON.stringify(modelURL))
    .replace(/(['"])\.\/driver\1/, JSON.stringify(driverURL))
    .replace(/(['"])\.\/widget\1/, JSON.stringify(tickingURL))
    .replace(/(['"])\.\/ops\1/g, JSON.stringify(opsURL));
  const store = await import(compile(source + '\n// widget test instance'));
  await store.start();
  const plants = await store.add('', '', {
    title: 'Water the plants',
    date: '2026-03-10',
    repeat: JSON.stringify({ freq: 'daily', interval: 1 }),
  });
  const mail = await store.add('', '', { title: 'Answer mail' });
  const call = await store.add('', '', { title: 'Call home' });
  await store.setCompleted(call, true);
  ticked = [
    { id: mail, completed: true, at: 1000 },
    { id: plants, completed: true, at: 2000 },
    { id: mail, completed: false, at: 3000 },
    { id: call, completed: false, at: 4000 },
    { id: 'gone', completed: true, at: 5000 },
  ];
  await store.applyWidget();
  const { tasks } = store.getSnapshot().state;
  assert.equal(cleared, 5);
  assert.deepEqual(ticked, []);
  assert.equal(tasks[plants].completed, true);
  assert.equal(tasks[plants].completedAt, 2000);
  const next = Object.values(tasks).find(
    (t) => t.title === 'Water the plants' && !t.completed,
  );
  assert.equal(next.date, '2026-03-11');
  // The last tick of a to-do wins.
  assert.equal(tasks[mail].completed, false);
  assert.equal(tasks[call].completed, false);
  assert.equal(tasks[call].completedAt, 0);
  assert.equal(tasks.gone, undefined);
});
test('an idle sync neither saves nor rewrites the folder file, and a loaded database is not saved again', async () => {
  let saved;
  const calls = [];
  globalThis.suntoTestRequest = async (command, data) => {
    calls.push(command);
    if (command === 'load') return { data: saved, folder: 'Sunto' };
    if (command === 'save') saved = data;
    if (command === 'pull') return { files: [] };
    return {};
  };
  const driverURL = compile(
    'export const native = true; export const request = (command, data) => globalThis.suntoTestRequest(command, data);',
  );
  const load = (tag) =>
    import(
      compile(
        readFileSync(
          new URL('../packages/app/src/storage/store.ts', import.meta.url),
          'utf8',
        )
          .replace(/(['"])\.\/model\1/, JSON.stringify(modelURL))
          .replace(/(['"])\.\/driver\1/, JSON.stringify(driverURL))
          .replace(/(['"])\.\/widget\1/, JSON.stringify(widgetURL))
          .replace(/(['"])\.\/ops\1/g, JSON.stringify(opsURL)) + `\n// ${tag}`,
      )
    );
  const first = await load('idle test instance');
  await first.start();
  assert.deepEqual(calls, ['load', 'save']);
  await first.sync();
  assert.deepEqual(calls.slice(2), ['pull', 'push']);
  calls.length = 0;
  await first.sync();
  await first.sync();
  assert.deepEqual(calls, ['pull', 'pull']);
  await first.add('', '', { title: 'Changed' });
  calls.length = 0;
  await first.sync();
  assert.deepEqual(calls, ['pull', 'push']);
  // Reopened, the saved database loads without being written.
  calls.length = 0;
  const second = await load('reopened test instance');
  await second.start();
  assert.deepEqual(calls, ['load']);
  delete globalThis.suntoTestRequest;
});
test('undo reverses edits, merges typing, and redo makes them again', async () => {
  let saved;
  globalThis.suntoTestRequest = async (command, data) => {
    if (command === 'save') saved = data;
    return command === 'load' ? { data: saved } : {};
  };
  const driverURL = compile(
    'export const native = false; export const request = (command, data) => globalThis.suntoTestRequest(command, data);',
  );
  const source = readFileSync(
    new URL('../packages/app/src/storage/store.ts', import.meta.url),
    'utf8',
  )
    .replace(/(['"])\.\/model\1/, JSON.stringify(modelURL))
    .replace(/(['"])\.\/driver\1/, JSON.stringify(driverURL))
    .replace(/(['"])\.\/widget\1/, JSON.stringify(widgetURL))
    .replace(/(['"])\.\/ops\1/g, JSON.stringify(opsURL));
  const store = await import(compile(source + '\n// undo test instance'));
  await store.start();
  const tasks = () => store.getSnapshot().state.tasks;
  const id = await store.add();
  await store.update(id, { title: 'Bu' });
  await store.update(id, { title: 'Buy milk' });
  await store.update(id, { notes: 'Oat' });
  const other = await store.add('', '', { title: 'Call home' });
  await store.update(other, { title: 'Call mum' });
  await store.update(other, { date: '2026-03-10' });
  await store.setCompleted(id, true);
  assert.equal(await store.undo(), 'Complete');
  assert.equal(tasks()[id].completed, false);
  assert.equal(await store.undo(), 'Edit');
  assert.equal(tasks()[other].date, '');
  assert.equal(tasks()[other].title, 'Call mum');
  // Undoing a typed title goes back to before the typing.
  await store.undo();
  assert.equal(tasks()[other].deleted, true);
  assert.equal(await store.redo(), 'Edit');
  assert.equal(tasks()[other].date, '');
  // An edit undone from its toast leaves the others.
  const trashed = await store.setTrashed(id, true);
  await store.update(id, { title: 'Buy oat milk' });
  await store.undo(trashed);
  assert.equal(tasks()[id].trashed, false);
  assert.equal(tasks()[id].title, 'Buy oat milk');
  // An untitled to-do closed unnamed leaves nothing to undo.
  const blank = await store.add();
  await store.update(blank, { deleted: true });
  assert.equal(await store.undo(), 'Edit');
  assert.equal(tasks()[id].title, 'Buy milk');
  // Repeating to-dos: undoing completion removes the next occurrence.
  const daily = await store.add('', '', {
    title: 'Stretch',
    date: '2026-03-10',
    repeat: JSON.stringify({ freq: 'daily', interval: 1 }),
  });
  await store.setCompleted(daily, true);
  await store.undo();
  assert.equal(tasks()[daily].completed, false);
  assert.ok(tasks()[daily].repeat);
  assert.equal(
    Object.values(tasks()).filter((t) => t.title === 'Stretch' && !t.deleted)
      .length,
    1,
  );
  assert.equal(await store.redo(), undefined);
  delete globalThis.suntoTestRequest;
});
test('reordering places to-dos between their neighbours, numbering the group again when they are too close', async () => {
  const { reordering, rank } = await import(opsURL);
  const at = (id, created, order = 0) => ({ id, created, order });
  const shown = [at('a', 3000), at('b', 2000), at('c', 1000)];
  const sort = (changes) => {
    const next = shown.map((t) => {
      const c = changes.find(([id]) => id === t.id);
      return c ? { ...t, ...c[1] } : t;
    });
    return next
      .sort((x, y) => rank(y) - rank(x))
      .map((t) => t.id)
      .join('');
  };
  assert.equal(sort(reordering(shown, ['c'], 'a')), 'cab');
  assert.equal(sort(reordering(shown, ['a'], null)), 'bca');
  assert.equal(sort(reordering(shown, ['a'], 'c')), 'bac');
  assert.equal(sort(reordering(shown, ['a', 'b'], null)), 'cab');
  const tight = [at('a', 1000.0005), at('b', 1000.0004), at('c', 1000.0003)];
  const renumbered = reordering(tight, ['c'], 'b');
  assert.equal(renumbered.length, 3);
  const order = Object.fromEntries(renumbered.map(([id, p]) => [id, p.order]));
  assert.ok(order.a > order.c && order.c > order.b);
});
test('arranging places areas, sections and epics by position, oldest first, renumbering when too close', async () => {
  const { arranging, position } = await import(opsURL);
  const at = (id, created, order = 0) => ({ id, created, order });
  const shown = [at('a', 1000), at('b', 2000), at('c', 3000)];
  const sort = (list, changes) =>
    list
      .map((t) => {
        const c = changes.find(([id]) => id === t.id);
        return c ? { ...t, ...c[1] } : t;
      })
      .sort((x, y) => position(x) - position(y))
      .map((t) => t.id)
      .join('');
  assert.equal(sort(shown, arranging(shown, ['c'], 'a')), 'cab');
  assert.equal(sort(shown, arranging(shown, ['a'], null)), 'bca');
  assert.equal(sort(shown, arranging(shown, ['a'], 'c')), 'bac');
  assert.equal(sort(shown, arranging(shown, ['c', 'b'], 'a')), 'cba');
  assert.deepEqual(arranging([at('a', 1)], ['a'], null), []);
  const tight = [
    at('a', 1, 5000.0001),
    at('b', 2, 5000.0002),
    at('c', 3, 5000.0003),
  ];
  const renumbered = arranging(tight, ['c'], 'b');
  assert.equal(renumbered.length, 3);
  assert.equal(sort(tight, renumbered), 'acb');
  for (const [, p] of renumbered) assert.ok(p.order > 0);
});
test('a repeating to-do’s next occurrence keeps its checklist, unticked', async () => {
  const { completion } = await import(opsURL);
  const checklist = JSON.stringify([
    { id: 'x', title: 'Milk', done: true },
    { id: 'y', title: 'Eggs', done: false },
  ]);
  const state = {
    tasks: {
      t: {
        id: 't',
        kind: 'task',
        list: '',
        section: '',
        epic: '',
        title: 'Shop',
        notes: '',
        checklist,
        date: '2026-03-10',
        repeat: JSON.stringify({ freq: 'weekly', interval: 1 }),
        trashed: false,
        created: 1,
        order: 0,
      },
    },
  };
  const [, [, next]] = completion(state, 't', true);
  assert.deepEqual(
    JSON.parse(next.checklist).map((i) => [i.title, i.done]),
    [
      ['Milk', false],
      ['Eggs', false],
    ],
  );
});
