'use client';

import { useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import type { DemographicQuestionResult } from '@/lib/utils/demographicAggregation';
import DemographicResultCard from './DemographicResultCard';
import styles from './Admin.module.scss';

type PeopleGroup = 'everyone' | 'raters';

const GROUP_LABELS: Record<PeopleGroup, string> = {
  everyone: 'Everyone who filled in details',
  raters: 'Only those who rated',
};

interface DemographicResultsProps {
  /** Answers of everyone who filled in personal details */
  everyone: DemographicQuestionResult[];
  /** The same questions, answers of people who rated only */
  raters: DemographicQuestionResult[];
  /** People in each group; left out of the switch when unknown */
  groupSizes: Partial<Record<PeopleGroup, number>>;
}

/**
 * Personal details in the Results tab. Each question appears once; a switch
 * picks whose answers are counted, and every card names that group.
 */
export default function DemographicResults({
  everyone,
  raters,
  groupSizes,
}: DemographicResultsProps) {
  const { t } = useTranslation();
  const [group, setGroup] = useState<PeopleGroup>('everyone');

  const results: Record<PeopleGroup, DemographicQuestionResult[]> = { everyone, raters };
  const groups: PeopleGroup[] = ['everyone', 'raters'];
  const hasSwitch = raters.length > 0;

  return (
    <div className={styles.resultsSection}>
      <h2 className={styles.resultsSectionTitle}>{t('demographicResults')}</h2>

      {hasSwitch && (
        <div
          className={styles.resultsGroupSwitch}
          role="group"
          aria-label={t('Whose answers to show')}
        >
          {groups.map((option) => (
            <button
              key={option}
              type="button"
              className={`${styles.resultsGroupOption} ${
                option === group ? styles.resultsGroupOptionActive : ''
              }`}
              aria-pressed={option === group}
              onClick={() => setGroup(option)}
            >
              {t(GROUP_LABELS[option])}
              {groupSizes[option] !== undefined && ` (${groupSizes[option]})`}
            </button>
          ))}
        </div>
      )}

      <div className={styles.resultsDemographicsList}>
        {results[group].map((result) => (
          <DemographicResultCard
            key={result.userQuestionId}
            result={result}
            groupLabel={hasSwitch ? t(GROUP_LABELS[group]) : undefined}
          />
        ))}
      </div>
    </div>
  );
}
