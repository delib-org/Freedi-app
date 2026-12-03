import { useEffect } from 'react';

// Not [role="button"]: Sign's whole paragraph is one
const CONTROLS = 'a, button, input, textarea, select, summary, label, [data-hint-tap], [data-menu]';

/** A click or tap on a sentence keeps its menu open; a second one, or one elsewhere, lets it close. */
export function useTapMenus(): void {
  useEffect(() => {
    const onClick = (event: MouseEvent): void => {
      if (!(event.target instanceof Element)) return;
      const sentence = event.target.closest('[data-sentence]');
      // A control of the sentence whose menu is open
      const tapped = document.querySelector('[data-tapped]');
      if (event.target.closest(CONTROLS) && (!tapped || tapped.contains(event.target))) return;
      if (!event.target.isConnected) return;
      const wasShown = sentence?.hasAttribute('data-tapped');
      document.querySelectorAll('[data-tapped]').forEach((each) => each.removeAttribute('data-tapped'));
      if (sentence && !wasShown && !event.target.closest(CONTROLS)) sentence.setAttribute('data-tapped', '');
    };
    document.addEventListener('click', onClick);

    return () => document.removeEventListener('click', onClick);
  }, []);
}
