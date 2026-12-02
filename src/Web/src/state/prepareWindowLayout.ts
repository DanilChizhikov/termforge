import type { WindowLayout, WindowPanel, WorkspaceFilePaneLocation, WorkspaceLayoutState } from '../api/workspace';
import { WORKSPACE_ROOT } from './dockTarget';
import { editorFileKey } from './editorFiles';
import { prepareDockLayout, serializeDockLayout } from './workspaceDockStore';
import { type DockNode, type PanelPlacement } from './workspaceDocking';
import { isWorkspaceTabId } from './workspaceTab';

const FIXED_PANELS = ['servers', 'local-files', 'remote-files', 'transfers', 'docker', 'diagnostics', 'network-diagnostics', 'history'];
export const DOCKER_LOGS_PANEL_ID = 'docker-logs';
export const DOCKER_SHELL_PANEL_ID = 'docker-shell';

export function isDockerDetail(id: string): boolean {
  return id === DOCKER_LOGS_PANEL_ID || id === DOCKER_SHELL_PANEL_ID;
}

export const EMPTY_WORKSPACE_LAYOUT: WorkspaceLayoutState = {
  selectedConnectionId: null,
  activeView: 'workspace',
  terminalTabs: [],
  activeTerminalKey: null,
  localPath: null,
  remotePaths: [],
  panelLayouts: [],
  collapsedPanels: [],
  editorTabs: [],
  activeEditorTab: null,
};

export function defaultFilePanes(state: WorkspaceLayoutState) {
  const source = state.selectedConnectionId;
  return {
    left: { source: 'local', path: state.localPath },
    right: { source, path: state.remotePaths.find((location) => location.connectionId === source)?.path ?? null },
  };
}

function nativePanel(id: string): WindowPanel {
  return { id, originSlotId: id, placement: { mode: 'tiled', slotId: id } };
}

function repairDockLayout(saved: WindowLayout, retained: ReadonlySet<string>) {
  const layout = prepareDockLayout(saved, (panel) => retained.has(panel.id));
  const origins = new Map([...layout.origins].map(([panelId, slot]) => [slot, panelId]));
  const installedSlots = new Set(origins.keys());
  const stackIds = new Set(origins.keys());
  const compact = (node: DockNode): DockNode | null => {
    if (node.kind === 'split') {
      const first = compact(node.first);
      const second = compact(node.second);
      if (first === null || second === null) return first ?? second;
      return { ...node, first, second };
    }
    const tabs = node.tabs.filter((tab) => {
      const placement = layout.placements.get(tab.panelId);
      return placement?.mode === 'tiled' && placement.slotId === tab.slotId;
    });
    if (!node.origin && tabs.length === 0) return null;

    stackIds.add(node.id);
    tabs.forEach((tab) => installedSlots.add(tab.slotId));
    const owner = origins.get(node.id);
    const placement = owner === undefined ? undefined : layout.placements.get(owner);
    const native = node.origin && placement?.mode === 'tiled' && placement.slotId === node.id ? owner : undefined;
    const selected = node.selected === native || tabs.some((tab) => tab.panelId === node.selected)
      ? node.selected : native ?? tabs[0]?.panelId ?? null;
    return { ...node, tabs, selected };
  };

  const trees = new Map<string, DockNode>();
  for (const [origin, tree] of layout.trees) {
    if (origin !== WORKSPACE_ROOT && !origins.has(origin)) continue;
    const root = compact(tree);
    if (root !== null) trees.set(origin, root);
  }
  const placements = new Map<string, PanelPlacement>();
  for (const [id, placement] of layout.placements) {
    const original = layout.origins.get(id)!;
    if (placement.mode === 'tiled') {
      placements.set(id, installedSlots.has(placement.slotId) ? placement : { mode: 'tiled', slotId: original });
    } else if (placement.returnStackId !== undefined && stackIds.has(placement.returnStackId)) {
      placements.set(id, placement);
    } else {
      const returnSlotId = installedSlots.has(placement.returnSlotId) ? placement.returnSlotId : original;
      placements.set(id, { mode: 'floating', rect: placement.rect, returnSlotId });
    }
  }
  return serializeDockLayout({ ...layout, placements, trees });
}

export function prepareWindowLayout(saved: WindowLayout, state: WorkspaceLayoutState, known?: ReadonlySet<string>, includeNative = true) {
  const exists = (id: string) => known?.has(id) ?? true;
  const skipped = new Set<string>();
  const terminalTabs = state.terminalTabs.filter((tab) => {
    if (exists(tab.connectionId)) return true;
    skipped.add(tab.key);
    return false;
  });
  const editorTabs = state.editorTabs.filter((tab) => {
    if (exists(tab.connectionId)) return true;
    skipped.add(editorFileKey(tab.connectionId, tab.path));
    return false;
  });
  const activeEditor = state.activeEditorTab;
  const useActiveEditor = activeEditor !== null && editorTabs.some(({ connectionId, path }) =>
    connectionId === activeEditor.connectionId && path === activeEditor.path);
  const selectedConnectionId = state.selectedConnectionId !== null && exists(state.selectedConnectionId) ? state.selectedConnectionId : null;
  const normalizePane = (id: string, location: WorkspaceFilePaneLocation): WorkspaceFilePaneLocation => {
    if (location.source === null || location.source === 'local' || exists(location.source)) return location;
    skipped.add(id);
    return { source: null, path: null };
  };
  const filePanes = saved.filePanes ?? defaultFilePanes(state);
  const left = normalizePane('local-files', filePanes.left);
  const right = normalizePane('remote-files', filePanes.right);
  const commandHistoryOpen = saved.commandHistoryOpen ?? true;
  const ids = new Set([
    ...FIXED_PANELS,
    ...terminalTabs.map((tab) => tab.key),
    ...editorTabs.map((tab) => editorFileKey(tab.connectionId, tab.path)),
  ]);
  if (commandHistoryOpen && terminalTabs.length > 0) ids.add('command-history');
  for (const panel of saved.placements) {
    if (isDockerDetail(panel.id) && panel.resource !== undefined && exists(panel.resource.connectionId)) ids.add(panel.id);
    if (panel.resource !== undefined && !exists(panel.resource.connectionId)) skipped.add(panel.id);
  }
  for (const id of skipped) ids.delete(id);
  const dock = repairDockLayout(saved, ids);
  const placements = [...dock.placements];
  const placed = new Set(placements.map((panel) => panel.id));
  for (const id of includeNative ? [...ids, ...FIXED_PANELS] : []) {
    if (!placed.has(id)) {
      placed.add(id);
      placements.push(nativePanel(id));
    }
  }
  const activeView = state.activeView !== null && isWorkspaceTabId(state.activeView)
    && (state.activeView !== 'editor' || editorTabs.length > 0) ? state.activeView : 'workspace';
  const workspace: WorkspaceLayoutState = {
    selectedConnectionId,
    activeView,
    terminalTabs,
    activeTerminalKey: terminalTabs.some((tab) => tab.key === state.activeTerminalKey) ? state.activeTerminalKey : terminalTabs[0]?.key ?? null,
    localPath: state.localPath,
    remotePaths: state.remotePaths.filter(({ connectionId }) => exists(connectionId)),
    panelLayouts: state.panelLayouts,
    collapsedPanels: state.collapsedPanels,
    editorTabs,
    activeEditorTab: useActiveEditor ? activeEditor : editorTabs[0] ?? null,
  };
  return { layout: { ...dock, placements, commandHistoryOpen, filePanes: { left, right }, workspace }, skippedPanelCount: skipped.size };
}
