import { useSyncExternalStore } from 'react';
import { ApiError } from '../api/client';
import type { WindowSnapshot } from '../api/workspace';
import { applyWindowSnapshot, restoreLiveWindowLayout } from './applyWindowSnapshot';
import { getWindowSnapshots } from './windowSnapshots';
import { captureWindowLayout, saveWindowSnapshotCatalog } from './workspacePersistence';

export const DEFAULT_WINDOW_SNAPSHOT_ID = 'default';
export const MAX_USER_WINDOW_SNAPSHOTS = 10;
const UNDO_DURATION_MS = 10_000;

export type SnapshotDialog = { kind: 'save' } | { kind: 'rename' | 'delete'; id: string };

interface SnapshotUndo {
  message: string;
  expiresAt: number;
  restore: () => Promise<boolean>;
}

interface SnapshotActionsState {
  menuOpen: boolean;
  pending: boolean;
  dialog: SnapshotDialog | null;
  error: string | null;
  undo: SnapshotUndo | null;
}

let state: SnapshotActionsState = { menuOpen: false, pending: false, dialog: null, error: null, undo: null };
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function getState(): SnapshotActionsState {
  return state;
}

function setState(change: Partial<SnapshotActionsState>): void {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

export function useWindowSnapshotActions(): SnapshotActionsState {
  return useSyncExternalStore(subscribe, getState, getState);
}

export function setWindowSnapshotMenuOpen(menuOpen: boolean): void {
  if (state.dialog === null && menuOpen !== state.menuOpen) setState({ menuOpen });
}

export function dismissSnapshotError(): void {
  setState({ error: null });
}

export function dismissSnapshotUndo(entry: SnapshotUndo): void {
  if (state.undo === entry) setState({ undo: null });
}

function offerUndo(message: string, restore: SnapshotUndo['restore']): void {
  setState({ undo: { message, expiresAt: Date.now() + UNDO_DURATION_MS, restore } });
}

export function validateSnapshotName(raw: string, snapshots: readonly WindowSnapshot[], id?: string): string | null {
  const name = raw.trim();
  if (name.length === 0) return 'Enter a layout name.';
  if (name.length > 50) return 'Use at most 50 characters.';
  if (/\p{Cc}/u.test(name)) return 'Remove control characters from the layout name.';
  const key = name.toLowerCase();
  if (key === DEFAULT_WINDOW_SNAPSHOT_ID) return 'Default is reserved.';
  if (snapshots.some((snapshot) => snapshot.id !== id && snapshot.name.trim().toLowerCase() === key)) {
    return 'A layout with this name already exists.';
  }
  return null;
}

export function canSaveWindowSnapshot(snapshots: readonly WindowSnapshot[] | undefined): boolean {
  return snapshots !== undefined && snapshots.filter(({ id }) => id !== DEFAULT_WINDOW_SNAPSHOT_ID).length < MAX_USER_WINDOW_SNAPSHOTS;
}

function requireCatalog() {
  const { snapshots, activeSnapshotId } = getWindowSnapshots();
  if (snapshots === undefined) throw new Error('Layout snapshots are unavailable.');
  return { snapshots, activeSnapshotId: activeSnapshotId ?? DEFAULT_WINDOW_SNAPSHOT_ID };
}

function requireSnapshot(snapshots: readonly WindowSnapshot[], id: string): WindowSnapshot {
  const snapshot = snapshots.find((item) => item.id === id);
  if (snapshot === undefined) throw new Error('This layout is no longer available.');
  return snapshot;
}

function requireUserSnapshot(snapshots: readonly WindowSnapshot[], id: string): WindowSnapshot {
  if (id === DEFAULT_WINDOW_SNAPSHOT_ID) throw new Error('The Default layout cannot be changed.');
  return requireSnapshot(snapshots, id);
}

function describeFailure(error: unknown): string {
  if (error instanceof ApiError && typeof error.body === 'object' && error.body !== null && 'detail' in error.body
    && typeof error.body.detail === 'string') return error.body.detail;
  return error instanceof Error ? error.message : 'Try again.';
}

async function runSnapshotAction(failure: string, run: () => Promise<void>): Promise<void> {
  if (state.pending) return;
  setState({ menuOpen: false, pending: true, error: null });
  try {
    await run();
  } catch (error) {
    setState({ error: failure + ' ' + describeFailure(error) });
  } finally {
    setState({ pending: false });
  }
}

export function showSnapshotDialog(dialog: SnapshotDialog): void {
  if (state.pending || state.dialog !== null) return;
  const { snapshots } = getWindowSnapshots();
  if (dialog.kind === 'save' && !canSaveWindowSnapshot(snapshots)) return;
  if (dialog.kind !== 'save' && (dialog.id === DEFAULT_WINDOW_SNAPSHOT_ID
    || !snapshots?.some(({ id }) => id === dialog.id))) return;
  setState({ menuOpen: false, dialog, error: null });
}

export function cancelSnapshotDialog(): void {
  if (!state.pending) setState({ dialog: null, error: null });
}

export async function applySnapshot(id: string): Promise<void> {
  if (state.dialog !== null) return;
  await runSnapshotAction('Could not apply the layout.', async () => {
    const { snapshots } = requireCatalog();
    const snapshot = requireSnapshot(snapshots, id);
    const applied = await applyWindowSnapshot(id);
    if (applied === null) return;
    offerUndo('Applied ' + snapshot.name + '.', async () =>
      (await restoreLiveWindowLayout(applied.previousLiveLayout, applied.previousActiveSnapshotId)) !== null);
  });
}

export async function updateSnapshot(id: string): Promise<void> {
  if (state.dialog !== null) return;
  await runSnapshotAction('Could not update the layout.', async () => {
    const catalog = requireCatalog();
    const snapshot = requireUserSnapshot(catalog.snapshots, id);
    const updated = { ...snapshot, layout: captureWindowLayout() };
    await saveWindowSnapshotCatalog({
      catalog: { ...catalog, snapshots: catalog.snapshots.map((item) => item.id === id ? updated : item) },
    });
    offerUndo('Updated ' + snapshot.name + '.', async () => {
      const current = requireCatalog();
      requireUserSnapshot(current.snapshots, id);
      const snapshots = current.snapshots.map((item) => item.id === id ? { ...item, layout: snapshot.layout } : item);
      await saveWindowSnapshotCatalog({ catalog: { ...current, snapshots } });
      return true;
    });
  });
}

async function deleteSnapshot(id: string): Promise<void> {
  const catalog = requireCatalog();
  const snapshot = requireUserSnapshot(catalog.snapshots, id);
  const index = catalog.snapshots.indexOf(snapshot);
  const wasActive = catalog.activeSnapshotId === id;
  const snapshots = catalog.snapshots.filter((item) => item.id !== id);
  await saveWindowSnapshotCatalog({
    catalog: { snapshots, activeSnapshotId: wasActive ? DEFAULT_WINDOW_SNAPSHOT_ID : catalog.activeSnapshotId },
  });
  offerUndo('Deleted ' + snapshot.name + '.', async () => {
    const current = requireCatalog();
    if (!canSaveWindowSnapshot(current.snapshots)) throw new Error('The catalog is full.');
    const error = validateSnapshotName(snapshot.name, current.snapshots);
    if (error !== null) throw new Error(error);
    const restored = [...current.snapshots];
    restored.splice(index, 0, snapshot);
    await saveWindowSnapshotCatalog({
      catalog: {
        snapshots: restored,
        activeSnapshotId: wasActive && current.activeSnapshotId === DEFAULT_WINDOW_SNAPSHOT_ID ? id : current.activeSnapshotId,
      },
      restoredSnapshotId: id,
    });
    return true;
  });
}

export async function submitSnapshotDialog(rawName: string): Promise<void> {
  const { dialog } = state;
  if (dialog === null) return;
  const failure = dialog.kind === 'save' ? 'Could not save the layout.'
    : dialog.kind === 'rename' ? 'Could not rename the layout.' : 'Could not delete the layout.';
  await runSnapshotAction(failure, async () => {
    if (dialog.kind === 'delete') {
      await deleteSnapshot(dialog.id);
    } else {
      const catalog = requireCatalog();
      const name = rawName.trim();
      const error = validateSnapshotName(name, catalog.snapshots, dialog.kind === 'rename' ? dialog.id : undefined);
      if (error !== null) throw new Error(error);
      if (dialog.kind === 'save') {
        if (!canSaveWindowSnapshot(catalog.snapshots)) throw new Error('The catalog is full.');
        const snapshot = { id: crypto.randomUUID(), name, layout: captureWindowLayout() };
        await saveWindowSnapshotCatalog({ catalog: { snapshots: [...catalog.snapshots, snapshot], activeSnapshotId: snapshot.id } });
      } else {
        const snapshot = requireUserSnapshot(catalog.snapshots, dialog.id);
        const snapshots = catalog.snapshots.map((item) => item === snapshot ? { ...item, name } : item);
        await saveWindowSnapshotCatalog({ catalog: { ...catalog, snapshots } });
      }
    }
    setState({ dialog: null });
  });
}

export async function undoSnapshotAction(): Promise<void> {
  const { undo, dialog } = state;
  if (undo === null || dialog !== null) return;
  if (Date.now() >= undo.expiresAt) {
    dismissSnapshotUndo(undo);
    return;
  }
  await runSnapshotAction('Could not undo the layout change.', async () => {
    if (await undo.restore()) dismissSnapshotUndo(undo);
  });
}
