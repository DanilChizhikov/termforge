import { useEffect, useEffectEvent, useState } from 'react';
import { installGlobalShortcuts } from '../../keyboard/globalShortcuts';
import { WORKSPACE_SHORTCUT_CODES } from '../../keyboard/workspaceShortcutCodes';
import { applySnapshot, useWindowSnapshotActions } from '../../state/windowSnapshotActions';
import { getWindowSnapshots } from '../../state/windowSnapshots';
import { focusWindowSnapshotControls } from '../WindowSnapshotControls';
import { getDetachRect, getNearestDockTarget } from './workspaceDockGeometry';
import { useWorkspacePanels } from './WorkspacePanelProvider';

const { focusSnapshots, applySnapshots, dockNearest, toggleFloating } = WORKSPACE_SHORTCUT_CODES;
const codes: readonly string[] = [focusSnapshots, ...applySnapshots, dockNearest, toggleFloating];
const snapshotCodes: readonly string[] = applySnapshots;
const PANEL_MARKERS = '[data-workspace-panel-content], [data-floating-panel], [data-dock-tab], [data-dock-active]';

function isModalOpen(): boolean {
  return Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"], dialog[open]')).some(
    (modal) => modal.closest('[hidden]') === null && (modal.checkVisibility?.() ?? true),
  );
}

function focusedPanelId(focused: HTMLElement): string | undefined {
  const marker = focused.closest<HTMLElement>(PANEL_MARKERS);
  if (marker === null || marker.closest('[hidden]') !== null || marker.getAttribute('aria-selected') === 'false') return;
  const { workspacePanelContent, floatingPanel, dockTab, dockActive } = marker.dataset;
  return workspacePanelContent ?? floatingPanel ?? dockTab ?? dockActive;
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
    const fallback = floating ?? tile?.querySelector<HTMLElement>(':scope > [data-dock-strip] > button');
    fallback?.focus({ preventScroll: true });
  });
}

export function WorkspaceShortcuts({ hidden = false }: { hidden?: boolean }) {
  const panels = useWorkspacePanels();
  const { pending } = useWindowSnapshotActions();
  const canvas = panels?.floatingLayer?.closest<HTMLDivElement>('.workspace-canvas');
  const [toast, setToast] = useState<{ message: string } | null>(null);

  useEffect(() => {
    if (toast === null) return;
    const timeout = window.setTimeout(() => setToast(null), 3_000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const canRun = useEffectEvent((code: string) => {
    if (canvas == null || canvas.hidden || isModalOpen()) return false;
    const index = snapshotCodes.indexOf(code);
    return index === -1 || (!pending && getWindowSnapshots().snapshots?.[index] !== undefined);
  });

  const run = useEffectEvent((code: string) => {
    if (canvas == null || panels === null) return;
    if (code === focusSnapshots) {
      focusWindowSnapshotControls();
      return;
    }

    const snapshot = getWindowSnapshots().snapshots?.[snapshotCodes.indexOf(code)];
    if (snapshot !== undefined) {
      void applySnapshot(snapshot.id);
      return;
    }

    const focused = document.activeElement;
    const id = focused instanceof HTMLElement && canvas.contains(focused) ? focusedPanelId(focused) : undefined;
    const placement = id === undefined ? undefined : panels.placements.get(id);
    if (id === undefined || placement === undefined || !(focused instanceof HTMLElement)
      || (code === dockNearest && placement.mode !== 'floating')) {
      setToast({ message: code === dockNearest ? 'No active floating window' : 'No active window' });
      return;
    }

    if (code === dockNearest && placement.mode === 'floating') {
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
    restorePanelFocus(canvas, id, focused);
  });

  useEffect(() => {
    const bindings = codes.map((code) => ({ code, shift: true, run: () => run(code) }));
    return installGlobalShortcuts(bindings, (code) => canRun(code));
  }, []);

  return (
    <div role="status">
      {toast !== null && !hidden && (
        <div className="notice workspace-shortcut-toast">{toast.message}</div>
      )}
    </div>
  );
}
