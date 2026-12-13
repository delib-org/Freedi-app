'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import { useAuth } from '@/components/auth/AuthProvider';
import { authedFetch } from '@/lib/api/authedFetch';
import { logError, NetworkError } from '@/lib/utils/errorHandling';
import styles from './Admin.module.scss';

interface QuestionFunnelItem {
  questionId: string;
  questionText: string;
  usersEvaluated: number;
  percentage: number;
}

interface FunnelStats {
  responseCount: number;
  completionCount: number;
  completionRate: number;
  /** Everyone who opened the survey, including those who went no further */
  enteredCount?: number;
  testResponseCount?: number;
  testCompletionCount?: number;
  questionFunnel?: QuestionFunnelItem[];
}

interface SurveyFunnelStatsProps {
  surveyId: string;
}

/** Responses, completions, and how many people reached each question. */
export default function SurveyFunnelStats({ surveyId }: SurveyFunnelStatsProps) {
  const { t } = useTranslation();
  const { refreshToken } = useAuth();
  const [stats, setStats] = useState<FunnelStats | null>(null);

  const fetchStats = useCallback(async () => {
    try {
      if (!(await refreshToken())) return;

      const response = await authedFetch(`/api/surveys/${surveyId}/stats?includeFunnel=true`);
      if (!response.ok) {
        throw new NetworkError('Failed to fetch survey stats', { status: response.status });
      }
      const data: FunnelStats = await response.json();
      setStats(data);
    } catch (error) {
      logError(error, {
        operation: 'SurveyFunnelStats.fetchStats',
        metadata: { surveyId },
      });
    }
  }, [surveyId, refreshToken]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  if (!stats) return null;

  // The funnel starts from everyone who opened the survey
  const enteredCount = stats.enteredCount ?? stats.responseCount;
  const completedOfEntered =
    enteredCount > 0 ? Math.round((stats.completionCount / enteredCount) * 100) : 0;

  return (
    <div className={styles.resultsSection}>
      <h2 className={styles.resultsSectionTitle}>{t('statistics')}</h2>
      {(stats.testResponseCount ?? 0) > 0 && (
        <p className={styles.statsNote}>
          {t('liveResponses')} ({t('excludingTestData')})
        </p>
      )}
      <div className={styles.statsGrid}>
        <div className={styles.statCard}>
          <span className={styles.statNumber}>{stats.responseCount}</span>
          <span className={styles.statLabel}>{t('responses')}</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statNumber}>{stats.completionCount}</span>
          <span className={styles.statLabel}>{t('completions')}</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statNumber}>{stats.completionRate}%</span>
          <span className={styles.statLabel}>{t('completionRate')}</span>
        </div>
      </div>
      {(stats.testResponseCount ?? 0) > 0 && (
        <div className={styles.testStatsRow}>
          <span className={styles.testStatsLabel}>{t('testData')}:</span>
          <span>{stats.testResponseCount} {t('responses')}</span>
          <span>|</span>
          <span>{stats.testCompletionCount} {t('completions')}</span>
        </div>
      )}

      {/* Per-question funnel */}
      {stats.questionFunnel && stats.questionFunnel.length > 0 && (
        <div className={styles.funnelSection}>
          <h4 className={styles.funnelTitle}>{t('dropOffFunnel')}</h4>
          <div className={styles.funnelList}>
            {/* Entry row */}
            <div className={styles.funnelRow}>
              <div className={styles.funnelBarTrack}>
                <div className={styles.funnelBarFill} style={{ width: '100%' }} />
              </div>
              <div className={styles.funnelRowInfo}>
                <span className={styles.funnelRowLabel}>{t('enteredSurvey')}</span>
                <span className={styles.funnelRowCount}>
                  {enteredCount} <span className={styles.funnelRowPct}>(100%)</span>
                </span>
              </div>
            </div>
            {/* Per-question rows */}
            {stats.questionFunnel.map((q, i) => (
              <div key={q.questionId} className={styles.funnelRow}>
                <div className={styles.funnelBarTrack}>
                  <div
                    className={styles.funnelBarFill}
                    style={{ width: `${q.percentage}%` }}
                  />
                </div>
                <div className={styles.funnelRowInfo}>
                  <span className={styles.funnelRowLabel}>
                    Q{i + 1}: {q.questionText}
                  </span>
                  <span className={styles.funnelRowCount}>
                    {q.usersEvaluated} <span className={styles.funnelRowPct}>({q.percentage}%)</span>
                  </span>
                </div>
              </div>
            ))}
            {/* Completed row */}
            <div className={styles.funnelRow}>
              <div className={styles.funnelBarTrack}>
                <div
                  className={`${styles.funnelBarFill} ${styles.funnelBarComplete}`}
                  style={{ width: `${completedOfEntered}%` }}
                />
              </div>
              <div className={styles.funnelRowInfo}>
                <span className={styles.funnelRowLabel}>{t('completedSurvey')}</span>
                <span className={styles.funnelRowCount}>
                  {stats.completionCount} <span className={styles.funnelRowPct}>({completedOfEntered}%)</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
