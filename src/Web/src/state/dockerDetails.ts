import { useSyncExternalStore } from 'react';
import type { WindowPanel } from '../api/workspace';
import { DOCKER_LOGS_PANEL_ID, isDockerDetail } from './prepareWindowLayout';

export interface DockerDetail {
  kind: 'logs' | 'shell';
  connectionId: string;
  container: string;
  restored: boolean;
}

let detail: DockerDetail | null = null;
const listeners = new Set<() => void>();

export type DockerDetailUpdate = DockerDetail | null | ((current: DockerDetail | null) => DockerDetail | null);

export function setDockerDetail(update: DockerDetailUpdate): void {
  const next = typeof update === 'function' ? update(detail) : update;
  if (detail?.kind === next?.kind && detail?.connectionId === next?.connectionId && detail?.container === next?.container) return;
  detail = next;
  listeners.forEach((listener) => listener());
}

export function restoreDockerDetail(panels: readonly WindowPanel[]): void {
  const panel = panels.find(({ id, resource }) => isDockerDetail(id) && resource !== undefined);
  const resource = panel?.resource;
  setDockerDetail(resource === undefined ? null : {
    kind: panel?.id === DOCKER_LOGS_PANEL_ID ? 'logs' : 'shell',
    connectionId: resource.connectionId,
    container: resource.resourceId,
    restored: true,
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function getDetail() {
  return detail;
}

export function useDockerDetail(): DockerDetail | null {
  return useSyncExternalStore(subscribe, getDetail, getDetail);
}
