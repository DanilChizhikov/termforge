import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { WindowPanel } from '../../api/workspace';
import type { FloatingRect } from '../../state/floatingGeometry';
import {
  applyPanelDrop, raiseFloatingPanel, resizeDockSplit, returnDockPanel, returnPanelsToOrigins, selectDockTab,
  type DockNode, type PanelDrop, type PanelPlacement,
} from '../../state/workspaceDocking';
import { createDockStore, workspaceDockStore } from '../../state/workspaceDockStore';
import { getVisibleCanvasRect } from './workspaceDockGeometry';

export type { PanelPlacement } from '../../state/workspaceDocking';

interface WorkspacePanels {
  anvilEnabled: boolean;
  persistent: boolean;
  placements: ReadonlyMap<string, PanelPlacement>;
  trees: ReadonlyMap<string, DockNode>;
  titles: ReadonlyMap<string, string>;
  slots: ReadonlyMap<string, HTMLElement>;
  floatingLayer: HTMLDivElement | null;
  floatingCanvas: ReturnType<typeof getFloatingCanvas>;
  setFloatingLayer: (layer: HTMLDivElement | null) => void;
  registerPanel: (panel: Omit<WindowPanel, 'placement'>) => () => void;
  updateTitle: (id: string, title: string) => void;
  registerSlot: (id: string, element: HTMLElement) => () => void;
  detachPanel: (id: string, rect: FloatingRect) => void;
  dockPanel: (id: string, slotId?: string) => void;
  commitFloatingRect: (id: string, rect: FloatingRect) => void;
  dropPanel: (drop: PanelDrop) => void;
  raisePanel: (id: string) => void;
  selectTab: (stackId: string, panelId: string) => void;
  resizeSplit: (id: string, firstSize: number) => void;
}

const WorkspacePanelContext = createContext<WorkspacePanels | null>(null);

export function useWorkspacePanels() {
  return useContext(WorkspacePanelContext);
}

export function usePanelPlacement(id: string): PanelPlacement | undefined {
  return useWorkspacePanels()?.placements.get(id);
}

export function isPanelAway(placement: PanelPlacement | undefined, originalSlotId: string): boolean {
  return placement !== undefined && (placement.mode === 'floating' || placement.slotId !== originalSlotId);
}

export function WorkspacePanelProvider({ children, persistent = false, anvilEnabled = true }: {
  children: ReactNode;
  persistent?: boolean;
  anvilEnabled?: boolean;
}) {
  const [localStore] = useState(createDockStore);
  const store = persistent ? workspaceDockStore : localStore;
  const storedLayout = useSyncExternalStore(store.subscribe, store.get, store.get);
  const layout = useMemo(() => anvilEnabled ? storedLayout : returnPanelsToOrigins(storedLayout), [anvilEnabled, storedLayout]);
  const [titles, setTitles] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [slots, setSlots] = useState<ReadonlyMap<string, HTMLElement>>(() => new Map());
  const [floatingLayer, setFloatingLayer] = useState<HTMLDivElement | null>(null);
  const floatingCanvas = useMemo(() => getFloatingCanvas(layout.placements), [layout.placements]);

  useLayoutEffect(() => {
    if (layout !== storedLayout) store.update(returnPanelsToOrigins);
  }, [layout, store, storedLayout]);

  const registerPanel = useCallback((panel: Omit<WindowPanel, 'placement'>) => {
    const unregister = store.register(panel);
    return () => {
      unregister();
      setTitles((current) => without(current, panel.id));
    };
  }, [store]);

  const updateTitle = useCallback((id: string, title: string) => {
    setTitles((current) => new Map(current).set(id, title));
  }, []);

  const registerSlot = useCallback((id: string, element: HTMLElement) => {
    setSlots((current) => new Map(current).set(id, element));
    return () => setSlots((current) => current.get(id) === element ? without(current, id) : current);
  }, []);

  const dropPanel: WorkspacePanels['dropPanel'] = useCallback((drop) => {
    if (!anvilEnabled) return;
    const canvas = floatingLayer?.closest<HTMLElement>('.workspace-canvas');
    const viewport = canvas == null || drop.target !== null ? undefined : getVisibleCanvasRect(canvas);
    store.update((current) => applyPanelDrop(current, drop, viewport));
  }, [anvilEnabled, floatingLayer, store]);

  const raisePanel = useCallback((id: string) => {
    store.update((current) => raiseFloatingPanel(current, id));
  }, [store]);

  const detachPanel = useCallback((id: string, rect: FloatingRect) => {
    dropPanel({ panelId: id, mode: 'tiled', rect, target: null });
  }, [dropPanel]);

  const dockPanel = useCallback((id: string, slotId?: string) => {
    store.update((current) => {
      if (slotId === undefined) return returnDockPanel(current, id, slots);
      if (!slots.has(slotId) || current.placements.get(id)?.mode !== 'floating') return current;
      return { ...current, placements: new Map(current.placements).set(id, { mode: 'tiled', slotId }) };
    });
  }, [slots, store]);

  const commitFloatingRect = useCallback((id: string, rect: FloatingRect) => {
    dropPanel({ panelId: id, mode: 'floating', rect, target: null });
  }, [dropPanel]);

  const selectTab = useCallback((stackId: string, panelId: string) => {
    store.update((current) => selectDockTab(current, stackId, panelId));
  }, [store]);

  const resizeSplit = useCallback((id: string, firstSize: number) => {
    store.update((current) => resizeDockSplit(current, id, firstSize));
  }, [store]);

  return (
    <WorkspacePanelContext.Provider value={{
      anvilEnabled, persistent, placements: layout.placements, trees: layout.trees, titles, slots, floatingLayer, floatingCanvas, setFloatingLayer,
      registerPanel, updateTitle, registerSlot, detachPanel, dockPanel, commitFloatingRect, dropPanel, raisePanel, selectTab, resizeSplit,
    }}>
      {children}
    </WorkspacePanelContext.Provider>
  );
}

function getFloatingCanvas(placements: ReadonlyMap<string, PanelPlacement>) {
  let width = 0;
  let height = 0;
  const zIndices = new Map<string, number>();
  for (const [id, placement] of placements) {
    if (placement.mode !== 'floating') continue;
    const { x, y, width: windowWidth, height: windowHeight } = placement.rect;
    width = Math.max(width, x + windowWidth);
    height = Math.max(height, y + windowHeight);
    zIndices.set(id, zIndices.size + 1);
  }
  return { width, height, zIndices };
}

function without<K, V>(current: ReadonlyMap<K, V>, key: K): ReadonlyMap<K, V> {
  const next = new Map(current);
  next.delete(key);
  return next;
}
