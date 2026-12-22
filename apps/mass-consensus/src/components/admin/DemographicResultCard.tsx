'use client';

import { useTranslation } from '@freedi/shared-i18n/next';
import type { DemographicQuestionResult } from '@/lib/utils/demographicAggregation';
import NumericDistributionChart from './NumericDistributionChart';
import styles from './Admin.module.scss';

/** Under a question where some people ticked more than one answer. */
const MULTI_ANSWER_NOTE =
  '{{count}} people ticked more than one answer, so the bars add up to more than {{total}} people and more than 100%.';

interface DemographicResultCardProps {
  result: DemographicQuestionResult;
  /** Whose answers these are; left out when there is only one group */
  groupLabel?: string;
}

/** The answers to one personal details question. */
export default function DemographicResultCard({ result, groupLabel }: DemographicResultCardProps) {
  const { t, tWithParams } = useTranslation();

  return (
    <div className={styles.resultsDemographicCard}>
      <div className={styles.resultsDemographicHeader}>
        <span className={styles.resultsDemographicQuestion}>{result.question}</span>
        <span className={styles.resultsDemographicType}>{result.type}</span>
      </div>
      <div className={styles.resultsDemographicMeta}>
        <span>{tWithParams('{{count}} people answered', { count: result.totalResponses })}</span>
        {groupLabel && <span className={styles.resultsDemographicGroup}>{groupLabel}</span>}
      </div>

      {result.optionCounts && result.optionCounts.length > 0 && (
        <div className={styles.resultsBarChart}>
          {result.optionCounts.map((opt) => {
            const percentage =
              result.totalResponses > 0
                ? Math.round((opt.count / result.totalResponses) * 100)
                : 0;

            return (
              <div key={opt.option} className={styles.resultsBarRow}>
                <div className={styles.resultsBarLabel}>{opt.option}</div>
                <div className={styles.resultsBarTrack}>
                  <div
                    className={styles.resultsBarFill}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
                <div className={styles.resultsBarValue}>
                  {opt.count} ({percentage}%)
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(result.multiAnswerCount ?? 0) > 0 && (
        <p className={styles.resultsMultiAnswerNote}>
          {tWithParams(MULTI_ANSWER_NOTE, {
            count: result.multiAnswerCount ?? 0,
            total: result.totalResponses,
          })}
        </p>
      )}

      {result.numericStats && (
        <div className={styles.resultsNumericStats}>
          <div className={styles.resultsNumericItem}>
            <span className={styles.resultsNumericLabel}>Min</span>
            <span className={styles.resultsNumericValue}>{result.numericStats.min}</span>
          </div>
          <div className={styles.resultsNumericItem}>
            <span className={styles.resultsNumericLabel}>Max</span>
            <span className={styles.resultsNumericValue}>{result.numericStats.max}</span>
          </div>
          <div className={styles.resultsNumericItem}>
            <span className={styles.resultsNumericLabel}>{t('average')}</span>
            <span className={styles.resultsNumericValue}>{result.numericStats.average}</span>
          </div>
          <div className={styles.resultsNumericItem}>
            <span className={styles.resultsNumericLabel}>{t('Median')}</span>
            <span className={styles.resultsNumericValue}>{result.numericStats.median}</span>
          </div>
        </div>
      )}

      {result.numericStats?.bins && result.numericStats.bins.length > 0 && (
        <NumericDistributionChart distribution={result.numericStats} />
      )}

      {['text', 'textarea'].includes(result.type) && result.totalResponses > 0 && (
        <div className={styles.resultsTextCount}>
          {result.totalResponses} {t('responses')}
        </div>
      )}
    </div>
  );
}
