'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@freedi/shared-i18n/next';
import { useAuth } from '@/components/auth/AuthProvider';
import { authedFetch } from '@/lib/api/authedFetch';
import { Survey, SurveyStatus } from '@/types/survey';
import ExportModal from './ExportModal';
import { surveyResultsPath } from './surveyEditTabs';
import styles from './Admin.module.scss';

export interface SurveyStats {
  responseCount: number;
  completionCount: number;
  completionRate: number;
  /** Responses collected in test mode; not part of responseCount */
  testResponseCount?: number;
}

interface SurveyCardProps {
  survey: Survey;
  stats: SurveyStats | null;
  onDelete: (surveyId: string) => void;
  onStatusChange?: (surveyId: string, newStatus: SurveyStatus) => void;
}

/**
 * Enhanced survey card with stats display
 * Shows title, status, question count, response stats, and quick actions
 * Stats are passed from parent (batch-fetched) to avoid N+1 API calls
 */
export default function SurveyCard({ survey, stats, onDelete, onStatusChange }: SurveyCardProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const { refreshToken } = useAuth();
  const [isActivating, setIsActivating] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);

  const getStatusBadgeClass = () => {
    switch (survey.status) {
      case SurveyStatus.active:
        return styles.statusActive;
      case SurveyStatus.closed:
        return styles.statusClosed;
      case SurveyStatus.draft:
      default:
        return styles.statusDraft;
    }
  };

  const handleDeleteClick = () => {
    if (confirm(t('confirmDeleteSurvey'))) {
      onDelete(survey.surveyId);
    }
  };

  const handleActivate = async () => {
    if (!onStatusChange) return;
    setIsActivating(true);
    try {
      await onStatusChange(survey.surveyId, SurveyStatus.active);
    } finally {
      setIsActivating(false);
    }
  };

  const handleExport = async (includeTestData: boolean) => {
    if (!(await refreshToken())) {
      router.push('/login?redirect=' + encodeURIComponent(window.location.pathname));
      return;
    }

    const response = await authedFetch(
      `/api/surveys/${survey.surveyId}/export?includeTestData=${includeTestData}`);

    if (!response.ok) {
      throw new Error('Export failed');
    }

    // Get the blob and trigger download
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `survey-${survey.surveyId}-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  const testResponseCount = stats?.testResponseCount ?? 0;
  const isDraft = survey.status === SurveyStatus.draft;
  const isActive = survey.status === SurveyStatus.active;

  return (
    <div className={styles.enhancedCard}>
      {/* Header with title and status */}
      <div className={styles.cardHeader}>
        <h3 className={styles.cardTitle}>{survey.title}</h3>
        <div className={styles.cardBadges}>
          {survey.isTestMode && (
            <span className={styles.testModeBadge}>{t('testMode')}</span>
          )}
          <span className={`${styles.statusBadge} ${getStatusBadgeClass()}`}>
            {t(survey.status || 'draft')}
          </span>
        </div>
      </div>

      {/* Description */}
      {survey.description && (
        <p className={styles.cardDescription}>{survey.description}</p>
      )}

      {/* Meta info */}
      <div className={styles.cardMeta}>
        <span className={styles.metaItem}>
          {survey.questionIds.length} {t('questions')}
        </span>
      </div>

      {/* Stats section */}
      <div className={styles.cardStats}>
        {stats ? (
          <>
            <div className={styles.statsRow}>
              <span className={styles.statValue}>{stats.responseCount}</span>
              <span className={styles.statLabel}>{t('responses')}</span>
              <span className={styles.statSeparator}>|</span>
              <span className={styles.statValue}>{stats.completionRate}%</span>
              <span className={styles.statLabel}>{t('completionRate')}</span>
            </div>
            <div className={styles.progressBar}>
              <div
                className={styles.progressFill}
                style={{ width: `${stats.completionRate}%` }}
              />
            </div>
            {testResponseCount > 0 && (
              <p className={styles.testResponsesNote}>
                {testResponseCount} {t('testResponsesNotCounted')}
              </p>
            )}
          </>
        ) : (
          <div className={styles.noStats}>
            <span>-</span>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className={styles.cardActions}>
        {isDraft && onStatusChange && (
          <button
            onClick={handleActivate}
            disabled={isActivating}
            className={`${styles.cardAction} ${styles.activateAction}`}
            style={{
              background: 'var(--agree)',
              color: 'white',
              border: 'none',
              cursor: isActivating ? 'not-allowed' : 'pointer',
            }}
          >
            {isActivating ? t('activating') || '...' : t('activate')}
          </button>
        )}
        <Link
          href={`/admin/surveys/${survey.surveyId}`}
          className={styles.cardAction}
        >
          {t('edit')}
        </Link>
        <Link href={surveyResultsPath(survey.surveyId)} className={styles.cardAction}>
          {t('results')}
        </Link>
        {isActive && (
          <Link
            href={`/s/${survey.surveyId}`}
            className={styles.cardAction}
            target="_blank"
          >
            {t('preview')}
          </Link>
        )}
        <button
          onClick={() => setShowExportModal(true)}
          className={`${styles.cardAction} ${styles.downloadAction}`}
        >
          {t('downloadData')}
        </button>
        <button
          onClick={handleDeleteClick}
          className={`${styles.cardAction} ${styles.deleteAction}`}
        >
          {t('delete')}
        </button>
      </div>

      {/* Export Modal */}
      {showExportModal && (
        <ExportModal
          surveyId={survey.surveyId}
          surveyTitle={survey.title}
          onClose={() => setShowExportModal(false)}
          onExport={handleExport}
        />
      )}
    </div>
  );
}
