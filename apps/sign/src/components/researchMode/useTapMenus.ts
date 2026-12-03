import { useEffect } from 'react';

// Not [role="button"]: Sign's whole paragraph is one
const CONTROLS = 'a, button, input, textarea, select, summary, label, [data-hint-tap], [data-menu]';

/** Where nothing can hover, a tap on a sentence shows its menu, and a second tap hides it. */
export function useTapMenus(): void {
  useEffect(() => {
    const onClick = (event: MouseEvent): void => {
      if (!window.matchMedia?.('(hover: none)').matches) return;
      if (!(event.target instanceof Element) || event.target.closest(CONTROLS)) return;
      const sentence = event.target.closest('[data-sentence]');
      if (!sentence) return;
      const wasShown = sentence.hasAttribute('data-tapped');
      document.querySelectorAll('[data-tapped]').forEach((each) => each.removeAttribute('data-tapped'));
      if (!wasShown) sentence.setAttribute('data-tapped', '');
    };
    document.addEventListener('click', onClick);

    return () => document.removeEventListener('click', onClick);
  }, []);
}
