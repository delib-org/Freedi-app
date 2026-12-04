'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import styles from './ResearchMode.module.scss';

/** As long as `--slide-panel` in _motion.scss. */
export const SLIDE_MS = 420;

export function isMotionWelcome(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches ?? false;
}

interface SlideProps {
  isOpen: boolean;
  /** It goes because something else takes its place: no way out to show. */
  isReplaced?: boolean;
  children: React.ReactNode;
}

/** Slides open, and slides closed before it is gone. */
export default function Slide({ isOpen, isReplaced = false, children }: SlideProps) {
  const [isLeaving, setIsLeaving] = useState(false);
  const wasOpen = useRef(isOpen);
  const last = useRef(children);
  const box = useRef<HTMLDivElement>(null);
  // Decided while rendering, so it is never gone for a moment in between
  const isGoing = !isOpen && !isReplaced && (isLeaving || (wasOpen.current && isMotionWelcome()));
  if (isOpen) last.current = children;

  useLayoutEffect(() => {
    const closes = wasOpen.current && !isOpen;
    wasOpen.current = isOpen;
    if (box.current) box.current.inert = isGoing;
    const focused = document.activeElement;
    if (isGoing && focused instanceof HTMLElement && box.current?.contains(focused)) focused.blur();
    setIsLeaving(isGoing && (closes || isLeaving));
  }, [isOpen, isGoing, isLeaving]);

  useEffect(() => {
    if (!isLeaving) return;
    const timer = window.setTimeout(() => setIsLeaving(false), SLIDE_MS);

    return () => window.clearTimeout(timer);
  }, [isLeaving]);

  if (!isOpen && !isGoing) return null;

  return (
    <div ref={box} className={clsx(styles.slide, isGoing && styles['slide--leaving'])}>
      <div className={styles.slideInner}>{isOpen ? children : last.current}</div>
    </div>
  );
}
