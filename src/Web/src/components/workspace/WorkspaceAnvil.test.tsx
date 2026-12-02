import { act, fireEvent, render, screen } from '@testing-library/react';
import { useLayoutEffect, useState } from 'react';
import { expect, it } from 'vitest';
import { WORKSPACE_ROOT } from '../../state/dockTarget';
import { dockPointer } from '../../test/DockingPointer';
import { INITIAL_FLOATING_RECT } from '../../test/FloatingTestWorkspace';
import { FileIcon } from '../icons/Icons';
import { MovablePanel } from './MovablePanel';
import { WorkspaceCanvas } from './WorkspaceCanvas';
import { useWorkspacePanels, WorkspacePanelProvider } from './WorkspacePanelProvider';

type Panels = NonNullable<ReturnType<typeof useWorkspacePanels>>;

function ReadPanels({ read }: { read: (panels: Panels) => void }) {
  const panels = useWorkspacePanels();
  useLayoutEffect(() => { if (panels !== null) read(panels); }, [panels, read]);
  return null;
}

function testWorkspace() {
  let panels: Panels;
  const read = (value: Panels) => { panels = value; };
  function Fixture() {
    const [anvilEnabled, setAnvilEnabled] = useState(true);
    return (
      <>
        <button type="button" onClick={() => setAnvilEnabled(!anvilEnabled)}>Switch mode</button>
        <WorkspacePanelProvider anvilEnabled={anvilEnabled}>
          <WorkspaceCanvas>
            <ReadPanels read={read} />
            <MovablePanel id="editor" title="Editor" Icon={FileIcon}><input aria-label="Draft" /></MovablePanel>
            <MovablePanel id="terminal" title="Terminal" Icon={FileIcon}><input aria-label="Terminal input" /></MovablePanel>
          </WorkspaceCanvas>
        </WorkspacePanelProvider>
      </>
    );
  }
  const view = render(<Fixture />);
  return { ...view, panels: () => panels };
}

it('returns split and floating panels to native slots, preserves their hosts and cancels the active drag', () => {
  const { container, panels } = testWorkspace();
  const draft = screen.getByRole('textbox', { name: 'Draft' });
  const terminal = screen.getByRole('textbox', { name: 'Terminal input' });
  const draftHost = draft.closest('[data-workspace-panel-content]');
  const terminalHost = terminal.closest('[data-workspace-panel-content]');
  const pointer = dockPointer(container);
  fireEvent.change(draft, { target: { value: 'unsaved' } });

  act(() => panels().dropPanel({
    panelId: 'editor', mode: 'tiled', rect: INITIAL_FLOATING_RECT,
    target: { kind: 'split', anchorId: WORKSPACE_ROOT, side: 'left' },
  }));
  act(() => panels().detachPanel('terminal', INITIAL_FLOATING_RECT));
  expect(draft.closest('.workspace-dock-split')).not.toBeNull();
  const floating = screen.getByRole('region', { name: 'Terminal' });
  expect(floating).toContainElement(terminal);
  pointer.down(floating.querySelector('.floating-window-title')!, 200, 160);
  pointer.move(54, 450);
  expect(pointer.capture).toHaveBeenCalledWith(7);
  expect(container.querySelector('.workspace-dock-overlay')).not.toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Switch mode' }));
  expect(pointer.release).toHaveBeenCalledExactlyOnceWith(7);
  pointer.up(54, 450);
  expect(panels().trees.size).toBe(0);
  expect(container.querySelector('[data-dock-anchor], .workspace-floating-layer')).toBeNull();
  expect(draft).toHaveValue('unsaved');
  expect(draft).toBeVisible();
  expect(terminal).toBeVisible();
  expect(draft.closest('[data-workspace-panel-content]')).toBe(draftHost);
  expect(terminal.closest('[data-workspace-panel-content]')).toBe(terminalHost);
  expect(draft.closest('[data-workspace-slot]')).toHaveAttribute('data-workspace-slot', 'editor');
  expect(terminal.closest('[data-workspace-slot]')).toHaveAttribute('data-workspace-slot', 'terminal');

  fireEvent.click(screen.getByRole('button', { name: 'Switch mode' }));
  expect(screen.getByRole('button', { name: 'Detach Terminal' })).toBeVisible();
  expect(screen.queryByRole('separator', { name: 'Resize docked panels' })).toBeNull();
  expect(screen.getByRole('textbox', { name: 'Draft' })).toBe(draft);
  expect(screen.getByRole('textbox', { name: 'Terminal input' })).toBe(terminal);
});
