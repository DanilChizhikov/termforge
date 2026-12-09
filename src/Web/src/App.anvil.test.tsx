import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';
import { showAppView } from './state/appView';
import { restoreWindowSnapshots } from './state/windowSnapshots';
import { WORKSPACE_SHORTCUT_CODES } from './keyboard/workspaceShortcutCodes';
import { WORKSPACE_ROOT } from './state/dockTarget';
import { restoreDockLayout } from './state/workspaceDockStore';
import { isPanelCollapsed, restoreWorkspaceLayout } from './state/workspaceLayout';
import { originStack } from './state/workspaceDocking';
import { CANVAS_RECT, dockPointer, measureTile } from './test/DockingPointer';

const preferenceKey = 'termforge.anvil';
const connection = { id: 'web', name: 'Web SSH', host: 'web.example', port: 22, username: 'dev' };
const snapshots = [{ id: 'saved', name: 'Operations', layout: { placements: [], trees: [], nextId: 0 } }];

function keyDown(code: string, key: string, shiftKey: boolean): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code, key, ctrlKey: true, shiftKey });
  fireEvent(document.body, event);
  return event;
}

beforeEach(() => {
  localStorage.removeItem(preferenceKey);
  showAppView('workspace');
  restoreWindowSnapshots({ snapshots, activeSnapshotId: 'saved' });
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Win32');
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Chrome/135.0 Safari/537.36');
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/api/connections') return Response.json([connection]);
    if (url === '/api/session') return Response.json({ csrfToken: 'token' });
    if (url.startsWith('/api/files/')) return Response.json({ path: '/', parentPath: null, entries: [] });
    return new Response(null, { status: 404 });
  }));
});

afterEach(() => {
  cleanup();
  showAppView('workspace');
  restoreDockLayout();
  restoreWindowSnapshots({});
  localStorage.removeItem(preferenceKey);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['Try Anvil', 'Keep current layout'])('persists %s across app mounts', (choice) => {
  const { container, unmount } = render(<App />);
  expect(screen.getAllByRole('button', { name: 'Try Anvil' })).toHaveLength(1);
  expect(screen.getAllByRole('separator')).toHaveLength(3);
  expect(screen.getByRole('region', { name: 'Transfers' })).toBeVisible();
  expect(container.querySelector('[data-dock-anchor], [data-dock-tab], .workspace-floating-layer')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: choice }));
  unmount();
  render(<App />);

  expect(screen.queryByRole('button', { name: 'Try Anvil' })).toBeNull();
  const enabled = choice === 'Try Anvil';
  expect(localStorage.getItem(preferenceKey)).toBe(String(enabled));
  expect(screen.queryByRole('button', { name: /Layout: Operations/ }) !== null).toBe(enabled);
  expect(screen.queryByRole('button', { name: 'Detach Servers' }) !== null).toBe(enabled);
});

it('keeps the tiled workspace for an invalid or unsavable preference', () => {
  localStorage.setItem(preferenceKey, 'invalid');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Storage denied'); });
  render(<App />);

  fireEvent.click(screen.getByRole('button', { name: 'Try Anvil' }));
  expect(screen.getByText(/Could not save the Anvil preference/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Keep current layout' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Detach Servers' })).toBeNull();
});

it('switches both ways in settings and disables only Anvil commands', async () => {
  const { container } = render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Try Anvil' }));
  expect(keyDown('KeyE', 'E', true).defaultPrevented).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  const toggle = screen.getByRole('switch', { name: 'Anvil' });
  expect(toggle).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByText('Toggle floating window')).toBeVisible();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(screen.queryByText('Toggle floating window')).toBeNull();
  expect(screen.getByText('Save remote file')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Back to workspace' }));

  const { focusSnapshots, applySnapshots, dockNearest, toggleFloating } = WORKSPACE_SHORTCUT_CODES;
  for (const code of [focusSnapshots, ...applySnapshots, dockNearest, toggleFloating]) {
    expect(keyDown(code, '', true).defaultPrevented).toBe(false);
  }
  const filter = await screen.findByRole('searchbox', { name: 'Filter servers' });
  expect(keyDown('KeyK', 'k', false).defaultPrevented).toBe(true);
  expect(filter).toHaveFocus();
  expect(container.querySelector('[data-dock-anchor], [data-dock-tab], .workspace-floating-layer')).toBeNull();
  expect(screen.queryByRole('button', { name: /Layout: Operations/ })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.click(screen.getByRole('switch', { name: 'Anvil' }));
  fireEvent.click(screen.getByRole('button', { name: 'Back to workspace' }));
  fireEvent.click(screen.getByRole('button', { name: /Layout: Operations/ }));
  expect(screen.getByRole('button', { name: 'Operations' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Detach Servers' })).toBeVisible();
});

it('collapses the native column and restores it after docking back with the icon buttons', async () => {
  localStorage.setItem(preferenceKey, 'true');
  const { container } = render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Collapse Servers' }));
  expect(screen.getByRole('navigation', { name: 'Servers, collapsed' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Expand Servers' }));

  const detach = screen.getByRole('button', { name: 'Detach Servers' });
  expect(detach.textContent).toBe('');
  expect(detach.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  fireEvent.click(detach);

  const floating = container.querySelector<HTMLElement>('[data-floating-panel="servers"]')!;
  const dock = within(floating).getByRole('button', { name: 'Dock' });
  expect(dock.textContent).toBe('');
  expect(dock.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  expect(within(floating).queryByRole('button', { name: 'Collapse Servers' })).toBeNull();
  expect(await within(floating).findByRole('searchbox', { name: 'Filter servers' })).toBeVisible();
  fireEvent.click(dock);

  expect(within(screen.getByRole('region', { name: 'Servers' })).getByRole('button', { name: 'Collapse Servers' })).toBeVisible();
});

it('hides the empty Servers column and its separator until Servers docks back', () => {
  localStorage.setItem(preferenceKey, 'true');
  const { container } = render(<App />);
  const column = container.querySelector('#app-layout > #servers');
  const separator = container.querySelector('#app-layout > [role="separator"]');

  fireEvent.click(screen.getByRole('button', { name: 'Detach Servers' }));
  expect(column).not.toBeVisible();
  expect(separator).not.toBeVisible();
  expect(screen.getByRole('tab', { name: 'Terminals & files' })).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Dock' }));
  expect(column).toBeVisible();
  expect(separator).toBeVisible();
});

it('keeps the original Servers column visible until its last docked panel leaves', () => {
  localStorage.setItem(preferenceKey, 'true');
  restoreDockLayout({
    nextId: 1,
    placements: [
      { id: 'servers', originSlotId: 'servers', placement: { mode: 'tiled', slotId: 'servers' } },
      { id: 'local-files', originSlotId: 'local-files', placement: { mode: 'tiled', slotId: 'dock-slot-1' } },
    ],
    trees: [{ originId: 'servers', root: { ...originStack('servers'), tabs: [{ panelId: 'local-files', slotId: 'dock-slot-1' }] } }],
  });
  const { container } = render(<App persistWorkspace />);
  const column = container.querySelector<HTMLElement>('#app-layout > #servers')!;

  fireEvent.click(screen.getByRole('button', { name: 'Detach Servers' }));
  expect(within(column).getByRole('button', { name: 'Detach Local' })).toBeVisible();

  fireEvent.click(within(column).getByRole('button', { name: 'Detach Local' }));
  expect(column).not.toBeVisible();
});

it.each(['left', 'right'])('collapses the Servers column docked on the %s and opens it with the search shortcut', async (side) => {
  localStorage.setItem(preferenceKey, 'true');
  const { container } = render(<App />);
  const pointer = dockPointer(container);
  await screen.findByRole('searchbox', { name: 'Filter servers' });
  fireEvent.click(screen.getByRole('button', { name: 'Detach Servers' }));
  const title = container.querySelector('[data-floating-panel="servers"] .floating-window-title')!;
  const edge = side === 'left' ? CANVAS_RECT.x + 4 : CANVAS_RECT.x + CANVAS_RECT.width - 4;
  pointer.down(title, 200, 160);
  pointer.move(edge, 450);
  pointer.up(edge, 450);

  fireEvent.click(screen.getByRole('button', { name: 'Collapse Servers' }));
  const rail = screen.getByRole('navigation', { name: 'Servers, collapsed' });
  expect(rail.closest('[data-dock-active="servers"]')).toHaveAttribute('data-dock-collapsed');
  expect(isPanelCollapsed('servers')).toBe(true);
  expect(screen.getByRole('button', { name: 'Expand Servers' })).toHaveAttribute('aria-expanded', 'false');

  expect(keyDown('KeyK', 'k', false).defaultPrevented).toBe(true);
  expect(screen.getByRole('searchbox', { name: 'Filter servers' })).toHaveFocus();
  expect(isPanelCollapsed('servers')).toBe(false);
});

it('uses the stored collapsed state in a restored edge column', () => {
  localStorage.setItem(preferenceKey, 'true');
  restoreWorkspaceLayout([], ['servers']);
  restoreDockLayout({
    nextId: 1,
    placements: [{ id: 'servers', originSlotId: 'servers', placement: { mode: 'tiled', slotId: 'dock-slot-1' } }],
    trees: [{ originId: WORKSPACE_ROOT, root: {
      kind: 'split', id: 'dock-split-1', orientation: 'horizontal', firstSize: 65,
      first: originStack(WORKSPACE_ROOT),
      second: { kind: 'stack', id: 'dock-stack-1', origin: false, tabs: [{ panelId: 'servers', slotId: 'dock-slot-1' }], selected: 'servers' },
    } }],
  });
  render(<App persistWorkspace />);

  expect(screen.getByRole('navigation', { name: 'Servers, collapsed' }).closest('#dock-split-1-second')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Expand Servers' }));
  expect(screen.getByRole('button', { name: 'Collapse Servers' })).toHaveAttribute('aria-expanded', 'true');
});

it('keeps Servers expanded when docked in a shared tab stack', async () => {
  localStorage.setItem(preferenceKey, 'true');
  const { container } = render(<App />);
  const pointer = dockPointer(container);
  await screen.findByRole('searchbox', { name: 'Filter servers' });
  const local = measureTile(container, 'local-files', { x: 500, y: 250, width: 400, height: 400 });
  fireEvent.click(screen.getByRole('button', { name: 'Detach Servers' }));
  const title = container.querySelector('[data-floating-panel="servers"] .floating-window-title')!;
  pointer.down(title, 200, 160);
  pointer.move(700, 270);
  pointer.up(700, 270);

  expect(within(local).getByRole('tab', { name: 'Servers' })).toHaveAttribute('aria-selected', 'true');
  expect(within(local).getByRole('searchbox', { name: 'Filter servers' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Collapse Servers' })).toBeNull();
});
