'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTapMenus } from './useTapMenus';
import styles from './ResearchMode.module.scss';

const SHOW_AFTER_MS = 250;
/** Time to move from the icon to its popup. */
const HIDE_AFTER_MS = 150;
const LONG_PRESS_MS = 450;
const GAP = 8;

interface Shown {
  anchor: HTMLElement;
  name: string;
  more?: string;
}

function anchorOf(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>('[data-hint]') : null;
}

/**
 * One popup for every icon that carries a hint: on hover, on keyboard focus,
 * and on a long press. An icon that does nothing else also opens on a tap.
 */
export default function HintLayer() {
  useTapMenus();
  const [shown, setShown] = useState<Shown | null>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const timer = useRef<number>();
  const isPressed = useRef(false);

  const later = useCallback((run: () => void, delay: number): void => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(run, delay);
  }, []);
  const show = useCallback((anchor: HTMLElement): void => {
    const { hint, hintMore } = anchor.dataset;
    if (hint && anchor.isConnected) setShown({ anchor, name: hint, more: hintMore });
  }, []);

  useEffect(() => {
    const over = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') return;
      const anchor = anchorOf(event.target);
      if (anchor) later(() => show(anchor), SHOW_AFTER_MS);
      else if (bubble.current?.contains(event.target as Node)) window.clearTimeout(timer.current);
      else later(() => setShown(null), HIDE_AFTER_MS);
    };
    const down = (event: PointerEvent): void => {
      isPressed.current = false;
      const anchor = anchorOf(event.target);
      if (event.pointerType !== 'touch' || !anchor) {
        later(() => setShown(null), 0);

        return;
      }
      later(() => {
        isPressed.current = true;
        show(anchor);
      }, LONG_PRESS_MS);
    };
    const up = (event: PointerEvent): void => {
      if (event.pointerType === 'touch' && !isPressed.current) window.clearTimeout(timer.current);
    };
    const click = (event: MouseEvent): void => {
      const anchor = anchorOf(event.target);
      // The press asked what it is, not to do it
      if (isPressed.current && anchor) {
        event.preventDefault();
        event.stopPropagation();
      } else if (anchor?.dataset.hintTap !== undefined) show(anchor);
      isPressed.current = false;
    };
    const focus = (event: FocusEvent): void => {
      const anchor = anchorOf(event.target);
      if (anchor?.matches(':focus-visible')) later(() => show(anchor), 0);
    };
    const blur = (): void => later(() => setShown(null), HIDE_AFTER_MS);
    const scroll = (): void => {
      window.clearTimeout(timer.current);
      setShown(null);
    };
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointerup', up);
    document.addEventListener('click', click, true);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', blur);
    window.addEventListener('scroll', scroll, true);

    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('click', click, true);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', blur);
      window.removeEventListener('scroll', scroll, true);
    };
  }, [later, show]);

  useEffect(() => {
    if (!shown) return;
    const close = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      // Only the popup closes, not what is under it
      event.stopPropagation();
      setShown(null);
    };
    document.addEventListener('keydown', close, true);

    return () => document.removeEventListener('keydown', close, true);
  }, [shown]);

  useLayoutEffect(() => {
    if (!shown || !bubble.current) {
      setPlace(null);

      return;
    }
    const from = shown.anchor.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = bubble.current;
    const below = from.bottom + GAP;
    const middle = from.left + from.width / 2 - width / 2;
    setPlace({
      top: below + height > window.innerHeight ? Math.max(GAP, from.top - height - GAP) : below,
      left: Math.min(Math.max(GAP, middle), Math.max(GAP, document.documentElement.clientWidth - width - GAP)),
    });
  }, [shown]);

  if (!shown) return null;

  return createPortal(
    // The icon already says this to a screen reader
    <div
      ref={bubble}
      data-hint-bubble=""
      className={styles.hint}
      dir="auto"
      aria-hidden="true"
      style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? 'visible' : 'hidden' }}
    >
      <strong>{shown.name}</strong>
      {shown.more && <span>{shown.more}</span>}
    </div>,
    document.body
  );
}
