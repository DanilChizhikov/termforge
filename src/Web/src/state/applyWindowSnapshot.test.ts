import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WindowLayout } from '../api/workspace';
import { applyWindowSnapshot, isWindowSnapshotDirty, restoreLiveWindowLayout } from './applyWindowSnapshot';
import { finishEditorReplacement } from './editorClose';
import { getEditorDraft, resetEditorDrafts, setEditorDraft } from './editorDrafts';
import { editorFileKey, getEditorFiles, openEditorFile, resetEditorFiles, setEditorFileDirty } from './editorFiles';
import { EMPTY_WORKSPACE_LAYOUT } from './prepareWindowLayout';
import { selectServer } from './selectedServer';
import { getWindowSnapshots, restoreWindowSnapshots } from './windowSnapshots';
import { captureDockLayout, restoreDockLayout } from './workspaceDockStore';
import { applyWorkspaceRestore, captureWindowLayout } from './workspacePersistence';
import { resetWorkspaceTerminals } from './workspaceTerminals';

const web = '0f8fad5b-d9cb-469f-a165-70867728950e';
const deleted = '7aad78bf-ec21-4372-bf63-64f6030daf61';
const rect = { x: 40, y: 24, width: 480, height: 280 };
const keptTab = { key: 'terminal-web', connectionId: web, connectionName: 'web' };
const deletedTab = { key: 'terminal-gone', connectionId: deleted, connectionName: 'gone' };
const layout: WindowLayout = {
  nextId: 2,
  placements: [
    { id: keptTab.key, originSlotId: keptTab.key, placement: { mode: 'floating', rect, returnSlotId: 'dock-slot-2', returnStackId: 'dock-stack-2' } },
    { id: deletedTab.key, originSlotId: deletedTab.key, placement: { mode: 'tiled', slotId: 'dock-slot-1' } },
  ],
  trees: [{
    originId: 'workspace-root',
    root: {
      kind: 'split', id: 'dock-split-1', orientation: 'horizontal', firstSize: 40,
      first: { kind: 'stack', id: 'workspace-root', origin: true, tabs: [], selected: null },
      second: { kind: 'stack', id: 'dock-stack-2', origin: false, tabs: [{ panelId: deletedTab.key, slotId: 'dock-slot-1' }], selected: deletedTab.key },
    },
  }],
  workspace: {
    ...EMPTY_WORKSPACE_LAYOUT,
    terminalTabs: [keptTab, deletedTab],
    activeTerminalKey: deletedTab.key,
    editorTabs: [{ connectionId: web, path: '/kept' }],
  },
};

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify([{ id: web }]), { status: 200 }))));
  applyWorkspaceRestore({ state: EMPTY_WORKSPACE_LAYOUT, drafts: [], warning: null });
  restoreWindowSnapshots({ snapshots: [{ id: 'sample', name: 'Sample', layout }], activeSnapshotId: 'default' });
});

afterEach(() => {
  vi.unstubAllGlobals();
  finishEditorReplacement(false);
  resetWorkspaceTerminals();
  resetEditorFiles();
  resetEditorDrafts();
  restoreDockLayout();
});

it('replaces the layout, removes deleted-server branches and repairs focus and return slots', async () => {
  openEditorFile(web, '/removed');
  selectServer(web);
  const previous = captureWindowLayout();
  const result = await applyWindowSnapshot('sample');
  expect(result).toEqual({ previousLiveLayout: previous, previousActiveSnapshotId: 'default', skippedPanelCount: 1 });
  expect(captureWindowLayout().workspace).toMatchObject({
    selectedConnectionId: null, terminalTabs: [keptTab], activeTerminalKey: keptTab.key,
    editorTabs: [{ connectionId: web, path: '/kept' }],
  });
  const dock = captureDockLayout();
  expect(dock.trees[0]?.root.kind).toBe('stack');
  expect(dock.placements.find(({ id }) => id === keptTab.key)?.placement)
    .toEqual({ mode: 'floating', rect, returnSlotId: keptTab.key });
  expect(isWindowSnapshotDirty()).toBe(false);
  await restoreLiveWindowLayout(previous, 'default');
  expect(getEditorFiles().files.map(({ path }) => path)).toEqual(['/removed']);
});

it('leaves all state and drafts intact if replacement is cancelled', async () => {
  openEditorFile(web, '/removed');
  const key = editorFileKey(web, '/removed');
  setEditorFileDirty(key, true);
  setEditorDraft(key, { connectionId: web, path: '/removed', content: 'draft', baseVersion: null });
  const previous = captureWindowLayout();
  const pending = applyWindowSnapshot('sample');
  await vi.waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledOnce());
  await new Promise((resolve) => setTimeout(resolve, 0));
  finishEditorReplacement(false);
  await expect(pending).resolves.toBeNull();
  expect(captureWindowLayout()).toEqual(previous);
  expect(getEditorDraft(key)?.content).toBe('draft');
  expect(getWindowSnapshots().activeSnapshotId).toBe('default');
});

it('uses persisted live geometry and editor tabs on restart with a different active snapshot', () => {
  applyWorkspaceRestore({
    state: {
      ...EMPTY_WORKSPACE_LAYOUT,
      terminalTabs: [keptTab], editorTabs: [{ connectionId: web, path: '/live' }],
      snapshots: [{ id: 'sample', name: 'Sample', layout }], activeSnapshotId: 'sample',
      windowLayout: { ...layout, placements: [layout.placements[0]!], trees: [] },
    },
    drafts: [],
    warning: null,
  });
  expect(captureWindowLayout().workspace?.editorTabs).toEqual([{ connectionId: web, path: '/live' }]);
  expect(captureDockLayout().placements[0]?.placement).toMatchObject({ mode: 'floating', rect });
  expect(getWindowSnapshots().activeSnapshotId).toBe('sample');
  expect(isWindowSnapshotDirty()).toBe(true);
});
