import { allowsInstallPrompt } from '../installPrompt';

describe('allowsInstallPrompt', () => {
  it('allows the install prompt on admin pages', () => {
    expect(allowsInstallPrompt('/admin')).toBe(true);
    expect(allowsInstallPrompt('/admin/surveys/abc')).toBe(true);
  });

  it('blocks it on every participant page', () => {
    for (const path of ['/', '/s/abc', '/s/abc/q/1', '/q/xyz', '/q-results/xyz', '/my-suggestions', '/login']) {
      expect(allowsInstallPrompt(path)).toBe(false);
    }
  });

  it('does not mistake a look-alike path for an admin page', () => {
    expect(allowsInstallPrompt('/administrator')).toBe(false);
  });
});
