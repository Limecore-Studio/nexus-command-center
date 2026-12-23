// v1.22 (NCC#293) — "“Name” deleted · Undo", shown for the undo window after a
// delete (store/useUndoStore), and the short "… added" message (NCC#526).
// Loaded by AppShell only while there is something to say.
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { pauseUndo, resumeUndo, undoPendingDelete, useUndoStore } from '../store/useUndoStore';
import './undoBar.css';

export default function UndoBar({ besideFab = false }: { besideFab?: boolean }) {
  const { t } = useTranslation();
  const pending = useUndoStore((s) => s.pending);
  const notice = useUndoStore((s) => s.notice);
  const held = useRef({ hover: false, focus: false });
  if (!pending && !notice) return null;

  const hold = (part: 'hover' | 'focus', on: boolean) => {
    held.current[part] = on;
    if (held.current.hover || held.current.focus) pauseUndo();
    else resumeUndo();
  };
  // Split the sentence around the name, so only the name is cut short.
  const [before, after = ''] = pending ? t('undo.deleted', { name: '\u0001' }).split('\u0001') : [''];

  return (
    <div
      role="status"
      aria-live="polite"
      className={'undo-bar' + (besideFab ? ' undo-bar--beside-fab' : '')}
      onPointerEnter={() => hold('hover', true)}
      onPointerLeave={() => hold('hover', false)}
      onFocus={() => hold('focus', true)}
      onBlur={() => hold('focus', false)}
    >
      {pending ? (
        <>
          <span className="undo-bar-text">
            <span>{before}</span>
            <span className="undo-bar-name">{pending.label}</span>
            <span>{after}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              held.current = { hover: false, focus: false };
              undoPendingDelete();
            }}
          >
            {t('undo.undo')}
          </button>
        </>
      ) : (
        <span className="undo-bar-note">{notice}</span>
      )}
    </div>
  );
}
