import { useEffect, useSyncExternalStore } from 'react';
import { listConnections, type SavedConnection } from '../api/connections';

const NO_CONNECTIONS: readonly SavedConnection[] = [];

let loaded = false;
let connections: readonly SavedConnection[] = NO_CONNECTIONS;
let loading: Promise<readonly SavedConnection[]> | null = null;
let listeners: Array<() => void> = [];

export function subscribeConnections(listener: () => void): () => void {
  listeners = [...listeners, listener];
  return () => {
    listeners = listeners.filter((item) => item !== listener);
  };
}

export function getConnections(): readonly SavedConnection[] {
  return connections;
}

export function getLoadedConnections(): readonly SavedConnection[] | undefined {
  return loaded ? connections : undefined;
}

export function replaceConnections(next: readonly SavedConnection[]): void {
  loaded = true;
  connections = next;
  listeners.forEach((listener) => listener());
}

export function reloadConnections(): Promise<readonly SavedConnection[]> {
  const request = listConnections().then((list) => {
    if (loading === request) replaceConnections(list);
    return list;
  }).catch((failure: unknown) => {
    if (loading === request) loading = null;
    throw failure;
  });
  loading = request;
  return request;
}

export function ensureConnectionsLoaded(): Promise<readonly SavedConnection[]> {
  return loading ?? reloadConnections();
}

export function findConnection(id: string | null): SavedConnection | null {
  if (id === null) {
    return null;
  }
  return connections.find((connection) => connection.id === id) ?? null;
}

export function resetConnections(): void {
  loaded = false;
  connections = NO_CONNECTIONS;
  loading = null;
  listeners.forEach((listener) => listener());
}

export function useConnections(): readonly SavedConnection[] {
  useEffect(() => {
    void ensureConnectionsLoaded().catch(() => undefined);
  }, []);
  return useSyncExternalStore(subscribeConnections, getConnections, getConnections);
}

export function useConnectionsSnapshot(): readonly SavedConnection[] {
  return useSyncExternalStore(subscribeConnections, getConnections, getConnections);
}

export function useConnectionName(id: string | null): string | null {
  const list = useConnectionsSnapshot();
  if (id === null) {
    return null;
  }
  return list.find((connection) => connection.id === id)?.name ?? null;
}

export function useConnection(id: string | null): SavedConnection | null {
  const list = useConnectionsSnapshot();
  if (id === null) {
    return null;
  }
  return list.find((connection) => connection.id === id) ?? null;
}
