import { useState, useSyncExternalStore } from 'react';

let open = true;
const listeners = new Set<() => void>();

export function subscribeCommandHistoryOpen(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getCommandHistoryOpen(): boolean {
  return open;
}

export function setCommandHistoryOpen(next: boolean): void {
  if (open === next) return;
  open = next;
  listeners.forEach((listener) => listener());
}

export function useCommandHistoryOpen(persist: boolean) {
  const [localOpen, setLocalOpen] = useState(true);
  const persistedOpen = useSyncExternalStore(subscribeCommandHistoryOpen, getCommandHistoryOpen, getCommandHistoryOpen);
  return persist ? [persistedOpen, setCommandHistoryOpen] as const : [localOpen, setLocalOpen] as const;
}
