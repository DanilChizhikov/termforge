import { useSyncExternalStore } from 'react';
import type { WindowSnapshot } from '../api/workspace';

export interface WindowSnapshotsState {
  snapshots?: WindowSnapshot[];
  activeSnapshotId?: string;
}

let catalog: WindowSnapshotsState = {};
const listeners = new Set<() => void>();

export function getWindowSnapshots(): WindowSnapshotsState {
  return catalog;
}

export function subscribeWindowSnapshots(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function restoreWindowSnapshots(next: WindowSnapshotsState): void {
  catalog = next;
  listeners.forEach((listener) => listener());
}

export function useWindowSnapshots(): WindowSnapshotsState {
  return useSyncExternalStore(subscribeWindowSnapshots, getWindowSnapshots, getWindowSnapshots);
}
