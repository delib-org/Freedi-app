'use client';

import { useTranslation } from '@freedi/shared-i18n/next';
import type { ParticipationStats } from '@/lib/firebase/surveys/surveyParticipation';
import styles from './Admin.module.scss';

interface SurveyFunnelStatsProps {
  participation: ParticipationStats;
}

interface FunnelStage {
  id: string;
  label: string;
  count: number;
}

interface FunnelRowProps {
  label: string;
  count: number;
  percentage: number;
  isFinal?: boolean;
}

function FunnelRow({ label, count, percentage, isFinal = false }: FunnelRowProps) {
  const fillClass = isFinal
    ? `${styles.funnelBarFill} ${styles.funnelBarComplete}`
    : styles.funnelBarFill;

  return (
    <div className={styles.funnelRow}>
      <div className={styles.funnelBarTrack}>
        <div className={fillClass} style={{ width: `${percentage}%` }} />
      </div>
      <div className={styles.funnelRowInfo}>
        <span className={styles.funnelRowLabel}>{label}</span>
        <span className={styles.funnelRowCount}>
          {count} <span className={styles.funnelRowPct}>({percentage}%)</span>
        </span>
      </div>
    </div>
  );
}

/** The questions in order, with the personal details stage where people meet it. */
function getFunnelStages(
  { questions, details }: ParticipationStats,
  detailsLabel: string
): FunnelStage[] {
  const stages = questions.map(({ questionId, questionText, participants }, index) => ({
    id: questionId,
    label: `Q${index + 1}: ${questionText}`,
    count: participants,
  }));
  if (!details) return stages;

  const index = details.position < 0 ? stages.length : details.position;
  stages.splice(index, 0, { id: 'details', label: detailsLabel, count: details.participants });

  return stages;
}

/**
 * Participation, completion, personal details, and how many people took part in each question.
 * Every percentage is out of everyone who entered.
 */
export default function SurveyFunnelStats({ participation }: SurveyFunnelStatsProps) {
  const { t } = useTranslation();
  const { totalEntered, totalParticipated, totalCompleted, totalTest, questions } = participation;

  const percentOfEntered = (count: number) =>
    totalEntered > 0 ? Math.round((count / totalEntered) * 100) : 0;

  const cards = [
    { label: t('mc.participatedCount'), value: totalParticipated },
    { label: t('completions'), value: totalCompleted },
    { label: t('completionRate'), value: `${percentOfEntered(totalCompleted)}%` },
  ];

  return (
    <div className={styles.resultsSection}>
      <h2 className={styles.resultsSectionTitle}>{t('statistics')}</h2>
      <div className={styles.statsGrid}>
        {cards.map(({ label, value }) => (
          <div key={label} className={styles.statCard}>
            <span className={styles.statNumber}>{value}</span>
            <span className={styles.statLabel}>{label}</span>
          </div>
        ))}
      </div>
      {totalTest > 0 && (
        <div className={styles.testStatsRow}>
          <span className={styles.testStatsLabel}>{t('testData')}:</span>
          <span>{totalTest}</span>
        </div>
      )}

      {questions.length > 0 && totalEntered > 0 && (
        <div className={styles.funnelSection}>
          <h4 className={styles.funnelTitle}>{t('dropOffFunnel')}</h4>
          <div className={styles.funnelList}>
            <FunnelRow label={t('enteredSurvey')} count={totalEntered} percentage={100} />
            {getFunnelStages(participation, t('Filled in personal details')).map(
              ({ id, label, count }) => (
                <FunnelRow
                  key={id}
                  label={label}
                  count={count}
                  percentage={percentOfEntered(count)}
                />
              )
            )}
            <FunnelRow
              label={t('completedSurvey')}
              count={totalCompleted}
              percentage={percentOfEntered(totalCompleted)}
              isFinal
            />
          </div>
        </div>
      )}
    </div>
  );
}
