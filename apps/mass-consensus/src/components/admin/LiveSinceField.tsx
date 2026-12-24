'use client';

import { useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import { useAuth } from '@/components/auth/AuthProvider';
import { authedFetch } from '@/lib/api/authedFetch';
import type { Survey } from '@/types/survey';
import { logError, NetworkError } from '@/lib/utils/errorHandling';
import styles from './LiveSinceField.module.scss';

interface LiveSinceFieldProps {
  survey: Survey;
  onSaved: (updatedSurvey: Survey) => void;
}

/** Milliseconds -> the admin's local day, as a date input wants it (YYYY-MM-DD). */
export function toDateInputValue(time: number | undefined): string {
  if (time === undefined) return '';
  const date = new Date(time);
  const pad = (value: number) => String(value).padStart(2, '0');

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The start of that day in the admin's time zone; null when the field is empty. */
export function fromDateInputValue(value: string): number | null {
  return value ? new Date(`${value}T00:00:00`).getTime() : null;
}

/** The day the pilot ended: people who came before it are not counted. */
export default function LiveSinceField({ survey, onSaved }: LiveSinceFieldProps) {
  const { t } = useTranslation();
  const { refreshToken } = useAuth();
  const savedValue = toDateInputValue(survey.liveSince);
  const [value, setValue] = useState(savedValue);
  const [isSaving, setIsSaving] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    setHasFailed(false);
    try {
      if (!(await refreshToken())) throw new NetworkError('Not signed in');

      const response = await authedFetch(`/api/surveys/${survey.surveyId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ liveSince: fromDateInputValue(value) }),
      });
      if (!response.ok) {
        throw new NetworkError('Failed to save liveSince', { status: response.status });
      }
      onSaved(await response.json());
    } catch (error) {
      setHasFailed(true);
      logError(error, {
        operation: 'LiveSinceField.handleSave',
        metadata: { surveyId: survey.surveyId },
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor="live-since">
        {t('Count participants from')}
      </label>
      <div className={styles.controls}>
        <input
          id="live-since"
          type="date"
          className={styles.input}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          disabled={isSaving}
          aria-describedby="live-since-hint"
        />
        <button
          type="button"
          className={styles.saveButton}
          onClick={handleSave}
          disabled={isSaving || value === savedValue}
        >
          {t('save')}
        </button>
      </div>
      <p id="live-since-hint" className={styles.hint}>
        {t('People who came before this date, during the pilot, are not counted. Their answers stay.')}
      </p>
      {hasFailed && (
        <p role="alert" className={styles.error}>
          {t('Something went wrong')}
        </p>
      )}
    </div>
  );
}
