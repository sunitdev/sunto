import { useCallback, useState } from 'react';
import * as store from '../storage/store';
import type { Task } from '../storage/model';
import { maxLength } from '../storage/model';
import { useDraft } from '../hooks/useDraft';
import { untitled } from '../views';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { EmojiPicker } from './EmojiPicker';
import { ListIcon, MoreIcon } from './icons';
import { NotesField } from './NotesField';

// A project or area's icon, name and notes, and a menu of actions: deleting
// it and, for a project, showing it as a list or a board and adding a section.
// Given `areas`, as on the phone where projects can't be dragged between areas,
// they also move a project to one of them; `area` is its area ('' for none).
export function ListHeader({
  list,
  progress,
  areas,
  area,
  addSection,
  deleteList,
}: {
  list: Task;
  progress: number;
  areas?: Task[];
  area: string;
  addSection: () => void;
  deleteList: () => void;
}) {
  const { draft, change } = useDraft(list);
  const project = list.kind === 'project';
  const [picker, setPicker] = useState<DOMRect | null>(null);
  const [menu, setMenu] = useState<DOMRect | null>(null);
  const closePicker = useCallback(() => setPicker(null), []);
  const closeMenu = useCallback(() => setMenu(null), []);
  function setIcon(icon: string) {
    if (icon !== list.icon) void store.update(list.id, { icon });
  }
  function setKanban(kanban: boolean) {
    if (kanban !== list.kanban) void store.update(list.id, { kanban });
  }
  function moveTo(next: string) {
    if (next !== area) void store.update(list.id, { list: next });
  }
  // Only a project has views, sections and (given `areas`) an area.
  const projectItems: MenuItem[] = [
    { heading: 'View as' },
    { label: 'List', checked: !list.kanban, action: () => setKanban(false) },
    { label: 'Kanban', checked: list.kanban, action: () => setKanban(true) },
    'divider',
    { label: 'Add Section', action: addSection },
    'divider',
    ...(areas
      ? [
          { heading: 'Area' },
          { label: 'No Area', checked: !area, action: () => moveTo('') },
          ...areas.map((a) => ({
            label: a.title || untitled(a),
            checked: area === a.id,
            action: () => moveTo(a.id),
          })),
          'divider' as const,
        ]
      : []),
  ];
  return (
    <>
      <header className="inbox-header list-header">
        <button
          className="icon-button"
          aria-label="Change icon"
          title="Change icon"
          aria-haspopup="dialog"
          onClick={(e) => setPicker(e.currentTarget.getBoundingClientRect())}
        >
          <ListIcon list={list} progress={progress} />
        </button>
        <input
          className="list-title"
          maxLength={maxLength.title}
          // A new list starts untitled, ready to be named.
          autoFocus={!list.title}
          aria-label={list.kind === 'area' ? 'Area name' : 'Project name'}
          placeholder={untitled(list)}
          size={Math.max((draft.title || untitled(list)).length + 1, 4)}
          value={draft.title}
          onChange={(e) => change('title', e.target.value)}
        />
        <button
          className="list-actions"
          aria-label={project ? 'Project actions' : 'Area actions'}
          title={project ? 'Project actions' : 'Area actions'}
          aria-haspopup="true"
          aria-expanded={!!menu}
          onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())}
        >
          <MoreIcon />
        </button>
      </header>
      <NotesField
        className="list-notes"
        maxLength={maxLength.notes}
        label="Description"
        rows={2}
        value={draft.notes}
        change={(value) => change('notes', value)}
      />
      {picker && (
        <EmojiPicker
          anchor={picker}
          current={list.icon}
          choose={setIcon}
          close={closePicker}
        />
      )}
      {menu && (
        <ContextMenu
          x={menu.left}
          y={menu.bottom + 4}
          close={closeMenu}
          items={[
            ...(project ? projectItems : []),
            {
              label: `Delete ${project ? 'Project' : 'Area'}…`,
              danger: true,
              action: deleteList,
            },
          ]}
        />
      )}
    </>
  );
}
