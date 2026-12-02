import { getDetachRect, getNearestDockTarget } from './workspaceDockGeometry';
import type { useWorkspacePanels } from './WorkspacePanelProvider';

type WorkspacePanels = NonNullable<ReturnType<typeof useWorkspacePanels>>;
export type WorkspacePanelCommand = 'dockNearest' | 'toggleFloating';

export function isModalOpen(): boolean {
  return Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"], dialog[open]')).some(
    (modal) => modal.closest('[hidden]') === null && (modal.checkVisibility?.() ?? true),
  );
}

function restorePanelFocus(canvas: HTMLElement, id: string, previous: HTMLElement): void {
  requestAnimationFrame(() => {
    if (!canvas.isConnected || canvas.hidden || document.activeElement !== document.body || isModalOpen()) return;
    if (canvas.contains(previous)) {
      previous.focus({ preventScroll: true });
      if (document.activeElement === previous) return;
    }
    const floating = Array.from(canvas.querySelectorAll<HTMLElement>('[data-floating-panel]')).find(
      (panel) => panel.dataset.floatingPanel === id,
    );
    const tile = Array.from(canvas.querySelectorAll<HTMLElement>('[data-dock-active]')).find(
      (panel) => panel.dataset.dockActive === id && panel.closest('[hidden]') === null,
    );
    const selectedTab = tile?.querySelector<HTMLElement>(':scope > [data-dock-strip] [aria-selected="true"]');
    const fallback = floating ?? selectedTab ?? tile?.querySelector<HTMLElement>(':scope > [data-dock-strip] > button');
    fallback?.focus({ preventScroll: true });
  });
}

export function runWorkspacePanelCommand(
  panels: WorkspacePanels,
  canvas: HTMLDivElement,
  { action, id }: { action: WorkspacePanelCommand; id: string },
): void {
  const placement = panels.placements.get(id);
  if (placement === undefined) return;
  const focused = document.activeElement;
  if (action === 'dockNearest') {
    if (placement.mode !== 'floating') return;
    const target = getNearestDockTarget(canvas, { id, rect: placement.rect });
    if (target === null) return;
    panels.dropPanel({ panelId: id, mode: placement.mode, rect: placement.rect, target });
  } else if (placement.mode === 'floating') {
    panels.dockPanel(id);
  } else {
    const tile = panels.slots.get(placement.slotId)?.closest<HTMLElement>('[data-dock-anchor]');
    if (tile == null) return;
    panels.detachPanel(id, getDetachRect(canvas, tile));
  }
  if (focused instanceof HTMLElement) restorePanelFocus(canvas, id, focused);
}
