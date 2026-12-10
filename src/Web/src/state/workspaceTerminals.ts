import type { WorkspaceTerminalTab } from '../api/workspace';
import { restoredTerminalTab, type TerminalTab } from './terminalTabs';

export interface RestoredTerminals {
  tabs: TerminalTab[];
  activeKey: string | null;
}

export interface TerminalTabsSnapshot {
  tabs: readonly WorkspaceTerminalTab[];
  activeKey: string | null;
}

const NOTHING_RESTORED: RestoredTerminals = { tabs: [], activeKey: null };

let replaceMountedTabs: ((next: RestoredTerminals) => void) | null = null;

let restored: RestoredTerminals = NOTHING_RESTORED;
let snapshot: TerminalTabsSnapshot = { tabs: [], activeKey: null };
let listeners: Array<() => void> = [];

function sameSnapshot(left: TerminalTabsSnapshot, right: TerminalTabsSnapshot): boolean {
  return (
    left.activeKey === right.activeKey &&
    left.tabs.length === right.tabs.length &&
    left.tabs.every((tab, index) => {
      const other = right.tabs[index];
      return (
        other !== undefined &&
        tab.key === other.key &&
        tab.connectionId === other.connectionId &&
        tab.connectionName === other.connectionName
      );
    })
  );
}

export function restoreTerminalTabs(tabs: readonly WorkspaceTerminalTab[], activeKey: string | null): void {
  const restoredTabs = tabs.map((tab) => restoredTerminalTab(tab.key, tab.connectionId, tab.connectionName));
  restored = { tabs: restoredTabs, activeKey: restoredTabs.some((tab) => tab.key === activeKey) ? activeKey : null };
}

export function registerTerminalReplacement(replace: (next: RestoredTerminals) => void): () => void {
  replaceMountedTabs = replace;
  return () => {
    if (replaceMountedTabs === replace) replaceMountedTabs = null;
  };
}

export function replaceTerminalTabs(tabs: readonly WorkspaceTerminalTab[], activeKey: string | null): void {
  restoreTerminalTabs(tabs, activeKey);
  const next = restored;
  if (replaceMountedTabs !== null) {
    replaceMountedTabs(next);
    markRestoredTerminalsUsed();
  }
  publishTerminalTabs({ tabs, activeKey: next.activeKey ?? tabs[0]?.key ?? null });
}

export function getRestoredTerminals(): RestoredTerminals {
  return restored;
}

export function markRestoredTerminalsUsed(): void {
  restored = NOTHING_RESTORED;
}

export function subscribeTerminalTabs(listener: () => void): () => void {
  listeners = [...listeners, listener];
  return () => {
    listeners = listeners.filter((item) => item !== listener);
  };
}

export function getTerminalTabsSnapshot(): TerminalTabsSnapshot {
  return snapshot;
}

export function publishTerminalTabs(next: TerminalTabsSnapshot): void {
  if (sameSnapshot(snapshot, next)) {
    return;
  }
  snapshot = next;
  listeners.forEach((listener) => listener());
}

export function resetWorkspaceTerminals(): void {
  restored = NOTHING_RESTORED;
  snapshot = { tabs: [], activeKey: null };
}
