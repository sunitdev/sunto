import { useEffect, useState, type DragEvent, type ReactNode } from 'react';
import * as store from '../storage/store';
import type { Task } from '../storage/model';
import type { Day, Library } from '../storage/selectors';
import { beforeOf, taskDropTarget } from '../drag';
import { maxLength } from '../storage/model';
import { useDraft } from '../hooks/useDraft';
import { longPress } from '../longPress';
import { useCollapsedAreas } from '../hooks/useCollapsedAreas';
import { titles, untitled, type StaticView, type View } from '../views';
import { ListIcon, SearchIcon, SettingsIcon, ViewIcon } from './icons';
import { NewListMenu } from './NewListMenu';

export function Sidebar({
  library,
  day,
  today,
  view,
  ready,
  show,
  openMenu,
  addList,
  renaming,
  doneRenaming,
  syncFailed,
}: {
  library: Library;
  ready: boolean;
  // The list being renamed in place, and what ends that.
  renaming: string | null;
  doneRenaming: () => void;
  // Whether the last sync failed, which Settings explains.
  syncFailed: boolean;
  day: Day;
  today: string;
  view: View;
  show: (view: View) => void;
  openMenu: (menu: { id: string; x: number; y: number }) => void;
  addList: (kind: 'project' | 'area') => void;
}) {
  const {
    areas,
    projects,
    lists,
    todos,
    listOf,
    areaOf,
    progress,
    inboxCount,
  } = library;
  // The project or area being dragged, the area a project would join ('' for
  // none), and the list it would go before or after.
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<string | null>(null);
  const [slot, setSlot] = useState<{ id: string; after: boolean } | null>(null);
  // The list ('' for the Inbox) that a dragged to-do would move to.
  const [taskDrop, setTaskDrop] = useState<string | null>(null);
  const [collapsed, toggleArea] = useCollapsedAreas();
  // Counts pop when they change, but not as they first appear on launch.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const frame = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(frame);
  }, [ready]);
  function taskTarget(list: string) {
    return taskDropTarget(
      (over) =>
        setTaskDrop((current) =>
          over ? list : current === list ? null : current,
        ),
      (id) => {
        const task = todos.find((t) => t.id === id);
        if (task && listOf(task) !== list) void store.move(id, list);
      },
    );
  }
  const goalDone = day.goal.filter((t) => t.completed).length;
  // Each count is keyed by its value, so it pops when it changes.
  const counts: Partial<Record<StaticView, ReactNode>> = {
    inbox: inboxCount > 0 && (
      <span
        key={inboxCount}
        className="sidebar-count"
        aria-label={`${inboxCount} incomplete tasks`}
      >
        {inboxCount}
      </span>
    ),
    today: day.due.length > 0 && (
      <span
        key={day.due.length}
        className={`sidebar-count${day.due.some((t) => t.date < today) ? ' is-overdue' : ''}`}
        aria-label={`${day.due.length} due`}
      >
        {day.due.length}
      </span>
    ),
    goal: day.goal.length > 0 && (
      <span
        key={`${goalDone}/${day.goal.length}`}
        className={`sidebar-count goal-count${goalDone === day.goal.length ? ' is-complete' : ''}`}
        aria-label={`${goalDone} of ${day.goal.length} done`}
      >
        {goalDone}/{day.goal.length}
      </span>
    ),
  };
  const looseProjects = projects.filter((p) => !areaOf(p));
  const dragging = drag ? lists[drag] : undefined;
  const draggingProject = dragging?.kind === 'project' ? dragging : undefined;
  const draggingArea = dragging?.kind === 'area' ? dragging : undefined;
  // Whether the pointer is in the lower half of the element under it.
  const lower = (e: DragEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY > r.top + r.height / 2;
  };
  function endDrag() {
    setDrag(null);
    setDrop(null);
    setSlot(null);
  }
  // A project dropped on another takes its place, in that one's area.
  function placeProject(target: Task, after: boolean) {
    if (!draggingProject || draggingProject.id === target.id) return;
    const area = areaOf(target);
    const siblings = projects.filter((p) => areaOf(p) === area);
    void store.reorder(
      siblings.includes(draggingProject)
        ? siblings
        : [...siblings, draggingProject],
      [draggingProject.id],
      beforeOf(siblings, draggingProject.id, target.id, after),
      areaOf(draggingProject) === area ? {} : { list: area },
    );
  }
  function placeArea(target: Task, after: boolean) {
    if (!draggingArea || draggingArea.id === target.id) return;
    void store.arrange(
      areas,
      [draggingArea.id],
      beforeOf(areas, draggingArea.id, target.id, after),
    );
  }
  const slotClass = (id: string) =>
    slot?.id === id ? (slot.after ? ' drop-after' : ' drop-before') : '';
  function dropZone(area: string) {
    return {
      onDragOver: (e: DragEvent) => {
        if (!draggingProject) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDrop(area);
        setSlot(null);
      },
      onDragLeave: (e: DragEvent) => {
        if (
          e.relatedTarget instanceof Node &&
          e.currentTarget.contains(e.relatedTarget)
        )
          return;
        setDrop((current) => (current === area ? null : current));
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        if (draggingProject && areaOf(draggingProject) !== area)
          void store.update(draggingProject.id, { list: area });
        endDrag();
      },
    };
  }
  // An area's group takes a dragged area before or after it.
  function areaZone(area: Task) {
    return {
      onDragOver: (e: DragEvent) => {
        if (!draggingArea) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setSlot(
          draggingArea.id === area.id ? null : { id: area.id, after: lower(e) },
        );
      },
      onDrop: (e: DragEvent) => {
        if (!draggingArea) return;
        e.preventDefault();
        placeArea(area, lower(e));
        endDrag();
      },
    };
  }
  function listButton(list: Task) {
    const project = list.kind === 'project';
    if (renaming === list.id)
      return (
        <ListName
          key={list.id}
          list={list}
          progress={progress(list.id)}
          done={doneRenaming}
        />
      );
    const tasks = taskTarget(list.id);
    return (
      <button
        key={list.id}
        className={`sidebar-item${taskDrop === list.id ? ' is-drop' : ''}${project ? slotClass(list.id) : ''}`}
        aria-current={view === list.id ? 'page' : undefined}
        {...tasks}
        // A project dragged over another goes before or after it.
        onDragOver={(e) => {
          tasks.onDragOver(e);
          if (!project || !draggingProject) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'move';
          setDrop(null);
          setSlot(
            draggingProject.id === list.id
              ? null
              : { id: list.id, after: lower(e) },
          );
        }}
        onDrop={(e) => {
          tasks.onDrop(e);
          if (!project || !draggingProject) return;
          e.preventDefault();
          e.stopPropagation();
          placeProject(list, lower(e));
          endDrag();
        }}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', list.title || untitled(list));
          setDrag(list.id);
        }}
        onDragEnd={endDrag}
        onContextMenu={(e) => {
          e.preventDefault();
          openMenu({ id: list.id, x: e.clientX, y: e.clientY });
        }}
        {...longPress((x, y) => openMenu({ id: list.id, x, y }))}
        onClick={() => show(list.id)}
      >
        <ListIcon list={list} progress={progress(list.id)} />
        <span className={`sidebar-title${list.title ? '' : ' untitled'}`}>
          {list.title || untitled(list)}
        </span>
      </button>
    );
  }
  return (
    <aside className={`sidebar${settled ? ' is-settled' : ''}`}>
      <nav className="sidebar-nav" aria-label="Lists">
        {(['inbox', 'today', 'goal', 'logbook', 'trash'] as const).map((v) => (
          <button
            key={v}
            className={`sidebar-item${v === 'inbox' || v === 'goal' ? ' sidebar-break' : ''}${v === 'inbox' && taskDrop === '' ? ' is-drop' : ''}`}
            aria-current={view === v ? 'page' : undefined}
            {...(v === 'inbox' && taskTarget(''))}
            onClick={() => show(v)}
          >
            <ViewIcon view={v} />
            <span className="sidebar-title">{titles[v]}</span>
            {counts[v]}
          </button>
        ))}
        {/* Dropping a project here takes it out of its area. */}
        {(looseProjects.length > 0 ||
          (draggingProject && areaOf(draggingProject))) && (
          <div
            className={`sidebar-group sidebar-loose${drop === '' ? ' is-drop' : ''}`}
            {...dropZone('')}
          >
            {looseProjects.map(listButton)}
          </div>
        )}
        {areas.map((area) => {
          const open = !collapsed.has(area.id);
          const title = area.title || untitled(area);
          return (
            <div
              key={area.id}
              className={`sidebar-group sidebar-area${drop === area.id ? ' is-drop' : ''}${slotClass(area.id)}`}
              onDragOver={(e) => {
                dropZone(area.id).onDragOver(e);
                areaZone(area).onDragOver(e);
              }}
              onDragLeave={dropZone(area.id).onDragLeave}
              onDrop={(e) => {
                if (draggingArea) areaZone(area).onDrop(e);
                else dropZone(area.id).onDrop(e);
              }}
            >
              <div className="sidebar-area-row">
                <button
                  className="area-toggle"
                  aria-label={`${open ? 'Collapse' : 'Expand'} ${title}`}
                  aria-expanded={open}
                  onClick={() => toggleArea(area.id)}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M9 5l7 7-7 7" />
                  </svg>
                </button>
                {listButton(area)}
              </div>
              {open && (
                <div
                  className="sidebar-area-projects"
                  role="group"
                  aria-label={`${title} projects`}
                >
                  {projects
                    .filter((p) => areaOf(p) === area.id)
                    .map(listButton)}
                </div>
              )}
            </div>
          );
        })}
      </nav>
      <div className="sidebar-footer">
        <NewListMenu create={addList} />
        <button
          className="search-open"
          aria-label="Search"
          data-hint="Search (⌘F)"
          aria-current={view === 'search' ? 'page' : undefined}
          onClick={() => show('search')}
        >
          <SearchIcon />
        </button>
        <button
          className={`settings-open${syncFailed ? ' has-alert' : ''}`}
          aria-label={
            syncFailed ? 'Settings. Sync needs attention' : 'Settings'
          }
          data-hint={syncFailed ? 'Sync Needs Attention' : 'Settings (⌘,)'}
          aria-current={view === 'settings' ? 'page' : undefined}
          onClick={() => show('settings')}
        >
          <SettingsIcon />
        </button>
      </div>
    </aside>
  );
}
// A list's name edited in place; Enter, Escape or leaving the field
// finishes.
function ListName({
  list,
  progress,
  done,
}: {
  list: Task;
  progress: number;
  done: () => void;
}) {
  const { draft, change, flush } = useDraft(list);
  return (
    <div className="sidebar-item is-renaming">
      <ListIcon list={list} progress={progress} />
      <input
        className="sidebar-rename"
        autoFocus
        maxLength={maxLength.title}
        aria-label={list.kind === 'area' ? 'Area name' : 'Project name'}
        placeholder={untitled(list)}
        value={draft.title}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => change('title', e.target.value)}
        onKeyDown={(e) => {
          if (
            !e.nativeEvent.isComposing &&
            (e.key === 'Enter' || e.key === 'Escape')
          ) {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          flush();
          done();
        }}
      />
    </div>
  );
}
