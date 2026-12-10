import { getGlobalShortcutAvailability } from './globalShortcuts';
import { WORKSPACE_SHORTCUT_SHIFT } from './workspaceShortcutCodes';

export const LEGACY_SHORTCUT_KEYS = { filterServers: 'k', saveRemoteFile: 's' } as const;

export interface ShortcutLabels {
  visual: string;
  aria: string;
}

function formatShortcut(key: string, isMac: boolean, shift = false): ShortcutLabels {
  return {
    visual: isMac ? `⌘${shift ? '⇧' : ''}${key}` : `Ctrl+${shift ? 'Shift+' : ''}${key}`,
    aria: `${isMac ? 'Meta' : 'Control'}+${shift ? 'Shift+' : ''}${key}`,
  };
}

export function legacyShortcutLabels(
  command: keyof typeof LEGACY_SHORTCUT_KEYS,
  isMac = getGlobalShortcutAvailability().isMac,
): ShortcutLabels {
  return formatShortcut(LEGACY_SHORTCUT_KEYS[command].toUpperCase(), isMac);
}

export function workspaceShortcutLabels(
  code: string | undefined,
  availability = getGlobalShortcutAvailability(),
): ShortcutLabels | undefined {
  if (code === undefined || !availability.isAvailable(code, WORKSPACE_SHORTCUT_SHIFT)) return undefined;
  const key = code.replace(/^(Key|Digit)/, '');
  return formatShortcut(key, availability.isMac, WORKSPACE_SHORTCUT_SHIFT);
}
