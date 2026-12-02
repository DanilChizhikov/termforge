import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../api/client';
import type { WindowSnapshot, WorkspaceSnapshot } from '../api/workspace';
import { applyWindowSnapshot, restoreLiveWindowLayout } from './applyWindowSnapshot';
import { setCommandHistoryOpen } from './commandHistoryVisibility';
import {
  applySnapshot,
  cancelSnapshotDialog,
  canSaveWindowSnapshot,
  dismissSnapshotError,
  dismissSnapshotUndo,
  showSnapshotDialog,
  submitSnapshotDialog,
  undoSnapshotAction,
  updateSnapshot,
  useWindowSnapshotActions,
  validateSnapshotName,
} from './windowSnapshotActions';
import { getWindowSnapshots, restoreWindowSnapshots } from './windowSnapshots';
import { flushWorkspaceState, startWorkspaceAutosave } from './workspacePersistence';

vi.mock('./applyWindowSnapshot');

const layout = { placements: [], trees: [], nextId: 0, commandHistoryOpen: true };
const builtIn: WindowSnapshot = { id: 'default', name: 'Default', layout };
const first: WindowSnapshot = { id: 'first', name: 'First', layout };
const second: WindowSnapshot = { id: 'second', name: 'Second', layout };
const applyResult = { previousLiveLayout: layout, previousActiveSnapshotId: first.id, skippedPanelCount: 0 };
const persisted = () => new Response(null, { status: 204 });
const fetchImpl = vi.fn<typeof fetch>();
let stop: () => void;

beforeEach(() => {
  vi.resetAllMocks();
  fetchImpl.mockImplementation(async () => persisted());
  vi.mocked(applyWindowSnapshot).mockResolvedValue(applyResult);
  vi.mocked(restoreLiveWindowLayout).mockResolvedValue(applyResult);
  restoreWindowSnapshots({ snapshots: [builtIn, first, second], activeSnapshotId: first.id });
  stop = startWorkspaceAutosave({ delayMs: 60_000, client: new ApiClient({ fetchImpl }) });
});

afterEach(() => {
  stop();
  const hook = renderHook(useWindowSnapshotActions);
  act(() => {
    cancelSnapshotDialog();
    dismissSnapshotError();
    if (hook.result.current.undo !== null) dismissSnapshotUndo(hook.result.current.undo);
  });
  hook.unmount();
  setCommandHistoryOpen(true);
  vi.useRealTimers();
});

function lastWrite(): WorkspaceSnapshot {
  return JSON.parse(String(fetchImpl.mock.lastCall?.[1]?.body)) as WorkspaceSnapshot;
}

async function save(name: string): Promise<void> {
  showSnapshotDialog({ kind: 'save' });
  await submitSnapshotDialog(name);
}

describe('layout snapshot actions', () => {
  it('validates names after trimming and allows the current name in a rename', () => {
    const snapshots = [builtIn, first, second];
    expect(validateSnapshotName('   ', snapshots)).toBe('Enter a layout name.');
    expect(validateSnapshotName('x'.repeat(51), snapshots)).toMatch(/50/);
    expect(validateSnapshotName(' ' + 'x'.repeat(50) + ' ', snapshots)).toBeNull();
    expect(validateSnapshotName(' DeFaUlt ', snapshots)).toMatch(/reserved/);
    expect(validateSnapshotName(' FiRsT ', snapshots)).toMatch(/already exists/);
    expect(validateSnapshotName(' FiRsT ', snapshots, first.id)).toBeNull();
  });

  it('waits for acknowledgement, excludes duplicate writes and preserves a later autosave', async () => {
    const { result } = renderHook(useWindowSnapshotActions);
    let resolve: ((response: Response) => void) | undefined;
    fetchImpl.mockImplementationOnce(() => new Promise<Response>((ready) => { resolve = ready; }));
    let saving: Promise<void>;
    act(() => {
      showSnapshotDialog({ kind: 'save' });
      saving = submitSnapshotDialog('  New layout  ');
      void submitSnapshotDialog('Other');
    });
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    expect(result.current.pending).toBe(true);
    expect(getWindowSnapshots().snapshots).toHaveLength(3);
    let flushing: Promise<void>;
    await act(async () => {
      setCommandHistoryOpen(false);
      flushing = flushWorkspaceState();
      resolve!(persisted());
      await saving!;
      await flushing;
    });
    const current = getWindowSnapshots();
    expect(current.snapshots?.map(({ name }) => name)).toEqual(['Default', 'First', 'Second', 'New layout']);
    expect(current.activeSnapshotId).toBe(current.snapshots?.[3]?.id);
    expect(result.current.undo).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(lastWrite().state.snapshots).toBeUndefined();
    expect(lastWrite().state.windowLayout?.commandHistoryOpen).toBe(false);
  });

  it('keeps the previous catalog and Undo slot when a write is rejected', async () => {
    const { result } = renderHook(useWindowSnapshotActions);
    await act(() => applySnapshot(first.id));
    const undo = result.current.undo;
    fetchImpl.mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'Storage unavailable.' }), { status: 503 }));
    await act(() => save('Candidate'));
    expect(result.current.dialog?.kind).toBe('save');
    expect(result.current.error).toContain('Storage unavailable.');
    expect(result.current.undo).toBe(undo);
    expect(getWindowSnapshots().snapshots).toEqual([builtIn, first, second]);
    await act(() => submitSnapshotDialog('Candidate'));
    expect(getWindowSnapshots().snapshots?.at(-1)?.name).toBe('Candidate');
  });

  it('stops adding layouts at ten user snapshots', async () => {
    for (let index = 0; index < 8; index++) await save('Layout ' + index);
    expect(canSaveWindowSnapshot(getWindowSnapshots().snapshots)).toBe(false);
    await save('Eleventh');
    expect(fetchImpl).toHaveBeenCalledTimes(8);
    expect(getWindowSnapshots().snapshots).toHaveLength(11);
  });

  it('undoes Update without undoing a later Rename', async () => {
    setCommandHistoryOpen(false);
    await updateSnapshot(first.id);
    expect(getWindowSnapshots().snapshots?.[1]?.layout.commandHistoryOpen).toBe(false);
    showSnapshotDialog({ kind: 'rename', id: first.id });
    await submitSnapshotDialog('Renamed');
    await undoSnapshotAction();
    expect(getWindowSnapshots().snapshots?.[1]).toEqual({ ...first, name: 'Renamed' });
  });

  it('undoes Delete in creation order and preserves a later Save', async () => {
    showSnapshotDialog({ kind: 'delete', id: first.id });
    await submitSnapshotDialog('');
    expect(getWindowSnapshots().activeSnapshotId).toBe(builtIn.id);
    await save('After deletion');
    const id = getWindowSnapshots().activeSnapshotId;
    await undoSnapshotAction();
    expect(getWindowSnapshots().activeSnapshotId).toBe(id);
    expect(getWindowSnapshots().snapshots?.map(({ id }) => id)).toEqual([builtIn.id, first.id, second.id, id]);
    expect(lastWrite().restoredSnapshotId).toBe(first.id);
  });

  it('undoes Apply, ignores cancellation, and expires only the latest Undo offer', async () => {
    const { result } = renderHook(useWindowSnapshotActions);
    vi.useFakeTimers();
    await act(() => applySnapshot(second.id));
    const original = result.current.undo;
    vi.mocked(applyWindowSnapshot).mockResolvedValueOnce(null);
    await act(() => applySnapshot(first.id));
    expect(result.current.undo).toBe(original);
    await act(() => undoSnapshotAction());
    expect(restoreLiveWindowLayout).toHaveBeenCalledWith(layout, first.id);
    expect(result.current.undo).toBeNull();
    await act(() => applySnapshot(second.id));
    const old = result.current.undo!;
    vi.advanceTimersByTime(1000);
    await act(() => applySnapshot(first.id));
    act(() => dismissSnapshotUndo(old));
    expect(result.current.undo?.message).toBe('Applied First.');
    vi.advanceTimersByTime(10_000);
    await act(() => undoSnapshotAction());
    expect(restoreLiveWindowLayout).toHaveBeenCalledTimes(1);
    expect(result.current.undo).toBeNull();
  });
});
