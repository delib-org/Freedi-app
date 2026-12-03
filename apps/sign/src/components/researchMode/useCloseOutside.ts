import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

const DIALOG = '[role="dialog"], [role="alertdialog"], [data-hint-bubble]';

/**
 * While open, a press anywhere outside the sentence closes what it opened. Not
 * while a form is open in it: what somebody is writing stays in front of them.
 */
export function useCloseOutside(inside: RefObject<HTMLElement>, isOpen: boolean, place: object, close: () => void): void {
  const latest = useRef({ place, close });
  latest.current = { place, close };

  useEffect(() => {
    if (!isOpen) return;
    let timer: number | undefined;
    const onClick = (event: MouseEvent): void => {
      const sentence = inside.current?.closest('[data-sentence]') ?? inside.current;
      const path = event.composedPath();
      if (!sentence || path.includes(sentence) || sentence.querySelector('form')) return;
      if (path.some((each) => each instanceof Element && each.matches(DIALOG))) return;
      const before = latest.current.place;
      // What was pressed may itself have moved the reader; then that decides
      timer = window.setTimeout(() => {
        if (latest.current.place === before) latest.current.close();
      }, 0);
    };
    // Capturing, so the press that opened it is not also the one that closes it
    document.addEventListener('click', onClick, true);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', onClick, true);
    };
  }, [inside, isOpen]);
}
