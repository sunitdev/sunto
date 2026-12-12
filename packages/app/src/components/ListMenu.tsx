import * as store from '../storage/store';
import type { Task } from '../storage/model';
import type { Library } from '../storage/selectors';
import { untitled } from '../views';
import { ContextMenu, type MenuItem } from './ContextMenu';

// A project's or area's menu in the sidebar, opened at `x`, `y`: renaming
// it, its icon, a project's view and area, an area's new project, moving it
// a place among the others beside it, and deleting it.
export function ListMenu({
  list,
  library,
  x,
  y,
  close,
  rename,
  chooseIcon,
  addProject,
  remove,
}: {
  list: Task;
  library: Library;
  x: number;
  y: number;
  close: () => void;
  rename: () => void;
  chooseIcon: (anchor: DOMRect) => void;
  addProject: () => void;
  remove: () => void;
}) {
  const { areas, projects, areaOf } = library;
  const project = list.kind === 'project';
  const area = areaOf(list);
  const siblings = project ? projects.filter((p) => areaOf(p) === area) : areas;
  const at = siblings.indexOf(list);
  const set = (patch: Partial<Task>) => void store.update(list.id, patch);
  const moves: MenuItem[] = [
    ...(at > 0
      ? [
          {
            label: 'Move Up',
            action: () => void store.nudge(siblings, list.id, -1),
          },
        ]
      : []),
    ...(at >= 0 && at < siblings.length - 1
      ? [
          {
            label: 'Move Down',
            action: () => void store.nudge(siblings, list.id, 1),
          },
        ]
      : []),
  ];
  const items: MenuItem[] = [
    { label: 'Rename', action: rename },
    {
      label: list.icon ? 'Change Icon…' : 'Add Icon…',
      action: () => chooseIcon(new DOMRect(x, y, 0, 0)),
    },
    ...(project ? [] : [{ label: 'New Project in Area', action: addProject }]),
    'divider',
    ...(project
      ? [
          { heading: 'View as' },
          {
            label: 'List',
            checked: !list.kanban,
            action: () => set({ kanban: false }),
          },
          {
            label: 'Kanban',
            checked: list.kanban,
            action: () => set({ kanban: true }),
          },
          'divider' as const,
        ]
      : []),
    ...(project && areas.length
      ? [
          { heading: 'Area' },
          { label: 'No Area', checked: !area, action: () => set({ list: '' }) },
          ...areas.map((a) => ({
            label: a.title || untitled(a),
            checked: area === a.id,
            action: () => set({ list: a.id }),
          })),
          'divider' as const,
        ]
      : []),
    ...moves,
    ...(moves.length ? ['divider' as const] : []),
    {
      label: `Delete ${project ? 'Project' : 'Area'}…`,
      danger: true,
      action: remove,
    },
  ];
  return <ContextMenu x={x} y={y} close={close} items={items} />;
}
