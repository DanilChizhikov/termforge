import type { WindowLayout, WindowPanel, WindowPanelResource } from '../api/workspace';
import { emptyDockLayout, registerDockPanel, returnPanelsToOrigins, unregisterDockPanel, type DockLayout, type PanelPlacement } from './workspaceDocking';

export function createDockStore(deferUnregister = false) {
  let layout = emptyDockLayout();
  let revision = 0;
  const registrations = new Map<string, symbol>();
  const listeners = new Set<() => void>();

  const update = (transform: (current: DockLayout) => DockLayout) => {
    const next = transform(layout);
    if (next === layout) return;
    layout = next;
    listeners.forEach((listener) => listener());
  };

  return {
    get: () => layout,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    update,
    replace(next: DockLayout) {
      revision++;
      update(() => next);
    },
    register(panel: Omit<WindowPanel, 'placement'>) {
      const { id } = panel;
      const registration = Symbol(id);
      registrations.set(id, registration);
      update((current) => registerDockPanel(current, panel));
      return () => {
        const removedAt = revision;
        const remove = () => {
          if (registrations.get(id) !== registration) return;
          registrations.delete(id);
          if (removedAt === revision) update((current) => unregisterDockPanel(current, id));
        };
        if (deferUnregister) queueMicrotask(remove);
        else remove();
      };
    },
  };
}

export const workspaceDockStore = createDockStore(true);

export function captureDockLayout(): WindowLayout {
  return serializeDockLayout(workspaceDockStore.get());
}

export function serializeDockLayout(layout: DockLayout): WindowLayout {
  const { placements, origins, resources, trees, nextId } = layout;
  return {
    placements: [...placements].map(([id, placement]) => {
      const resource = resources.get(id);
      return { id, originSlotId: origins.get(id)!, placement, ...(resource === undefined ? {} : { resource }) };
    }),
    trees: [...trees].map(([originId, root]) => ({ originId, root })),
    nextId,
  };
}

export function restoreDockLayout(saved?: WindowLayout, retainPanel?: (panel: WindowPanel) => boolean, keepGeometry = true): void {
  if (saved === undefined) {
    workspaceDockStore.replace(emptyDockLayout());
    return;
  }
  const layout = prepareDockLayout(saved, retainPanel);
  workspaceDockStore.replace(keepGeometry ? layout : returnPanelsToOrigins(layout));
}

export function prepareDockLayout(saved: WindowLayout, retainPanel?: (panel: WindowPanel) => boolean): DockLayout {
  const placements = new Map<string, PanelPlacement>();
  const origins = new Map<string, string>();
  const resources = new Map<string, WindowPanelResource>();
  const trees = new Map(saved.trees.map(({ originId, root }) => [originId, root]));
  for (const panel of saved.placements) {
    placements.set(panel.id, panel.placement);
    origins.set(panel.id, panel.originSlotId);
    if (panel.resource !== undefined) resources.set(panel.id, panel.resource);
  }
  let layout: DockLayout = { placements, origins, resources, trees, nextId: saved.nextId };
  if (retainPanel !== undefined) {
    for (const panel of saved.placements) {
      if (!retainPanel(panel)) layout = unregisterDockPanel(layout, panel.id);
    }
  }
  return layout;
}
