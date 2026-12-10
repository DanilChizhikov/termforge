import { afterEach, expect, it } from 'vitest';
import { ApiClient } from '../api/client';
import type { WindowLayout, WorkspaceRestore } from '../api/workspace';
import { getCommandHistoryOpen } from './commandHistoryVisibility';
import { editorFileKey } from './editorFiles';
import { getEditorDraft } from './editorDrafts';
import { EMPTY_WORKSPACE_LAYOUT } from './prepareWindowLayout';
import { getWindowSnapshots } from './windowSnapshots';
import { captureDockLayout } from './workspaceDockStore';
import { applyWorkspaceRestore, restoreWorkspace } from './workspacePersistence';
import { getRestoredTerminals } from './workspaceTerminals';

const preferenceKey = 'termforge.anvil';
const connectionId = 'web';
const terminal = { key: 'terminal-1', connectionId, connectionName: 'Web' };
const editor = { connectionId, path: '/etc/motd' };
const baseVersion = { modifiedUtc: '2026-10-26T10:00:00Z', size: 10, sha256: 'a'.repeat(64) };
const layout: WindowLayout = {
  commandHistoryOpen: false,
  nextId: 0,
  trees: [],
  placements: [{
    id: terminal.key,
    originSlotId: terminal.key,
    placement: { mode: 'floating', rect: { x: 40, y: 24, width: 480, height: 280 }, returnSlotId: terminal.key },
  }],
};
const saved: WorkspaceRestore = {
  state: {
    ...EMPTY_WORKSPACE_LAYOUT,
    selectedConnectionId: connectionId,
    terminalTabs: [terminal], activeTerminalKey: terminal.key,
    editorTabs: [editor], activeEditorTab: editor,
    windowLayout: layout,
    snapshots: [{ id: 'named', name: 'Operations', layout }], activeSnapshotId: 'named',
  },
  drafts: [{ ...editor, content: 'unsaved change', baseVersion }],
  warning: null,
};

afterEach(() => {
  localStorage.removeItem(preferenceKey);
  applyWorkspaceRestore({ state: EMPTY_WORKSPACE_LAYOUT, drafts: [], warning: null });
});

it.each([null, 'false', 'true'])('restores content and named layouts when saved preference is %s', async (preference) => {
  if (preference !== null) localStorage.setItem(preferenceKey, preference);
  const client = new ApiClient({ fetchImpl: () => Promise.resolve(Response.json(saved)) });

  await expect(restoreWorkspace(client)).resolves.toBe(true);
  const [panel] = captureDockLayout().placements;
  expect(panel?.placement).toEqual(preference === 'true' ? layout.placements[0]?.placement : { mode: 'tiled', slotId: terminal.key });
  expect(getWindowSnapshots()).toEqual({ snapshots: saved.state.snapshots, activeSnapshotId: 'named' });
  expect(getRestoredTerminals().tabs).toMatchObject([{ ...terminal, restored: true, session: null }]);
  expect(getEditorDraft(editorFileKey(connectionId, editor.path))?.content).toBe('unsaved change');
  expect(getCommandHistoryOpen()).toBe(false);
});
