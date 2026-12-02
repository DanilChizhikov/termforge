import { useSyncExternalStore } from 'react';
import type { WorkspaceFilePaneLocation, WorkspaceFilePanes } from '../api/workspace';

let panes: WorkspaceFilePanes | undefined;
const listeners = new Set<() => void>();

export function getWorkspaceFilePanes(): WorkspaceFilePanes | undefined {
  return panes;
}

export function restoreWorkspaceFilePanes(next?: WorkspaceFilePanes): void {
  panes = next;
  listeners.forEach((listener) => listener());
}

export function changeWorkspaceFilePane(side: keyof WorkspaceFilePanes, location: WorkspaceFilePaneLocation, fallback: WorkspaceFilePanes): void {
  restoreWorkspaceFilePanes({ ...(panes ?? fallback), [side]: location });
}

export function subscribeWorkspaceFilePanes(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useWorkspaceFilePanes(): WorkspaceFilePanes | undefined {
  return useSyncExternalStore(subscribeWorkspaceFilePanes, getWorkspaceFilePanes, getWorkspaceFilePanes);
}
