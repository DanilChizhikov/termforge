import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'termforge.anvil';
const listeners = new Set<() => void>();

export function getAnvilPreference(): boolean | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch {
    return null;
  }
  return null;
}

export function setAnvilPreference(enabled: boolean): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(enabled));
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

function subscribe(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useAnvilPreference(): boolean | null {
  return useSyncExternalStore(subscribe, getAnvilPreference, getAnvilPreference);
}
