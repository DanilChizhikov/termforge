import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setWindowSnapshotMenuOpen } from '../../state/windowSnapshotActions';
import { restoreWindowSnapshots } from '../../state/windowSnapshots';
import { CANVAS_RECT, measure, measureTile } from '../../test/DockingPointer';
import { renderInWorkspace } from '../../test/FloatingTestWorkspace';
import { FileIcon } from '../icons/Icons';
import { KeyboardShortcutsSection } from '../settings/KeyboardShortcutsSection';
import { WindowSnapshotControls } from '../WindowSnapshotControls';
import { MovablePanel } from './MovablePanel';

const snapshots = ['Default', 'Active', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'].map((name) => ({
  id: name.toLowerCase(), name, layout: { placements: [], trees: [], nextId: 0 },
}));

function workspace(anvilEnabled = true) {
  const view = renderInWorkspace(
    <>
      <KeyboardShortcutsSection anvilEnabled={anvilEnabled} />
      <WindowSnapshotControls visible />
      <MovablePanel id="terminal" title="Terminal" Icon={FileIcon}>Terminal content</MovablePanel>
      <MovablePanel id="editor" title="Editor" Icon={FileIcon}>Editor content</MovablePanel>
    </>,
  );
  const canvas = view.container.querySelector<HTMLDivElement>('.workspace-canvas')!;
  measure(canvas, CANVAS_RECT);
  measureTile(view.container, 'editor', { x: 350, y: 290, width: 390, height: 350 });
  return view;
}

const reference = (title: string) => screen.getByText(title, { selector: 'dt' }).nextElementSibling;

beforeEach(() => {
  restoreWindowSnapshots({ snapshots, activeSnapshotId: 'active' });
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Win32');
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Chrome/135.0 Safari/537.36');
});

afterEach(() => {
  restoreWindowSnapshots({});
  vi.restoreAllMocks();
  setWindowSnapshotMenuOpen(false);
});

describe('workspace shortcut reference', () => {
  it.each([
    { platform: 'MacIntel', userAgent: 'Chrome/135.0 Safari/537.36', mod: '⌘', shift: '⇧', aria: 'Meta', reserved: [] },
    { platform: 'Win32', userAgent: 'Chrome/135.0 Safari/537.36 Edg/135.0', mod: 'Ctrl+', shift: 'Shift+', aria: 'Control', reserved: ['E', 'K', 'L'] },
    { platform: 'Linux x86_64', userAgent: 'Firefox/140.0', mod: 'Ctrl+', shift: 'Shift+', aria: 'Control', reserved: ['E', 'K'] },
    { platform: 'MacIntel', userAgent: 'Version/18.0 Safari/605.1.15', mod: '⌘', shift: '⇧', aria: 'Meta', reserved: ['L'] },
  ])('matches menu shortcuts and reserved combinations on $platform $userAgent', ({ platform, userAgent, mod, shift, aria, reserved }) => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
    const { detach } = workspace();
    const layout = screen.getByRole('button', { name: 'Layout: Active' });
    fireEvent.click(layout);
    expect(reference('Filter servers')).toHaveTextContent(mod + 'K');
    expect(reference('Save remote file')).toHaveTextContent(mod + 'S');
    expect(reference('Focus Layout')).toHaveTextContent(reserved.includes('E') ? 'Reserved by browser or OS' : mod + shift + 'E');
    if (reserved.includes('E')) expect(layout).not.toHaveAttribute('aria-keyshortcuts');
    else expect(layout).toHaveAttribute('aria-keyshortcuts', aria + '+Shift+E');

    for (const [index, snapshot] of snapshots.entries()) {
      const number = String(index + 1);
      const menuAction = screen.getByRole('button', { name: snapshot.name });
      if (platform === 'MacIntel' && index >= 2 && index <= 5) {
        expect(menuAction.querySelector('kbd')).toBeNull();
        expect(menuAction).not.toHaveAttribute('aria-keyshortcuts');
        expect(reference(`Apply layout “${snapshot.name}”`)).toHaveTextContent('Reserved by browser or OS');
      } else {
        expect(menuAction.querySelector('kbd')).toHaveTextContent(mod + shift + number);
        expect(menuAction).toHaveAttribute('aria-keyshortcuts', aria + '+Shift+' + number);
        expect(reference(`Apply layout “${snapshot.name}”`)).toHaveTextContent(mod + shift + number);
      }
      if (snapshot.id === 'active') expect(menuAction).toHaveAttribute('aria-current', 'true');
      else expect(menuAction).not.toHaveAttribute('aria-current');
    }

    detach('terminal');
    const floating = within(screen.getByRole('region', { name: 'Terminal' }));
    expect(floating.getByRole('button', { name: 'Dock' })).not.toHaveAttribute('aria-keyshortcuts');
    fireEvent.click(floating.getByRole('button', { name: 'Floating window actions' }));
    for (const [key, menuTitle, referenceTitle] of [
      ['K', 'Dock to nearest zone', 'Dock to nearest zone'],
      ['L', 'Return to tiled layout', 'Toggle floating window'],
    ] as const) {
      const menuAction = floating.getByRole('button', { name: menuTitle });
      if (reserved.includes(key)) {
        expect(menuAction.querySelector('kbd')).toBeNull();
        expect(menuAction).not.toHaveAttribute('aria-keyshortcuts');
        expect(reference(referenceTitle)).toHaveTextContent('Reserved by browser or OS');
      } else {
        expect(menuAction.querySelector('kbd')).toHaveTextContent(mod + shift + key);
        expect(menuAction).toHaveAttribute('aria-keyshortcuts', aria + '+Shift+' + key);
        expect(reference(referenceTitle)).toHaveTextContent(mod + shift + key);
      }
    }
  });

  it('supports keyboard and context menu access and distinguishes returning from nearest docking', async () => {
    const user = userEvent.setup();
    const { container, panels } = workspace();
    const detach = () => act(() => panels().detachPanel('terminal', { x: 200, y: 130, width: 400, height: 290 }));
    const floating = () => within(screen.getByRole('region', { name: 'Terminal' }));

    detach();
    let trigger = floating().getByRole('button', { name: 'Floating window actions' });
    trigger.focus();
    await user.keyboard('{Enter}');
    await user.tab();
    expect(floating().getByRole('button', { name: 'Dock to nearest zone' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.keyboard('{Enter}');
    await user.tab();
    await user.tab();
    expect(floating().getByRole('button', { name: 'Return to tiled layout' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(panels().placements.get('terminal')).toEqual({ mode: 'tiled', slotId: 'terminal' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Detach Terminal' })).toHaveFocus());

    detach();
    trigger = floating().getByRole('button', { name: 'Floating window actions' });
    fireEvent.contextMenu(container.querySelector('[data-floating-panel="terminal"] header')!);
    expect(trigger).toHaveFocus();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(panels().placements.get('terminal')).toMatchObject({ mode: 'tiled', slotId: expect.stringMatching(/^dock-slot-/) });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Terminal' })).toHaveFocus());
  });

  it('leaves the legacy shortcuts in the reference when Anvil entries are disabled', () => {
    workspace(false);
    const shortcuts = within(screen.getByRole('region', { name: 'Keyboard Shortcuts' }));
    expect(shortcuts.getByText('Filter servers')).toBeVisible();
    expect(shortcuts.getByText('Save remote file')).toBeVisible();
    expect(shortcuts.queryAllByText('Reserved by browser or OS')).toHaveLength(0);
    expect(shortcuts.queryByText('Focus Layout')).not.toBeInTheDocument();
    expect(shortcuts.queryByText('Dock to nearest zone')).not.toBeInTheDocument();
    expect(shortcuts.queryByText('Toggle floating window')).not.toBeInTheDocument();
  });
});
