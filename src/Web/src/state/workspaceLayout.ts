import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useGroupRef, type GroupProps, type Layout, type LayoutChangedMeta } from 'react-resizable-panels';
import type { WorkspacePanelLayout } from '../api/workspace';

export interface WorkspaceLayoutSnapshot {
  layouts: ReadonlyMap<string, Layout>;
  collapsed: ReadonlySet<string>;
}

type PersistentLayout = Pick<GroupProps, 'defaultLayout' | 'groupRef' | 'elementRef' | 'onLayoutChange' | 'onLayoutChanged'>;

const EMPTY: WorkspaceLayoutSnapshot = { layouts: new Map(), collapsed: new Set() };

let restoreRevision = 0;
let snapshot: WorkspaceLayoutSnapshot = EMPTY;
let listeners: Array<() => void> = [];

function update(next: WorkspaceLayoutSnapshot): void {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function roundSizes(layout: Layout): Layout {
  const rounded: Layout = {};
  for (const [id, size] of Object.entries(layout)) {
    rounded[id] = Math.round(size * 100) / 100;
  }
  return rounded;
}

export function subscribeWorkspaceLayout(listener: () => void): () => void {
  listeners = [...listeners, listener];
  return () => {
    listeners = listeners.filter((item) => item !== listener);
  };
}

export function getWorkspaceLayout(): WorkspaceLayoutSnapshot {
  return snapshot;
}

export function getPanelLayout(groupId: string): Layout | undefined {
  return snapshot.layouts.get(groupId);
}

export function recordPanelLayout(groupId: string, layout: Layout): void {
  const layouts = new Map(snapshot.layouts);
  layouts.set(groupId, roundSizes(layout));
  update({ ...snapshot, layouts });
}

export function isPanelCollapsed(panelId: string): boolean {
  return snapshot.collapsed.has(panelId);
}

export function usePanelCollapsed(panelId: string): boolean {
  const getCollapsed = () => isPanelCollapsed(panelId);
  return useSyncExternalStore(subscribeWorkspaceLayout, getCollapsed, getCollapsed);
}

export function recordPanelCollapsed(panelId: string, collapsed: boolean): void {
  if (snapshot.collapsed.has(panelId) === collapsed) {
    return;
  }
  const next = new Set(snapshot.collapsed);
  if (collapsed) {
    next.add(panelId);
  } else {
    next.delete(panelId);
  }
  update({ ...snapshot, collapsed: next });
}

export function restoreWorkspaceLayout(layouts: readonly WorkspacePanelLayout[], collapsed: readonly string[]): void {
  const restored = new Map<string, Layout>();
  for (const layout of layouts) {
    restored.set(layout.groupId, { ...layout.sizes });
  }
  restoreRevision++;
  update({ layouts: restored, collapsed: new Set(collapsed) });
}

export function resetWorkspaceLayout(): void {
  restoreRevision++;
  update(EMPTY);
}

export function getWorkspaceLayoutRevision(): number {
  return restoreRevision;
}

export function useWorkspaceLayoutRevision(): number {
  return useSyncExternalStore(subscribeWorkspaceLayout, getWorkspaceLayoutRevision, getWorkspaceLayoutRevision);
}

export function usePersistentLayout(groupId: string, fallback: (width: number) => Layout): PersistentLayout {
  const revision = useWorkspaceLayoutRevision();
  const [initial] = useState(() => ({ defaultLayout: getPanelLayout(groupId), revision }));
  const groupRef = useGroupRef();
  const elementRef = useRef<HTMLDivElement>(null);
  const applied = useRef(initial.revision);
  const apply = useCallback(() => {
    const group = groupRef.current;
    const element = elementRef.current;
    if (revision !== getWorkspaceLayoutRevision() || applied.current === revision || group === null || element === null || Object.keys(group.getLayout()).length === 0) return;
    applied.current = revision;
    group.setLayout(getPanelLayout(groupId) ?? fallback(element.clientWidth));
  }, [groupId, revision, fallback, groupRef]);
  useLayoutEffect(apply, [apply]);
  const onLayoutChange = useCallback(() => {
    if (applied.current !== revision) queueMicrotask(apply);
  }, [apply, revision]);
  const onLayoutChanged = useCallback(
    (layout: Layout, meta: LayoutChangedMeta) => {
      if (meta.isUserInteraction) {
        recordPanelLayout(groupId, meta.requestedLayout ?? layout);
      }
    },
    [groupId],
  );
  return { defaultLayout: initial.defaultLayout, onLayoutChange, onLayoutChanged, groupRef, elementRef };
}
