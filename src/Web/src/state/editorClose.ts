import { useSyncExternalStore } from 'react';
import { clearEditorDraft } from './editorDrafts';
import { closeEditorFile, getEditorFiles } from './editorFiles';

interface PendingReplacement {
  keys: readonly string[];
  decide: (confirmed: boolean) => void;
}

let pendingReplacement: PendingReplacement | null = null;
let pendingKey: string | null = null;
let listeners: Array<() => void> = [];

function subscribe(listener: () => void): () => void {
  listeners = [...listeners, listener];
  return () => {
    listeners = listeners.filter((item) => item !== listener);
  };
}

function getSnapshot(): string | null {
  return pendingKey;
}

function setPending(key: string | null): void {
  pendingKey = key;
  listeners.forEach((listener) => listener());
}

export function discardAndCloseEditorFile(key: string): void {
  clearEditorDraft(key);
  closeEditorFile(key);
  if (pendingKey === key) {
    setPending(null);
  }
}

export function requestEditorFileClose(key: string): void {
  if (pendingReplacement !== null) return;
  const file = getEditorFiles().files.find((item) => item.key === key);
  if (file === undefined) {
    return;
  }
  if (file.dirty) {
    setPending(key);
    return;
  }
  discardAndCloseEditorFile(key);
}

export function confirmEditorReplacement(keys: readonly string[]): Promise<boolean> {
  if (pendingReplacement !== null || pendingKey !== null) return Promise.resolve(false);
  return new Promise((decide) => {
    pendingReplacement = { keys, decide };
    listeners.forEach((listener) => listener());
  });
}

export function finishEditorReplacement(confirmed: boolean): void {
  const pending = pendingReplacement;
  pendingReplacement = null;
  pending?.decide(confirmed);
  listeners.forEach((listener) => listener());
}

function getPendingReplacement() {
  return pendingReplacement;
}

export function usePendingEditorReplacement(): readonly string[] | null {
  return useSyncExternalStore(subscribe, getPendingReplacement, getPendingReplacement)?.keys ?? null;
}

export function cancelEditorFileClose(): void {
  setPending(null);
}

export function usePendingEditorClose(): string | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
