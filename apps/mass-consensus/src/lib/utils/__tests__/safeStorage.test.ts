/**
 * @jest-environment jsdom
 */

import { readStorage, removeStorage, writeStorage } from '../safeStorage';

function blockStorage(): jest.SpyInstance {
  return jest.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('Access is denied for this document.', 'SecurityError');
  });
}

describe('safeStorage', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    removeStorage('key');
  });

  it('reads, writes and removes through localStorage when it works', () => {
    writeStorage('key', 'value');
    expect(window.localStorage.getItem('key')).toBe('value');
    expect(readStorage('key')).toBe('value');

    removeStorage('key');
    expect(readStorage('key')).toBeNull();
  });

  it('keeps values in memory when the browser blocks storage', () => {
    blockStorage();

    expect(readStorage('key')).toBeNull();
    writeStorage('key', 'value');
    expect(readStorage('key')).toBe('value');
    removeStorage('key');
    expect(readStorage('key')).toBeNull();
  });
});
