import { useEffect, useEffectEvent, useState } from 'react';
import { installGlobalShortcuts } from '../../keyboard/globalShortcuts';
import { WORKSPACE_SHORTCUT_CODES, WORKSPACE_SHORTCUT_SHIFT } from '../../keyboard/workspaceShortcutCodes';
import { applySnapshot, useWindowSnapshotActions } from '../../state/windowSnapshotActions';
import { getWindowSnapshots } from '../../state/windowSnapshots';
import { focusWindowSnapshotControls } from '../WindowSnapshotControls';
import { isModalOpen, runWorkspacePanelCommand } from './workspacePanelCommands';
import { useWorkspacePanels } from './WorkspacePanelProvider';

const { focusSnapshots, applySnapshots, dockNearest, toggleFloating } = WORKSPACE_SHORTCUT_CODES;
const codes: readonly string[] = [focusSnapshots, ...applySnapshots, dockNearest, toggleFloating];
const snapshotCodes: readonly string[] = applySnapshots;
const PANEL_MARKERS = '[data-workspace-panel-content], [data-floating-panel], [data-dock-tab], [data-dock-active]';

function focusedPanelId(focused: HTMLElement): string | undefined {
  const marker = focused.closest<HTMLElement>(PANEL_MARKERS);
  if (marker === null || marker.closest('[hidden]') !== null || marker.getAttribute('aria-selected') === 'false') return;
  const { workspacePanelContent, floatingPanel, dockTab, dockActive } = marker.dataset;
  return workspacePanelContent ?? floatingPanel ?? dockTab ?? dockActive;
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
    if (panels?.anvilEnabled !== true || canvas == null || canvas.hidden || isModalOpen()) return false;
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

    const action = code === dockNearest ? 'dockNearest' : 'toggleFloating';
    runWorkspacePanelCommand(panels, canvas, { id, action });
  });

  useEffect(() => {
    const bindings = codes.map((code) => ({ code, shift: WORKSPACE_SHORTCUT_SHIFT, run: () => run(code) }));
    return installGlobalShortcuts(bindings, (code) => canRun(code));
  }, []);

  return (
    <div role="status">
      {toast !== null && !hidden && panels?.anvilEnabled === true && (
        <div className="notice workspace-shortcut-toast">{toast.message}</div>
      )}
    </div>
  );
}
