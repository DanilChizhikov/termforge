import { useSyncExternalStore } from 'react';
import { apiClient, type ApiClient } from '../api/client';
import { getAnvilPreference } from './anvilPreference';
import {
  getWorkspace,
  saveWorkspace,
  type WindowLayout,
  type WorkspaceEditorDraft,
  type WorkspaceEditorTab,
  type WorkspaceLayoutState,
  type WorkspaceRestore,
  type WorkspaceSnapshot,
  type WorkspaceWarning,
} from '../api/workspace';
import { getCommandHistoryOpen, setCommandHistoryOpen, subscribeCommandHistoryOpen } from './commandHistoryVisibility';
import { ensureConnectionsLoaded, getConnections } from './connections';
import { prepareWindowLayout } from './prepareWindowLayout';
import { getWorkspaceFilePanes, restoreWorkspaceFilePanes, subscribeWorkspaceFilePanes } from './workspaceFilePanes';
import { restoreDockerDetail } from './dockerDetails';
import { getEditorDrafts, restoreEditorDrafts, subscribeEditorDrafts } from './editorDrafts';
import { editorFileKey, getEditorFiles, restoreEditorFiles, subscribeEditorFiles } from './editorFiles';
import { getFilePaths, restoreFilePaths, subscribeFilePaths } from './filePaths';
import { getSelectedServerId, selectServer, subscribeSelectedServer } from './selectedServer';
import { getWindowSnapshots, restoreWindowSnapshots, subscribeWindowSnapshots, type WindowSnapshotsState } from './windowSnapshots';
import { captureDockLayout, restoreDockLayout, workspaceDockStore } from './workspaceDockStore';
import { getWorkspaceLayout, restoreWorkspaceLayout, subscribeWorkspaceLayout } from './workspaceLayout';
import { markWorkspaceSaved } from './workspaceSaved';
import {
  activateWorkspaceTab,
  getActiveWorkspaceTab,
  isWorkspaceTabId,
  subscribeWorkspaceTab,
} from './workspaceTab';
import {
  getRestoredTerminals,
  getTerminalTabsSnapshot,
  restoreTerminalTabs,
  subscribeTerminalTabs,
} from './workspaceTerminals';

export const WORKSPACE_SAVE_DELAY_MS = 1000;
export const WORKSPACE_SAVE_INTERVAL_MS = 300_000;
const MAX_REMOTE_PATHS = 200;

export interface WorkspaceAutosaveOptions {
  delayMs?: number;
  client?: ApiClient;
  periodic?: boolean;
}

interface AutosaveController {
  flush: () => Promise<void>;
  flushStrict: () => Promise<void>;
  saveCatalog: (change: CatalogChange) => Promise<void>;
}

interface CatalogChange {
  catalog: Required<WindowSnapshotsState>;
  restoredSnapshotId?: string;
}

let warning: WorkspaceWarning | null = null;
let warningListeners: Array<() => void> = [];
let autosave: AutosaveController | null = null;
let autosavePaused = false;

function setWarning(next: WorkspaceWarning | null): void {
  warning = next;
  warningListeners.forEach((listener) => listener());
}

function subscribeWarning(listener: () => void): () => void {
  warningListeners = [...warningListeners, listener];
  return () => {
    warningListeners = warningListeners.filter((item) => item !== listener);
  };
}

function getWarning(): WorkspaceWarning | null {
  return warning;
}

export function useWorkspaceRestoreWarning(): WorkspaceWarning | null {
  return useSyncExternalStore(subscribeWarning, getWarning, getWarning);
}

export function dismissWorkspaceRestoreWarning(): void {
  setWarning(null);
}

export function applyWorkspaceRestore(restore: WorkspaceRestore, known?: ReadonlySet<string>, keepAnvilGeometry = true): void {
  const { state, drafts } = restore;
  const prepared = state.windowLayout === undefined ? undefined : prepareWindowLayout(state.windowLayout, state, known, false);
  const live = prepared?.layout.workspace ?? state;
  selectServer(live.selectedConnectionId);
  if (live.activeView !== null && isWorkspaceTabId(live.activeView)) {
    activateWorkspaceTab(live.activeView);
  }
  const remotePaths = new Map(live.remotePaths.map((remote) => [remote.connectionId, remote.path]));
  restoreFilePaths(live.localPath, remotePaths);
  restoreWorkspaceLayout(live.panelLayouts, live.collapsedPanels);
  restoreTerminalTabs(live.terminalTabs, live.activeTerminalKey);
  restoreEditorDrafts(drafts);
  const draftKeys = new Set(drafts.map((draft) => editorFileKey(draft.connectionId, draft.path)));
  const editorFiles = live.editorTabs.map((tab) => ({
    connectionId: tab.connectionId,
    path: tab.path,
    dirty: draftKeys.has(editorFileKey(tab.connectionId, tab.path)),
  }));
  const activeEditor = live.activeEditorTab;
  const activeEditorKey = activeEditor === null ? null : editorFileKey(activeEditor.connectionId, activeEditor.path);
  restoreEditorFiles(editorFiles, activeEditorKey);
  setCommandHistoryOpen(prepared?.layout.commandHistoryOpen ?? true);
  restoreWorkspaceFilePanes(prepared?.layout.filePanes);
  restoreDockerDetail(prepared?.layout.placements ?? []);
  restoreDockLayout(prepared?.layout, undefined, keepAnvilGeometry);
  const { snapshots, activeSnapshotId } = state;
  restoreWindowSnapshots({
    ...(snapshots === undefined ? {} : { snapshots }),
    ...(activeSnapshotId === undefined ? {} : { activeSnapshotId }),
  });
  setWarning(restore.warning);
}

export async function restoreWorkspace(client: ApiClient = apiClient): Promise<boolean> {
  try {
    const restore = await getWorkspace(client);
    const windowLayout = restore.state.windowLayout;
    const needsConnections = windowLayout?.filePanes !== undefined || windowLayout?.placements.some((panel) => panel.resource !== undefined);
    const known = needsConnections
      ? await ensureConnectionsLoaded().then(() => new Set(getConnections().map(({ id }) => id))).catch(() => undefined)
      : undefined;
    applyWorkspaceRestore(restore, known, getAnvilPreference() === true);
    return true;
  } catch {
    return false;
  }
}

function currentTerminals() {
  const restored = getRestoredTerminals();
  if (restored.tabs.length > 0) {
    return {
      tabs: restored.tabs.map((tab) => ({
        key: tab.key,
        connectionId: tab.connectionId,
        connectionName: tab.connectionName ?? '',
      })),
      activeKey: restored.activeKey,
    };
  }
  return getTerminalTabsSnapshot();
}

function captureWorkspaceLayoutState(): WorkspaceLayoutState {
  const terminals = currentTerminals();
  const filePaths = getFilePaths();
  const layout = getWorkspaceLayout();
  const editor = getEditorFiles();
  const editorTabs: WorkspaceEditorTab[] = editor.files.map((file) => ({ connectionId: file.connectionId, path: file.path }));
  const activeFile = editor.files.find((file) => file.key === editor.activeKey) ?? null;
  return {
    selectedConnectionId: getSelectedServerId(),
    activeView: getActiveWorkspaceTab(),
    terminalTabs: [...terminals.tabs],
    activeTerminalKey: terminals.activeKey,
    localPath: filePaths.localPath,
    remotePaths: [...filePaths.remotePaths]
      .map(([connectionId, path]) => ({ connectionId, path }))
      .slice(-MAX_REMOTE_PATHS),
    panelLayouts: [...layout.layouts].map(([groupId, sizes]) => ({ groupId, sizes: { ...sizes } })),
    collapsedPanels: [...layout.collapsed],
    editorTabs,
    activeEditorTab: activeFile === null ? null : { connectionId: activeFile.connectionId, path: activeFile.path },
  };
}

function captureLiveWindowLayout(): WindowLayout {
  const filePanes = getWorkspaceFilePanes();
  return { ...captureDockLayout(), commandHistoryOpen: getCommandHistoryOpen(), ...(filePanes === undefined ? {} : { filePanes }) };
}

export function captureWindowLayout(): WindowLayout {
  return { ...captureLiveWindowLayout(), workspace: captureWorkspaceLayoutState() };
}

export function buildWorkspaceSnapshot(catalog = getWindowSnapshots()): WorkspaceSnapshot {
  const state = captureWorkspaceLayoutState();
  const windowLayout = captureLiveWindowLayout();
  const hasWindowLayout = catalog.snapshots !== undefined || windowLayout.placements.length > 0;
  const drafts = getEditorDrafts();
  const editorDrafts: WorkspaceEditorDraft[] = [];
  for (const file of state.editorTabs) {
    const draft = drafts.get(editorFileKey(file.connectionId, file.path));
    if (draft !== undefined) {
      editorDrafts.push({ connectionId: file.connectionId, path: file.path, content: draft.content, baseVersion: draft.baseVersion });
    }
  }
  return {
    state: {
      ...state,
      ...catalog,
      ...(hasWindowLayout ? { windowLayout } : {}),
    },
    drafts: editorDrafts,
  };
}

export function startWorkspaceAutosave(options: WorkspaceAutosaveOptions = {}): () => void {
  const delayMs = options.delayMs ?? WORKSPACE_SAVE_DELAY_MS;
  const client = options.client ?? apiClient;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const initial = buildWorkspaceSnapshot();
  let lastSaved = JSON.stringify(initial);
  let lastSavedCatalog = JSON.stringify(initial.state.snapshots);
  let lastSavedActiveId = initial.state.activeSnapshotId;
  let pending: Promise<void> = Promise.resolve();

  const enqueueSave = (force: boolean, change?: CatalogChange): Promise<void> => {
    const saving = pending.then(async () => {
      const snapshot = buildWorkspaceSnapshot(change?.catalog);
      const serialized = JSON.stringify(snapshot);
      const { snapshots, activeSnapshotId, ...state } = snapshot.state;
      const catalog = JSON.stringify(snapshots);
      if (!force && serialized === lastSaved) return;
      const catalogChanged = snapshots !== undefined && (change !== undefined || catalog !== lastSavedCatalog);
      const activeChanged = activeSnapshotId !== undefined && activeSnapshotId !== lastSavedActiveId;
      await saveWorkspace({
        state: {
          ...state,
          ...(catalogChanged ? { snapshots } : {}),
          ...(activeChanged ? { activeSnapshotId } : {}),
        },
        drafts: snapshot.drafts,
        ...(change?.restoredSnapshotId === undefined ? {} : { restoredSnapshotId: change.restoredSnapshotId }),
      }, client);
      lastSaved = serialized;
      lastSavedCatalog = catalog;
      lastSavedActiveId = activeSnapshotId;
      markWorkspaceSaved(new Date());
      if (change !== undefined) restoreWindowSnapshots(change.catalog);
    });
    pending = saving.catch(() => undefined);
    return saving;
  };

  const flush = (force = false): Promise<void> => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (autosavePaused) {
      return pending;
    }
    void enqueueSave(force);
    return pending;
  };

  const schedule = () => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => void flush(), delayMs);
  };

  const flushOnHide = () => void flush();
  const interval = options.periodic === true
    ? setInterval(() => void flush(true), WORKSPACE_SAVE_INTERVAL_MS)
    : undefined;
  const unsubscribers = [
    subscribeSelectedServer(schedule),
    subscribeWorkspaceTab(schedule),
    subscribeFilePaths(schedule),
    subscribeWorkspaceLayout(schedule),
    subscribeTerminalTabs(schedule),
    subscribeEditorFiles(schedule),
    subscribeEditorDrafts(schedule),
    workspaceDockStore.subscribe(schedule),
    subscribeWindowSnapshots(schedule),
    subscribeCommandHistoryOpen(schedule),
    subscribeWorkspaceFilePanes(schedule),
  ];
  window.addEventListener('pagehide', flushOnHide);
  const flushStrict = (change?: CatalogChange): Promise<void> => {
    if (autosavePaused) {
      return Promise.reject(new Error('Workspace saving is paused. Finish the current operation before updating.'));
    }
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    return enqueueSave(true, change);
  };
  const controller: AutosaveController = { flush, flushStrict, saveCatalog: flushStrict };
  autosave = controller;

  return () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    unsubscribers.forEach((unsubscribe) => unsubscribe());
    if (interval !== undefined) clearInterval(interval);
    window.removeEventListener('pagehide', flushOnHide);
    if (autosave === controller) {
      autosave = null;
    }
  };
}

export function pauseWorkspaceAutosave(): void {
  autosavePaused = true;
}

export function resumeWorkspaceAutosave(): void {
  autosavePaused = false;
}

export function flushWorkspaceState(): Promise<void> {
  return autosave?.flush() ?? Promise.resolve();
}

export function flushWorkspaceStateStrict(): Promise<void> {
  if (autosave === null) {
    return Promise.reject(new Error('Workspace persistence is not ready. Restart was cancelled to protect your drafts.'));
  }
  return autosave.flushStrict();
}

export function saveWindowSnapshotCatalog(change: CatalogChange): Promise<void> {
  if (autosave === null) {
    return Promise.reject(new Error('Workspace persistence is unavailable.'));
  }
  return autosave.saveCatalog(change);
}
