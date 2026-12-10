import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { WindowSnapshot } from '../api/workspace';
import { getGlobalShortcutAvailability } from '../keyboard/globalShortcuts';
import { workspaceShortcutLabels } from '../keyboard/shortcutLabels';
import { WORKSPACE_SHORTCUT_CODES } from '../keyboard/workspaceShortcutCodes';
import { useWindowSnapshotDirty } from '../state/applyWindowSnapshot';
import {
  applySnapshot,
  cancelSnapshotDialog,
  canSaveWindowSnapshot,
  DEFAULT_WINDOW_SNAPSHOT_ID,
  dismissSnapshotError,
  dismissSnapshotUndo,
  MAX_USER_WINDOW_SNAPSHOTS,
  setWindowSnapshotMenuOpen,
  showSnapshotDialog,
  submitSnapshotDialog,
  undoSnapshotAction,
  updateSnapshot,
  useWindowSnapshotActions,
  validateSnapshotName,
  type SnapshotDialog,
} from '../state/windowSnapshotActions';
import { useWindowSnapshots } from '../state/windowSnapshots';
import { ChevronDownIcon } from './icons/Icons';

const TRIGGER_ID = 'window-snapshot-trigger';

export function focusWindowSnapshotControls(): void {
  document.getElementById(TRIGGER_ID)?.focus();
}

export function WindowSnapshotControls({ visible }: { visible: boolean }) {
  const { snapshots, activeSnapshotId } = useWindowSnapshots();
  const dirty = useWindowSnapshotDirty();
  const { pending, menuOpen, dialog, error, undo } = useWindowSnapshotActions();
  const controls = useRef<HTMLDivElement>(null);
  const listId = useId();
  const open = visible && menuOpen;
  const availability = getGlobalShortcutAvailability();
  const focusShortcut = workspaceShortcutLabels(WORKSPACE_SHORTCUT_CODES.focusSnapshots, availability);
  const active = snapshots?.find(({ id }) => id === activeSnapshotId);
  const dialogSnapshot = dialog && dialog.kind !== 'save' ? snapshots?.find(({ id }) => id === dialog.id) : undefined;

  useEffect(() => {
    if (!open) return;
    function closeOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && !controls.current?.contains(event.target)) setWindowSnapshotMenuOpen(false);
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [open]);

  useEffect(() => {
    if (undo === null) return;
    const timeout = window.setTimeout(() => dismissSnapshotUndo(undo), Math.max(0, undo.expiresAt - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [undo]);

  const openDialog = (next: SnapshotDialog) => {
    focusWindowSnapshotControls();
    showSnapshotDialog(next);
  };

  return (
    <>
      {visible && (
        <div
          ref={controls}
          className="window-snapshot-controls"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setWindowSnapshotMenuOpen(false);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !open) return;
            event.preventDefault();
            event.stopPropagation();
            setWindowSnapshotMenuOpen(false);
            focusWindowSnapshotControls();
          }}
        >
          <button
            type="button"
            id={TRIGGER_ID}
            className="btn btn-sm btn-header window-snapshot-trigger"
            aria-expanded={open}
            aria-keyshortcuts={focusShortcut?.aria}
            aria-controls={open ? listId : undefined}
            onClick={() => setWindowSnapshotMenuOpen(!open)}
          >
            <span>Layout: {active?.name ?? 'Default'}{dirty ? ' *' : ''}</span>
            <ChevronDownIcon />
          </button>
          {open && (
            <section className="window-snapshot-list" id={listId} aria-label="Layout snapshots" aria-busy={pending}>
              <ul className="window-snapshot-rows">
                {snapshots?.map((snapshot, index) => {
                  const shortcut = workspaceShortcutLabels(WORKSPACE_SHORTCUT_CODES.applySnapshots[index], availability);
                  return (
                    <li className="window-snapshot-row" key={snapshot.id}>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost window-snapshot-name"
                        aria-current={snapshot.id === activeSnapshotId ? 'true' : undefined}
                        aria-keyshortcuts={shortcut?.aria}
                        title={snapshot.name}
                        disabled={pending}
                        onClick={() => {
                          focusWindowSnapshotControls();
                          void applySnapshot(snapshot.id);
                        }}
                      >
                        <span>{snapshot.name}</span>
                        {shortcut && <kbd className="kbd shortcut-key" aria-hidden="true">{shortcut.visual}</kbd>}
                      </button>
                      {snapshot.id !== DEFAULT_WINDOW_SNAPSHOT_ID && (
                        <div className="window-snapshot-row-actions">
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            aria-label={'Update ' + snapshot.name}
                            disabled={pending}
                            onClick={() => {
                              focusWindowSnapshotControls();
                              void updateSnapshot(snapshot.id);
                            }}
                          >Update</button>
                          <button type="button" className="btn btn-sm btn-ghost" aria-label={'Rename ' + snapshot.name}
                            disabled={pending} onClick={() => openDialog({ kind: 'rename', id: snapshot.id })}>Rename</button>
                          <button type="button" className="btn btn-sm btn-ghost" aria-label={'Delete ' + snapshot.name}
                            disabled={pending} onClick={() => openDialog({ kind: 'delete', id: snapshot.id })}>Delete</button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <button
                type="button"
                className="btn btn-sm btn-block"
                disabled={pending || !canSaveWindowSnapshot(snapshots)}
                onClick={() => openDialog({ kind: 'save' })}
              >Save current layout</button>
              {snapshots === undefined && <p className="field-hint">Layout snapshots are unavailable.</p>}
              {snapshots !== undefined && !canSaveWindowSnapshot(snapshots) && (
                <p className="field-hint">Limit of {MAX_USER_WINDOW_SNAPSHOTS} saved layouts reached.</p>
              )}
            </section>
          )}
        </div>
      )}
      {dialog !== null && (
        <WindowSnapshotDialog key={dialog.kind} dialog={dialog} snapshot={dialogSnapshot} snapshots={snapshots ?? []}
          pending={pending} error={error} />
      )}
      {(undo !== null || (error !== null && dialog === null)) && (
        <div className="window-snapshot-feedback">
          {error !== null && dialog === null && (
            <div className="notice notice-danger">
              <span role="alert">{error}</span>
              <button type="button" className="btn btn-sm" onClick={dismissSnapshotError}>Dismiss</button>
            </div>
          )}
          {undo !== null && (
            <div className="notice window-snapshot-undo">
              <span role="status">{undo.message}</span>
              <button type="button" className="btn btn-sm" disabled={pending} onClick={() => void undoSnapshotAction()}>
                Undo
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

interface WindowSnapshotDialogProps {
  dialog: SnapshotDialog;
  snapshot: WindowSnapshot | undefined;
  snapshots: readonly WindowSnapshot[];
  pending: boolean;
  error: string | null;
}

function WindowSnapshotDialog({ dialog, snapshot, snapshots, pending, error }: WindowSnapshotDialogProps) {
  const element = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const nameErrorId = useId();
  const [name, setName] = useState(snapshot?.name ?? '');
  const deleting = dialog.kind === 'delete';
  const validation = deleting ? null : validateSnapshotName(name, snapshots, snapshot?.id);
  const showValidation = name.length > 0 && validation !== null;
  const title = dialog.kind === 'save' ? 'Save current layout' : deleting ? 'Delete saved layout?' : 'Rename saved layout';
  const label = dialog.kind === 'save' ? 'Save' : deleting ? 'Delete' : 'Rename';

  useEffect(() => {
    const modal = element.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);

  return createPortal(
    <dialog
      ref={element}
      className="dialog-card window-snapshot-dialog"
      aria-labelledby={titleId}
      aria-busy={pending}
      onCancel={(event) => {
        event.preventDefault();
        cancelSnapshotDialog();
      }}
    >
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!pending && validation === null) void submitSnapshotDialog(name);
      }}>
        <div className="dialog-header">
          <h2 className="dialog-title" id={titleId}>{title}</h2>
        </div>
        <div className="dialog-body">
          {deleting ? (
            <p>Delete the saved layout “{snapshot?.name}”?</p>
          ) : (
            <label className="field">
              <span className="field-label">Layout name</span>
              <input
                className="input"
                autoFocus
                required
                disabled={pending}
                value={name}
                aria-invalid={showValidation || undefined}
                aria-describedby={showValidation ? nameErrorId : undefined}
                onChange={(event) => setName(event.currentTarget.value)}
              />
              {showValidation && <span className="field-hint" id={nameErrorId} role="status">{validation}</span>}
            </label>
          )}
          {error !== null && <p className="notice notice-danger" role="alert">{error}</p>}
        </div>
        <div className="dialog-footer">
          <button type="button" className="btn btn-safe" autoFocus={deleting} disabled={pending} onClick={cancelSnapshotDialog}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={pending || validation !== null}>{label}</button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
