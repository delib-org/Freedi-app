'use client';

import { useTranslation } from '@freedi/shared-i18n/next';
import { usePhrasingHelp } from './usePhrasingHelp';
import styles from './PhrasingHelp.module.css';

/** 'use' leaves the wording ready to add; 'edit' puts the cursor in it. */
export type PhrasingApplyMode = 'use' | 'edit';

interface PhrasingHelpProps {
  /** The text in the answer box right now. */
  text: string;
  questionText?: string;
  /** The text passes the same minimums as the "Add" button. */
  isTextValid: boolean;
  /** False when the host turned the help off on this question. */
  isOffered: boolean;
  /** Put the proposal in the answer box. Nothing here submits. */
  onApply: (wording: string, mode: PhrasingApplyMode) => void;
}

interface WordingProps {
  label: string;
  wording: string;
  isSuggested?: boolean;
}

function Wording({ label, wording, isSuggested = false }: WordingProps) {
  return (
    <div className={isSuggested ? styles.wordingSuggested : styles.wording}>
      <span className={styles.label}>{label}</span>
      <p className={styles.text} dir="auto">
        {wording}
      </p>
    </div>
  );
}

/**
 * "Make it clear and neutral": the entry point under the answer box, the wait,
 * the before/after proposal and the notes. The answer box owns the text.
 */
export default function PhrasingHelp({
  text,
  questionText,
  isTextValid,
  isOffered,
  onApply,
}: PhrasingHelpProps) {
  const { t } = useTranslation();
  const model = usePhrasingHelp({ text, questionText, isTextValid, isOffered });
  const { status, original, proposal } = model;
  if (!model.isVisible) return null;

  if (status === 'loading') {
    return (
      <div className={styles.phrasing} role="status" data-testid="phrasing-loading">
        <span className={styles.note}>{t('phrasing.loading')}</span>
        <button type="button" className={styles.link} onClick={model.cancel}>
          {t('Cancel')}
        </button>
      </div>
    );
  }

  if (status === 'proposal' && original && proposal) {
    const apply = (mode: PhrasingApplyMode) => {
      onApply(proposal, mode);
      model.closeProposal();
    };

    return (
      <section
        className={styles.proposal}
        aria-label={t('phrasing.name')}
        data-testid="phrasing-proposal"
      >
        <p className={styles.intro}>{t('phrasing.intro')}</p>
        <Wording label={t('phrasing.yours')} wording={original} />
        <Wording label={t('phrasing.suggested')} wording={proposal} isSuggested />
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primary}
            onClick={() => apply('use')}
            data-testid="phrasing-use"
          >
            {t('phrasing.use')}
          </button>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => apply('edit')}
            data-testid="phrasing-edit"
          >
            {t('phrasing.edit')}
          </button>
          <button
            type="button"
            className={styles.link}
            onClick={model.closeProposal}
            data-testid="phrasing-keep"
          >
            {t('phrasing.keep')}
          </button>
        </div>
      </section>
    );
  }

  if (status === 'unavailable') {
    return (
      <p className={styles.note} role="status" data-testid="phrasing-unavailable">
        {t('phrasing.unavailable')}
      </p>
    );
  }

  if (status === 'error') {
    return (
      <div className={styles.phrasing} role="alert" data-testid="phrasing-error">
        <span className={styles.note}>{t('phrasing.error')}</span>
        <button type="button" className={styles.link} onClick={model.ask}>
          {t('Try again')}
        </button>
      </div>
    );
  }

  return (
    <div className={styles.phrasing}>
      {status === 'same' && (
        <p className={styles.note} role="status" data-testid="phrasing-same">
          {t('phrasing.same')}
        </p>
      )}
      <button
        type="button"
        className={styles.ask}
        onClick={model.ask}
        disabled={!model.canAsk}
        data-testid="phrasing-ask"
      >
        <span aria-hidden="true">✨</span> {t('phrasing.ask')}
      </button>
    </div>
  );
}
