import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as store from '../storage/store';
import type { Fields, Task } from '../storage/model';

export type Draft = Pick<Fields, 'title' | 'notes' | 'checklist'>;
const keys = ['title', 'notes', 'checklist'] as const;
// Title, notes and checklist edits are saved after a pause, and flushed on
// unmount or when the page is hidden. On unmount, `finish` can turn the draft
// into other fields, such as a title that names a date.
export function useDraft(
  task: Task,
  finish?: (draft: Draft) => Partial<Fields> | undefined,
) {
  const [draft, setDraft] = useState<Draft>({
    title: task.title,
    notes: task.notes,
    checklist: task.checklist,
  });
  const latest = useRef(draft);
  const saved = useRef(draft);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = useRef<(closing?: boolean) => void>(() => {});
  const finisher = useRef(finish);
  useLayoutEffect(() => {
    finisher.current = finish;
  });
  useLayoutEffect(() => {
    flush.current = (closing = false) => {
      clearTimeout(timer.current);
      const patch: Partial<Fields> =
        (closing && finisher.current?.(latest.current)) || {};
      for (const key of keys) {
        if (patch[key] !== undefined)
          latest.current = { ...latest.current, [key]: patch[key] };
        if (latest.current[key] !== saved.current[key])
          patch[key] = latest.current[key];
        else delete patch[key];
      }
      if (Object.keys(patch).length) {
        saved.current = latest.current;
        void store.update(task.id, patch);
      }
    };
  }, [task.id]);
  useEffect(() => {
    const save = () => flush.current();
    const close = () => flush.current(true);
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', save);
    return () => {
      close();
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', save);
    };
  }, []);
  function change(key: keyof Draft, value: string) {
    latest.current = { ...latest.current, [key]: value };
    setDraft(latest.current);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush.current(), 250);
  }
  return { draft, latest, change, flush: () => flush.current() };
}
