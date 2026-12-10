import { cleanup, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiClient } from '../api/client';
import type { WindowLayout, WorkspaceRestore, WorkspaceSnapshot } from '../api/workspace';
import { ListIcon } from '../components/icons/Icons';
import { MovablePanel } from '../components/workspace/MovablePanel';
import { WorkspaceCanvas } from '../components/workspace/WorkspaceCanvas';
import { WorkspacePanelProvider } from '../components/workspace/WorkspacePanelProvider';
import { captureDockLayout, restoreDockLayout, workspaceDockStore } from './workspaceDockStore';
import { applyPanelDrop } from './workspaceDocking';
import {
  applyWorkspaceRestore,
  captureWindowLayout,
  startWorkspaceAutosave,
  WORKSPACE_SAVE_DELAY_MS,
  WORKSPACE_SAVE_INTERVAL_MS,
} from './workspacePersistence';

const connectionId = '0f8fad5b-d9cb-469f-a165-70867728950e';
const rect = { x: 40, y: 24, width: 480, height: 280 };
const layout: WindowLayout = {
  placements: [{
    id: 'terminal-123',
    originSlotId: 'terminal-123',
    placement: { mode: 'floating', rect, returnSlotId: 'terminal-123' },
  }],
  nextId: 0,
  trees: [],
};

afterEach(async () => {
  cleanup();
  restoreDockLayout();
  await Promise.resolve();
  vi.useRealTimers();
});

it('restores a floating terminal through StrictMode registration with its original key', async () => {
  const restore: WorkspaceRestore = {
    state: {
      selectedConnectionId: connectionId, activeView: 'workspace', localPath: null, remotePaths: [],
      terminalTabs: [{ key: 'terminal-123', connectionId, connectionName: 'web' }], activeTerminalKey: 'terminal-123',
      panelLayouts: [], collapsedPanels: [], editorTabs: [], activeEditorTab: null, windowLayout: layout,
    },
    drafts: [],
    warning: null,
  };
  applyWorkspaceRestore(restore);

  render(
    <StrictMode>
      <WorkspacePanelProvider persistent>
        <WorkspaceCanvas>
          <MovablePanel id="terminal-123" title="Web terminal" Icon={ListIcon}>Terminal content</MovablePanel>
        </WorkspaceCanvas>
      </WorkspacePanelProvider>
    </StrictMode>,
  );

  expect(await screen.findByRole('region', { name: 'Web terminal' })).toHaveTextContent('Terminal content');
  expect(captureDockLayout()).toEqual(layout);
  expect(captureWindowLayout().workspace?.activeTerminalKey).toBe('terminal-123');
});

it('debounces committed geometry and saves again after five minutes', async () => {
  vi.useFakeTimers();
  restoreDockLayout(layout);
  const saved: WorkspaceSnapshot[] = [];
  const client = new ApiClient({
    fetchImpl: (_input, init) => {
      saved.push(JSON.parse(String(init?.body)) as WorkspaceSnapshot);
      return Promise.resolve(new Response(null, { status: 204 }));
    },
  });
  const stop = startWorkspaceAutosave({ client, periodic: true });
  try {
    const drop = { panelId: 'terminal-123', mode: 'floating', target: null } as const;
    workspaceDockStore.update((current) => applyPanelDrop(current, { ...drop, rect: { ...rect, x: 50 } }));
    workspaceDockStore.update((current) => applyPanelDrop(current, { ...drop, rect: { ...rect, x: 60 } }));
    await vi.advanceTimersByTimeAsync(WORKSPACE_SAVE_DELAY_MS - 1);
    expect(saved).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(saved).toHaveLength(1);
    expect(saved[0]?.state.windowLayout?.placements[0]?.placement).toMatchObject({ rect: { x: 60 } });

    await vi.advanceTimersByTimeAsync(WORKSPACE_SAVE_INTERVAL_MS - WORKSPACE_SAVE_DELAY_MS);
    expect(saved).toHaveLength(2);
    stop();
    await vi.advanceTimersByTimeAsync(WORKSPACE_SAVE_INTERVAL_MS);
    expect(saved).toHaveLength(2);
  } finally {
    stop();
  }
});
