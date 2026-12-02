import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';
import { showAppView } from './state/appView';
import { restoreWindowSnapshots } from './state/windowSnapshots';
import { WORKSPACE_SHORTCUT_CODES } from './keyboard/workspaceShortcutCodes';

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
