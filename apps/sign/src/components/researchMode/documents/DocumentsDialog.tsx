'use client';

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/next';
import IconButton from '../IconButton';
import researchStyles from '../ResearchMode.module.scss';
import styles from './Documents.module.scss';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

interface DocumentsDialogProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

/** Keeps the focus inside until it closes; Escape closes it and nothing else. */
export default function DocumentsDialog({ title, onClose, children }: DocumentsDialogProps) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus();

    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeRef.current();

        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const head = items[0];
      const tail = items[items.length - 1];
      const at = document.activeElement;
      if (!head) {
        event.preventDefault();
      } else if (event.shiftKey && (at === head || at === panel)) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && at === tail) {
        event.preventDefault();
        head.focus();
      }
    };
    // Captured first, so Escape does not also close what is under the dialog
    window.addEventListener('keydown', onKey, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, []);

  return createPortal(
    <div
      className={styles.backdrop}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={clsx(researchStyles.section, styles.dialog)}
      >
        <div className={styles.dialogHead}>
          <h2 id={titleId}>{title}</h2>
          <IconButton icon="cross" label={t('researchMode.docs.cancel')} onClick={onClose} />
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}
