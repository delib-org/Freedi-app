/**
 * Browser storage that never throws.
 *
 * When a browser blocks cookies and site data, even touching
 * `window.localStorage` raises a SecurityError. Values are then kept in memory,
 * so they last until the page is closed or reloaded.
 */
const memoryFallback = new Map<string, string>();

export function readStorage(key: string): string | null {
  try {
    const stored = localStorage.getItem(key);
    if (stored !== null) return stored;
  } catch {
    // Storage blocked: use the in-memory copy
  }

  return memoryFallback.get(key) ?? null;
}

export function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    memoryFallback.delete(key);
  } catch {
    // Storage blocked or full
    memoryFallback.set(key, value);
  }
}

export function removeStorage(key: string): void {
  memoryFallback.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage blocked: nothing was stored there
  }
}
