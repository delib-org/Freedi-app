'use client';

import { ReactNode, useEffect, useId, useRef } from 'react';
import styles from './Modal.module.css';

/** React's autoFocus leaves no attribute behind, so a dialog marks its field with data-autofocus. */
const AUTOFOCUS_SELECTOR = '[autofocus], [data-autofocus]';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  /** Accessible name of the dialog when it has no visible title */
  ariaLabel?: string;
  /** Accessible name of the close button (translated by the caller) */
  closeLabel?: string;
  children: ReactNode;
}

export default function Modal({ isOpen, onClose, title, ariaLabel, closeLabel, children }: ModalProps) {
  const titleId = useId();
  const modalRef = useRef<HTMLDivElement>(null);

  // Close on escape key
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  // Move focus into the dialog, and hand it back to where it was on close
  useEffect(() => {
    const modal = modalRef.current;
    if (!isOpen || !modal) return;

    const previouslyFocused = document.activeElement;
    // The field the dialog is for (it asks with autoFocus), else the dialog itself
    const target = modal.querySelector<HTMLElement>(AUTOFOCUS_SELECTOR) ?? modal;
    if (!target.contains(document.activeElement)) target.focus();

    return () => {
      // When another dialog opened in the same step it already holds the
      // focus; taking it back here would pull it out of that dialog
      const active = document.activeElement;
      const isFocusAdrift = !active || active === document.body || modal.contains(active);
      if (isFocusAdrift && previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        ref={modalRef}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : ariaLabel}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        {title && (
          <div className={styles.header}>
            <h2 id={titleId}>{title}</h2>
            <button type="button" className={styles.closeButton} onClick={onClose} aria-label={closeLabel}>
              &times;
            </button>
          </div>
        )}
        <div className={styles.content}>{children}</div>
      </div>
    </div>
  );
}
