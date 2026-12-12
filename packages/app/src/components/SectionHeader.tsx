import { useCallback, useRef, useState } from 'react';
import * as store from '../storage/store';
import { confirmAction } from '../feedback';
import type { Task } from '../storage/model';
import { maxLength } from '../storage/model';
import { beforeOf, placeTarget, sectionType, startPlaceDrag } from '../drag';
import { useDraft } from '../hooks/useDraft';
import { usePhone } from '../hooks/usePhone';
import { ContextMenu } from './ContextMenu';
import { EmojiPicker } from './EmojiPicker';
import { GripIcon, MoreIcon, Plus } from './icons';

// A project section's icon, editable name and actions. On a board it also
// shows the count of open to-dos and a button adding one at the top. On
// desktop it is dragged by its grip onto another of `siblings`, the
// project's sections, to take that one's place; its menu also moves it a
// place, which the phone does instead.
export function SectionHeader({
  section,
  siblings,
  count,
  addTask,
}: {
  section: Task;
  siblings: Task[];
  count?: number;
  addTask: (section: string) => void;
}) {
  const { draft, change } = useDraft(section);
  const phone = usePhone();
  const header = useRef<HTMLDivElement>(null);
  // A board's sections run across, a list's down.
  const across = count !== undefined;
  const at = siblings.findIndex((s) => s.id === section.id);
  const [menu, setMenu] = useState<DOMRect | null>(null);
  const [picker, setPicker] = useState<DOMRect | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const closePicker = useCallback(() => setPicker(null), []);
  function setIcon(icon: string) {
    if (icon !== section.icon) void store.update(section.id, { icon });
  }
  // Asks first, unless the section is empty and unnamed.
  function remove() {
    const count = Object.values(store.getSnapshot().state.tasks).filter(
      (t) =>
        t.kind === 'task' &&
        t.section === section.id &&
        !t.deleted &&
        !t.trashed,
    ).length;
    if (!count && !section.title.trim()) {
      void store.deleteSection(section.id);
      return;
    }
    confirmAction({
      title: `Delete “${section.title || 'New Section'}”?`,
      body: `${
        count === 0
          ? 'This section has no to-dos.'
          : `Its ${count === 1 ? 'to-do stays' : `${count} to-dos stay`} in the project, outside any section.`
      } The section itself can’t be restored.`,
      action: 'Delete Section',
      run: () => void store.deleteSection(section.id),
    });
  }
  return (
    <div
      ref={header}
      className="section-header"
      {...placeTarget(sectionType, across, (id, after) => {
        if (id !== section.id && siblings.some((s) => s.id === id))
          void store.arrange(
            siblings,
            [id],
            beforeOf(siblings, id, section.id, after),
          );
      })}
    >
      {!phone && siblings.length > 1 && (
        <span
          className="section-grip"
          draggable
          title="Drag to reorder"
          aria-hidden="true"
          onDragStart={(e) =>
            startPlaceDrag(e, sectionType, section.id, header.current)
          }
        >
          <GripIcon />
        </span>
      )}
      {section.icon && (
        <button
          className="section-icon"
          aria-label="Change section icon"
          onClick={(e) => setPicker(e.currentTarget.getBoundingClientRect())}
        >
          {section.icon}
        </button>
      )}
      <input
        className="section-title"
        maxLength={maxLength.title}
        // A new section starts untitled, ready to be named.
        autoFocus={!section.title}
        aria-label="Section name"
        placeholder="New Section"
        size={Math.max((draft.title || 'New Section').length + 1, 3)}
        value={draft.title}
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
      />
      {count !== undefined && (
        <>
          <span className="section-count">{count}</span>
          <button
            className="section-button"
            aria-label="New to-do at top"
            title="New To-Do"
            onClick={() => addTask(section.id)}
          >
            <Plus />
          </button>
        </>
      )}
      <button
        className="section-button"
        aria-label="Section actions"
        title="Section actions"
        aria-haspopup="true"
        aria-expanded={!!menu}
        onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())}
      >
        <MoreIcon />
      </button>
      {menu && (
        <ContextMenu
          x={menu.left}
          y={menu.bottom + 4}
          close={closeMenu}
          items={[
            { label: 'Add To-Do', action: () => addTask(section.id) },
            {
              label: section.icon ? 'Change Icon…' : 'Add Icon…',
              action: () => setPicker(menu),
            },
            'divider',
            ...(at > 0
              ? [
                  {
                    label: across ? 'Move Left' : 'Move Up',
                    action: () => void store.nudge(siblings, section.id, -1),
                  },
                ]
              : []),
            ...(at >= 0 && at < siblings.length - 1
              ? [
                  {
                    label: across ? 'Move Right' : 'Move Down',
                    action: () => void store.nudge(siblings, section.id, 1),
                  },
                ]
              : []),
            ...(siblings.length > 1 ? ['divider' as const] : []),
            {
              label: 'Delete Section…',
              danger: true,
              action: remove,
            },
          ]}
        />
      )}
      {picker && (
        <EmojiPicker
          anchor={picker}
          current={section.icon}
          choose={setIcon}
          close={closePicker}
        />
      )}
    </div>
  );
}
