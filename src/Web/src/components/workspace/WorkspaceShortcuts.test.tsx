import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyWindowSnapshot, restoreLiveWindowLayout } from '../../state/applyWindowSnapshot';
import { restoreWindowSnapshots } from '../../state/windowSnapshots';
import { CANVAS_RECT, measure, measureTile } from '../../test/DockingPointer';
import { renderInWorkspace } from '../../test/FloatingTestWorkspace';
import { FileIcon } from '../icons/Icons';
import { WindowSnapshotControls } from '../WindowSnapshotControls';
import { MovablePanel } from './MovablePanel';
import { WorkspaceShortcuts } from './WorkspaceShortcuts';

vi.mock('../../state/applyWindowSnapshot');

const layout = { placements: [], trees: [], nextId: 0 };
const rows = ['Default', 'Alpha', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf'].map((name) => ({
  id: name.toLowerCase(), name, layout,
}));
const applied = { previousLiveLayout: layout, previousActiveSnapshotId: 'default', skippedPanelCount: 0 };

function press(code: string, modifiers: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    bubbles: true, cancelable: true, code, ctrlKey: true, shiftKey: true, ...modifiers,
  });
  fireEvent(document.activeElement ?? document.body, event);
  return event;
}

function workspace() {
  const view = renderInWorkspace(
    <>
      <WindowSnapshotControls visible />
      <MovablePanel id="terminal" title="Terminal" Icon={FileIcon}>
        <div className="xterm"><textarea aria-label="Terminal input" /></div>
      </MovablePanel>
      <MovablePanel id="editor" title="Editor" Icon={FileIcon}>
        <div className="monaco-editor"><textarea aria-label="Editor input" /></div>
      </MovablePanel>
      <WorkspaceShortcuts />
    </>,
  );
  const canvas = view.container.querySelector<HTMLDivElement>('.workspace-canvas')!;
  measure(canvas, CANVAS_RECT);
  return { ...view, canvas };
}

beforeEach(() => {
  vi.mocked(applyWindowSnapshot).mockResolvedValue(applied);
  vi.mocked(restoreLiveWindowLayout).mockResolvedValue(applied);
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Win32');
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Chrome/135.0 Safari/537.36');
  restoreWindowSnapshots({ snapshots: rows, activeSnapshotId: 'default' });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('workspace shortcuts', () => {
  it('focuses Layout from xterm on a non-Latin keyboard and applies the visible rows with Undo', async () => {
    workspace();
    const terminal = screen.getByRole('textbox', { name: 'Terminal input' });
    const localKeyDown = vi.fn();
    terminal.addEventListener('keydown', localKeyDown);
    terminal.focus();
    const layoutTrigger = screen.getByRole('button', { name: 'Layout: Default' });

    expect(press('KeyE', { key: 'у' }).defaultPrevented).toBe(true);
    expect(layoutTrigger).toHaveFocus();
    expect(layoutTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(localKeyDown).not.toHaveBeenCalled();

    fireEvent.click(layoutTrigger);
    expect(screen.getByRole('region', { name: 'Layout snapshots' })).toBeVisible();
    expect(press('Digit2', { key: '@' }).defaultPrevented).toBe(true);
    expect(screen.queryByRole('region', { name: 'Layout snapshots' })).toBeNull();
    expect(await screen.findByText('Applied Alpha.')).toBeVisible();
    expect(applyWindowSnapshot).toHaveBeenCalledExactlyOnceWith('alpha');

    expect(press('Digit9').defaultPrevented).toBe(false);
    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(press('KeyK').defaultPrevented).toBe(true);
    expect(screen.getByText('No active floating window')).toBeVisible();
    fireEvent.click(undo);
    await waitFor(() => expect(restoreLiveWindowLayout).toHaveBeenCalledExactlyOnceWith(layout, 'default'));
    expect(screen.getByText('No active floating window')).toBeVisible();
  });

  it('keeps macOS screenshot slots reserved without shifting the later row indices', async () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    workspace();
    const mod = { ctrlKey: false, metaKey: true };
    for (const code of ['Digit3', 'Digit4', 'Digit5', 'Digit6']) {
      expect(press(code, mod).defaultPrevented).toBe(false);
    }
    expect(applyWindowSnapshot).not.toHaveBeenCalled();
    expect(press('Digit7', mod).defaultPrevented).toBe(true);
    expect(await screen.findByText('Applied Golf.')).toBeVisible();
    expect(applyWindowSnapshot).toHaveBeenCalledExactlyOnceWith('golf');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull());
  });

  it('toggles the focused Monaco panel both ways and does not rerun on repeat', async () => {
    const { panels } = workspace();
    const editor = screen.getByRole('textbox', { name: 'Editor input' });
    editor.focus();
    expect(press('KeyL').defaultPrevented).toBe(true);
    const floating = screen.getByRole('region', { name: 'Editor' });
    expect(panels().placements.get('editor')?.mode).toBe('floating');
    expect(within(floating).getByRole('textbox')).toBe(editor);
    await waitFor(() => expect(editor).toHaveFocus());
    expect(press('KeyL', { repeat: true }).defaultPrevented).toBe(true);
    expect(panels().placements.get('editor')?.mode).toBe('floating');
    expect(press('KeyL').defaultPrevented).toBe(true);
    expect(panels().placements.get('editor')).toEqual({ mode: 'tiled', slotId: 'editor' });
    expect(screen.queryByText('No active window')).toBeNull();
  });

  it('docks a floating terminal into the nearby visible tab strip in a scrolled canvas', () => {
    const { canvas, container, panels } = workspace();
    canvas.scrollLeft = 100;
    canvas.scrollTop = 80;
    measureTile(container, 'editor', { x: 350, y: 290, width: 390, height: 350 });
    act(() => panels().detachPanel('terminal', { x: 300, y: 210, width: 400, height: 290 }));
    const terminal = screen.getByRole('textbox', { name: 'Terminal input' });
    terminal.focus();

    expect(press('KeyK').defaultPrevented).toBe(true);
    expect(panels().placements.get('terminal')).toMatchObject({ mode: 'tiled', slotId: expect.stringMatching(/^dock-slot-/) });
    expect(within(screen.getByRole('tablist', { name: 'Docked panels' })).getByRole('tab', { name: 'Terminal' }))
      .toHaveAttribute('aria-selected', 'true');
  });

  it('leaves browser shortcuts and commands behind a modal or hidden workspace untouched', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Chrome/135.0 Safari/537.36 Edg/135.0');
    const { canvas } = workspace();
    expect(press('KeyE').defaultPrevented).toBe(false);
    expect(press('KeyK').defaultPrevented).toBe(false);
    expect(press('KeyL').defaultPrevented).toBe(false);
    expect(press('Digit1', { isComposing: true }).defaultPrevented).toBe(false);
    expect(press('Digit1', { modifierAltGraph: true }).defaultPrevented).toBe(false);
    expect(press('Digit1', { altKey: true }).defaultPrevented).toBe(false);

    const modal = document.createElement('dialog');
    modal.open = true;
    document.body.appendChild(modal);
    try {
      expect(press('Digit1').defaultPrevented).toBe(false);
    } finally {
      modal.remove();
    }
    canvas.hidden = true;
    expect(press('Digit1').defaultPrevented).toBe(false);
    expect(applyWindowSnapshot).not.toHaveBeenCalled();
  });

  it('shows the toggle toast only without an active panel and clears it after a short delay', () => {
    vi.useFakeTimers();
    workspace();
    expect(press('KeyL').defaultPrevented).toBe(true);
    expect(screen.getByText('No active window')).toBeVisible();
    act(() => vi.advanceTimersByTime(3_000));
    expect(screen.queryByText('No active window')).toBeNull();
  });
});
