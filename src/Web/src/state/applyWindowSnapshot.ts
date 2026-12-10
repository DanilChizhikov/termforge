import { useSyncExternalStore } from 'react';
import type { WindowLayout } from '../api/workspace';
import { getAnvilPreference } from './anvilPreference';
import { setCommandHistoryOpen, subscribeCommandHistoryOpen } from './commandHistoryVisibility';
import { ensureConnectionsLoaded, getConnections, getLoadedConnections, subscribeConnections } from './connections';
import { restoreDockerDetail } from './dockerDetails';
import { confirmEditorReplacement } from './editorClose';
import { clearEditorDraft } from './editorDrafts';
import { editorFileKey, getEditorFiles, replaceEditorFiles, subscribeEditorFiles } from './editorFiles';
import { restoreFilePaths, subscribeFilePaths } from './filePaths';
import { EMPTY_WORKSPACE_LAYOUT, prepareWindowLayout } from './prepareWindowLayout';
import { selectServer, subscribeSelectedServer } from './selectedServer';
import { getWindowSnapshots, restoreWindowSnapshots, subscribeWindowSnapshots } from './windowSnapshots';
import { restoreDockLayout, workspaceDockStore } from './workspaceDockStore';
import { restoreWorkspaceFilePanes, subscribeWorkspaceFilePanes } from './workspaceFilePanes';
import { restoreWorkspaceLayout, subscribeWorkspaceLayout } from './workspaceLayout';
import { captureWindowLayout } from './workspacePersistence';
import { activateWorkspaceTab, isWorkspaceTabId } from './workspaceTab';
import { replaceTerminalTabs, subscribeTerminalTabs } from './workspaceTerminals';
import type { DockNode } from './workspaceDocking';

export interface WindowSnapshotApplyResult {
  previousLiveLayout: WindowLayout;
  previousActiveSnapshotId: string;
  skippedPanelCount: number;
}

let applying = false;
let skippedPanels = 0;
const warningListeners = new Set<() => void>();

function connectionIds() {
  return new Set(getConnections().map(({ id }) => id));
}

export function dismissWindowSnapshotWarning(): void {
  publishWarning(0);
}

function publishWarning(count: number): void {
  skippedPanels = count;
  warningListeners.forEach((listener) => listener());
}

function subscribeWarning(listener: () => void): () => void {
  warningListeners.add(listener);
  return () => { warningListeners.delete(listener); };
}

function getSkippedPanels() {
  return skippedPanels;
}

export function useWindowSnapshotWarning(): number {
  return useSyncExternalStore(subscribeWarning, getSkippedPanels, getSkippedPanels);
}

export function applyWindowSnapshot(id: string): Promise<WindowSnapshotApplyResult | null> {
  const snapshot = getWindowSnapshots().snapshots?.find((item) => item.id === id);
  if (snapshot === undefined) return Promise.reject(new Error('This layout snapshot is no longer available.'));
  return restoreLiveWindowLayout(snapshot.layout, id);
}

export async function restoreLiveWindowLayout(layout: WindowLayout, id: string): Promise<WindowSnapshotApplyResult | null> {
  if (applying || getAnvilPreference() === false) return null;
  applying = true;
  try {
    await ensureConnectionsLoaded();
    const target = prepareWindowLayout(layout, layout.workspace ?? EMPTY_WORKSPACE_LAYOUT, connectionIds());
    const workspace = target.layout.workspace;
    const retainedEditorKeys = new Set(workspace.editorTabs.map(({ connectionId, path }) => editorFileKey(connectionId, path)));
    const removing = () => getEditorFiles().files.filter(({ key }) => !retainedEditorKeys.has(key));
    const dirty = removing().filter((file) => file.dirty).map((file) => file.key);
    if (dirty.length > 0 && !await confirmEditorReplacement(dirty)) return null;
    if (getAnvilPreference() === false) return null;
    const removed = removing();
    if (removed.some((file) => file.dirty && !dirty.includes(file.key))) return null;

    const catalog = getWindowSnapshots();
    const previousLiveLayout = captureWindowLayout();
    const previousActiveSnapshotId = catalog.activeSnapshotId ?? 'default';
    restoreDockLayout(target.layout);
    restoreWorkspaceFilePanes(target.layout.filePanes);
    restoreDockerDetail(target.layout.placements);
    setCommandHistoryOpen(target.layout.commandHistoryOpen);
    selectServer(workspace.selectedConnectionId);
    if (workspace.activeView !== null && isWorkspaceTabId(workspace.activeView)) activateWorkspaceTab(workspace.activeView);
    restoreFilePaths(workspace.localPath, new Map(workspace.remotePaths.map(({ connectionId, path }) => [connectionId, path])));
    restoreWorkspaceLayout(workspace.panelLayouts, workspace.collapsedPanels);
    replaceTerminalTabs(workspace.terminalTabs, workspace.activeTerminalKey);
    for (const file of removed) clearEditorDraft(file.key);
    const active = workspace.activeEditorTab;
    const activeKey = active === null ? null : editorFileKey(active.connectionId, active.path);
    replaceEditorFiles(workspace.editorTabs.map((file) => ({ ...file, dirty: false })), activeKey);
    restoreWindowSnapshots({ ...catalog, activeSnapshotId: id });
    publishWarning(target.skippedPanelCount);
    return { previousLiveLayout, previousActiveSnapshotId, skippedPanelCount: target.skippedPanelCount };
  } finally {
    applying = false;
  }
}

function canonicalTree(node: DockNode): unknown {
  if (node.kind === 'split') return [node.orientation, node.firstSize, canonicalTree(node.first), canonicalTree(node.second)];
  return [node.origin, node.tabs.map(({ panelId }) => panelId)];
}

function canonicalLayout(layout: WindowLayout, known?: ReadonlySet<string>): string {
  const { layout: normal } = prepareWindowLayout(layout, layout.workspace ?? EMPTY_WORKSPACE_LAYOUT, known);
  const state = normal.workspace;
  const slots = new Map<string, string>();
  const addSlots = (origin: string, node: DockNode) => {
    if (node.kind === 'split') {
      addSlots(origin + '/first', node.first);
      addSlots(origin + '/second', node.second);
      return;
    }
    slots.set(node.id, origin);
    node.tabs.forEach(({ slotId, panelId }) => slots.set(slotId, panelId));
  };
  normal.trees.forEach(({ originId, root }) => addSlots(originId, root));
  const placements = normal.placements
    .map(({ id, originSlotId, placement, resource }) => {
      const location = placement.mode === 'tiled'
        ? ['tiled', slots.get(placement.slotId) ?? placement.slotId]
        : ['floating', placement.rect.x, placement.rect.y, placement.rect.width, placement.rect.height,
          placement.returnStackId === undefined
            ? slots.get(placement.returnSlotId) ?? placement.returnSlotId
            : slots.get(placement.returnStackId) ?? placement.returnStackId];
      return [id, originSlotId, location, resource?.connectionId, resource?.resourceId];
    })
    .sort(([left], [right]) => String(left).localeCompare(String(right)));
  const groups = state.panelLayouts.map(({ groupId, sizes }) => [groupId, Object.entries(sizes).sort()]).sort();
  return JSON.stringify({
    placements,
    trees: normal.trees.map(({ originId, root }) => [originId, canonicalTree(root)]).sort(),
    commandHistoryOpen: normal.commandHistoryOpen,
    filePanes: normal.filePanes,
    terminals: state.terminalTabs.map(({ key, connectionId }) => [key, connectionId]),
    editorTabs: state.editorTabs.map(({ connectionId, path }) => [connectionId, path]),
    groups,
    collapsed: [...state.collapsedPanels].sort(),
  });
}

export function isWindowSnapshotDirty(): boolean {
  const { snapshots, activeSnapshotId } = getWindowSnapshots();
  const active = snapshots?.find(({ id }) => id === activeSnapshotId);
  if (active === undefined) return false;
  const known = getLoadedConnections() === undefined ? undefined : connectionIds();
  return canonicalLayout(captureWindowLayout(), known) !== canonicalLayout(active.layout, known);
}

function subscribeDirty(listener: () => void): () => void {
  const stops = [
    subscribeWindowSnapshots(listener), workspaceDockStore.subscribe(listener), subscribeTerminalTabs(listener),
    subscribeEditorFiles(listener), subscribeWorkspaceLayout(listener), subscribeCommandHistoryOpen(listener),
    subscribeFilePaths(listener), subscribeWorkspaceFilePanes(listener), subscribeSelectedServer(listener), subscribeConnections(listener),
  ];
  return () => stops.forEach((stop) => stop());
}

export function useWindowSnapshotDirty(): boolean {
  return useSyncExternalStore(subscribeDirty, isWindowSnapshotDirty, isWindowSnapshotDirty);
}
