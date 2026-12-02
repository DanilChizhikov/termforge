import { apiClient, type ApiClient } from './client';
import type { FileVersion } from './editor';
import type { DockNode, PanelPlacement } from '../state/workspaceDocking';

export interface WorkspaceTerminalTab {
  key: string;
  connectionId: string;
  connectionName: string;
}

export interface WorkspaceRemotePath {
  connectionId: string;
  path: string;
}

export interface WorkspacePanelLayout {
  groupId: string;
  sizes: Record<string, number>;
}

export interface WorkspaceEditorTab {
  connectionId: string;
  path: string;
}

export interface WorkspaceLayoutState {
  selectedConnectionId: string | null;
  activeView: string | null;
  terminalTabs: WorkspaceTerminalTab[];
  activeTerminalKey: string | null;
  localPath: string | null;
  remotePaths: WorkspaceRemotePath[];
  panelLayouts: WorkspacePanelLayout[];
  collapsedPanels: string[];
  editorTabs: WorkspaceEditorTab[];
  activeEditorTab: WorkspaceEditorTab | null;
}

export interface WindowPanelResource {
  connectionId: string;
  resourceId: string;
}

export interface WindowPanel {
  id: string;
  originSlotId: string;
  placement: PanelPlacement;
  resource?: WindowPanelResource;
}

export interface WorkspaceFilePaneLocation {
  source: string | null;
  path: string | null;
}

export interface WorkspaceFilePanes {
  left: WorkspaceFilePaneLocation;
  right: WorkspaceFilePaneLocation;
}

export interface WindowLayout {
  placements: WindowPanel[];
  trees: { originId: string; root: DockNode }[];
  nextId: number;
  workspace?: WorkspaceLayoutState;
  commandHistoryOpen?: boolean;
  filePanes?: WorkspaceFilePanes;
}

export interface WindowSnapshot {
  id: string;
  name: string;
  layout: WindowLayout;
}

export interface WorkspaceState extends WorkspaceLayoutState {
  windowLayout?: WindowLayout;
  snapshots?: WindowSnapshot[];
  activeSnapshotId?: string;
}

export interface WorkspaceEditorDraft {
  connectionId: string;
  path: string;
  content: string;
  baseVersion: FileVersion | null;
}

export interface WorkspaceSnapshot {
  state: WorkspaceState;
  drafts: WorkspaceEditorDraft[];
  restoredSnapshotId?: string;
}

export interface WorkspaceWarning {
  code: 'Corrupted' | 'UnsupportedVersion';
  message: string;
}

export interface WorkspaceRestore extends WorkspaceSnapshot {
  warning: WorkspaceWarning | null;
}

const WORKSPACE_PATH = '/api/workspace';

export function getWorkspace(client: ApiClient = apiClient): Promise<WorkspaceRestore> {
  return client.get<WorkspaceRestore>(WORKSPACE_PATH);
}

export function saveWorkspace(snapshot: WorkspaceSnapshot, client: ApiClient = apiClient): Promise<void> {
  return client.put<void>(WORKSPACE_PATH, snapshot);
}
