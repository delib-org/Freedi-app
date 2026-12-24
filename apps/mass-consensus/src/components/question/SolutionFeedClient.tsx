'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Statement, resolveEvaluationScaleKey } from '@freedi/shared-types';
import { MergedQuestionSettings } from '@/lib/utils/settingsUtils';
import { getRequiredRatingsToAnnounce } from '@/lib/utils/minEvaluations';
import { resolveCanAddOptions } from '@/lib/utils/participantOptions';
import { getEntryAnswerPrompt } from '@/lib/utils/userSolutionSummary';
import { resolveAnswerSettings } from '@/lib/pendingAnswers/answerSettings';
import { cardColorIntensityStyle } from '@/lib/utils/cardColorIntensity';
import { getOrCreateAnonymousUser } from '@/lib/utils/user';
import SolutionCard from './SolutionCard';
import SocialFeed from './SocialFeed';
import SolutionPromptModal from './SolutionPromptModal';
import EvaluationProgress from './EvaluationProgress';
import CompletionScreen from '@/components/completion/CompletionScreen';
import styles from './SolutionFeed.module.css';
import { useTranslation } from '@freedi/shared-i18n/next';
import { logError } from '@/lib/utils/errorHandling';
import { getParagraphsText } from '@/lib/utils/paragraphUtils';
import { appendNewSolutions } from '@/lib/utils/mergeSolutions';
import InlineMarkdown from '../shared/InlineMarkdown';
import {
  trackPageView,
  trackEvaluation,
  trackNewBatchRequest,
  trackAddSolutionClick,
} from '@/lib/analytics';
import { participantFetch } from '@/lib/firebase/participantFetch';
import { useAuth } from '@/components/auth/AuthProvider';

interface SolutionFeedClientProps {
  question: Statement;
  initialSolutions: Statement[];
  /** Merged settings for this question (survey + per-question overrides) */
  mergedSettings?: MergedQuestionSettings;
  /** Survey context: used to stamp evaluations with a demographic anchor */
  surveyId?: string;
  /** Position in a multi-question survey ("1) …"); omitted = no number */
  questionNumber?: number;
  /** Standalone page: the server found a survey that blocks participant options here */
  blockedByServer?: boolean;
}

/**
 * Client Component - Classic 6-card list view for solution evaluation
 * Shows all solutions in a scrollable list with inline rating buttons
 */
export default function SolutionFeedClient({
  question,
  initialSolutions,
  mergedSettings,
  surveyId,
  questionNumber,
  blockedByServer = false,
}: SolutionFeedClientProps) {
  const { t, tWithParams } = useTranslation();
  const { user, isLoading: isAuthLoading } = useAuth();
  const [solutions, setSolutions] = useState<Statement[]>(initialSolutions);
  const [userId, setUserId] = useState<string>('');
  const [evaluationScores, setEvaluationScores] = useState<Map<string, number>>(new Map());
  const [allEvaluatedIds, setAllEvaluatedIds] = useState<Set<string>>(new Set());
  const [isLoadingBatch, setIsLoadingBatch] = useState(false);
  const [batchCount, setBatchCount] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [allOptionsEvaluated, setAllOptionsEvaluated] = useState(false);
  const [isLastBatch, setIsLastBatch] = useState<boolean>(() => {
    const total = question.numberOfOptions || 0;
    return total > 0 && initialSolutions.length >= total;
  });
  const [showSolutionPrompt, setShowSolutionPrompt] = useState(false);
  const [hasCheckedUserSolutions, setHasCheckedUserSolutions] = useState(false);
  const [showCompletionScreen, setShowCompletionScreen] = useState(false);
  const [hasSubmittedSolution, setHasSubmittedSolution] = useState(false);
  const [userSolutionCount, setUserSolutionCount] = useState(0);
  const [participantCount, setParticipantCount] = useState(0);
  const [showBatchCompleteBanner, setShowBatchCompleteBanner] = useState(false);
  const hasTrackedPageView = useRef(false);
  const userIdRef = useRef<string>('');
  const bannerShownForBatchRef = useRef(0);
  const bannerRef = useRef<HTMLDivElement>(null);

  const questionId = question.statementId;
  const totalOptionsCount = question.numberOfOptions || 0;

  // May this participant add options at all? One answer for every gate below.
  // An empty question keeps inviting the first idea (as before) unless adding
  // is blocked outright ("admin options only"), which nothing reopens.
  const blockedOutright = blockedByServer || (mergedSettings?.blockParticipantOptions ?? false);
  const canAdd =
    resolveCanAddOptions(mergedSettings, blockedByServer) ||
    (solutions.length === 0 && !blockedOutright);

  // Use merged settings for "ask for suggestion before evaluation"
  const questionSettingsLegacy = question.questionSettings as { askUserForASolutionBeforeEvaluation?: boolean } | undefined;
  const requiresSolution = canAdd && (mergedSettings?.askUserForASolutionBeforeEvaluation ??
    questionSettingsLegacy?.askUserForASolutionBeforeEvaluation ?? true);

  // Check if we're in survey context (to hide bottomContainer)
  const inSurveyContext = !!mergedSettings;

  // Check if solutions array is empty
  const hasNoSolutions = solutions.length === 0;

  // Check if view progress button should be shown (admin per-question setting, defaults to true)
  const showViewProgressEnabled = mergedSettings?.showViewProgress !== false;

  // Ask user for solution after minimum evaluations
  const askAfterEvaluation = canAdd && (mergedSettings?.askUserForASolutionAfterEvaluation ?? false);
  const minEvaluationsForPrompt = mergedSettings?.minEvaluationsPerQuestion ?? 0;
  const [hasShownAfterEvalPrompt, setHasShownAfterEvalPrompt] = useState(false);

  // Count how many solutions in the current batch have been evaluated
  const evaluatedInBatch = solutions.filter(
    s => evaluationScores.has(s.statementId) || allEvaluatedIds.has(s.statementId)
  ).length;
  // Same minimum the survey's Next button enforces (0 = nothing to announce)
  const requiredRatings = mergedSettings
    ? getRequiredRatingsToAnnounce({
        minEvaluationsPerQuestion: mergedSettings.minEvaluationsPerQuestion,
        allowSkipping: mergedSettings.allowSkipping,
        availableOptionsCount: solutions.length || totalOptionsCount,
        userSolutionCount,
        evaluatedCount: allEvaluatedIds.size,
      })
    : 0;
  const allBatchEvaluated =evaluatedInBatch >= solutions.length && solutions.length > 0;

  // Check if user has submitted solutions
  useEffect(() => {
    if (!userId || hasCheckedUserSolutions) return;

    const checkUserSolutions = async () => {
      try {
        const response = await participantFetch(`/api/user-solutions/${questionId}`);
        if (response.ok) {
          const data = await response.json();
          setHasSubmittedSolution(data.hasSubmitted);
          setUserSolutionCount(data.solutionCount || 0);

          if (inSurveyContext) {
            window.dispatchEvent(new CustomEvent('user-solution-count', {
              detail: { count: data.solutionCount || 0, questionId }
            }));
          }

          if (getEntryAnswerPrompt(requiresSolution, data.hasSubmitted).open) {
            setShowSolutionPrompt(true);
          }
        }
        setHasCheckedUserSolutions(true);
      } catch (error) {
        logError(error, {
          operation: 'SolutionFeedClient.checkUserSolutions',
          metadata: { questionId },
        });
        setHasCheckedUserSolutions(true);
      }
    };

    checkUserSolutions();
  }, [userId, questionId, requiresSolution, hasCheckedUserSolutions, inSurveyContext]);

  // Fetch participant count for completion screen
  useEffect(() => {
    const fetchParticipantCount = async () => {
      try {
        const response = await fetch(`/api/statements/${questionId}/stats`);
        if (response.ok) {
          const data = await response.json();
          setParticipantCount(data.participantCount || 0);
        }
      } catch (error) {
        logError(error, {
          operation: 'SolutionFeedClient.fetchParticipantCount',
          metadata: { questionId },
        });
      }
    };

    fetchParticipantCount();
  }, [questionId]);

  // Emit solutions count for navigation
  useEffect(() => {
    const event = new CustomEvent('solutions-loaded', {
      detail: { count: solutions.length, questionId }
    });
    window.dispatchEvent(event);

    const timeoutId = setTimeout(() => {
      window.dispatchEvent(new CustomEvent('solutions-loaded', {
        detail: { count: solutions.length, questionId }
      }));
    }, 100);

    return () => clearTimeout(timeoutId);
  }, [solutions.length, questionId]);

  // One-time initialization: user ID and page-view tracking
  useEffect(() => {
    if (isAuthLoading) return;

    // The server only knows the Firebase uid, so "my options" must compare with it.
    const id = user?.uid ?? getOrCreateAnonymousUser();
    setUserId(id);
    userIdRef.current = id;

    if (!hasTrackedPageView.current) {
      trackPageView(questionId, id);
      hasTrackedPageView.current = true;
    }
  }, [questionId, user?.uid, isAuthLoading]);

  // Load evaluation history when questionId changes (not when solutions change)
  useEffect(() => {
    const id = userIdRef.current;
    if (!id) return;

    const loadEvaluationHistory = async () => {
      try {
        const response = await participantFetch(`/api/user-evaluations/${questionId}`);
        if (response.ok) {
          const data = await response.json();
          const evaluatedSet = new Set<string>(data.evaluatedOptionsIds || []);
          setAllEvaluatedIds(evaluatedSet);

          if (totalOptionsCount > 0 && evaluatedSet.size >= totalOptionsCount) {
            setAllOptionsEvaluated(true);
          }

          // Fetch individual evaluation scores for already-evaluated solutions
          setSolutions((currentSolutions) => {
            // Fetch individual evaluation scores for solutions already evaluated
            const evaluatedSolutionsInBatch = currentSolutions.filter(solution =>
              evaluatedSet.has(solution.statementId)
            );

            if (evaluatedSolutionsInBatch.length > 0) {
              Promise.all(
                evaluatedSolutionsInBatch.map(async (solution) => {
                  try {
                    const evalResponse = await participantFetch(
                      `/api/evaluations/${solution.statementId}`
                    );
                    if (evalResponse.ok) {
                      const evalData = await evalResponse.json();
                      if (evalData.evaluation?.evaluation !== undefined) {
                        return [solution.statementId, evalData.evaluation.evaluation as number] as const;
                      }
                    }
                  } catch (err) {
                    logError(err, {
                      operation: 'SolutionFeedClient.loadEvaluationHistory.fetchEvaluation',
                      metadata: { statementId: solution.statementId },
                    });
                  }
                  return null;
                })
              ).then((results) => {
                const scoresMap = new Map<string, number>();
                for (const result of results) {
                  if (result) {
                    scoresMap.set(result[0], result[1]);
                  }
                }
                setEvaluationScores(scoresMap);

                if (scoresMap.size > 0) {
                  window.dispatchEvent(new CustomEvent('evaluations-loaded', {
                    detail: { count: scoresMap.size, questionId }
                  }));
                }
              });
            }

            // Return unchanged solutions (we're just reading, not mutating)
            return currentSolutions;
          });
        }
      } catch (error) {
        logError(error, {
          operation: 'SolutionFeedClient.loadEvaluationHistory',
          metadata: { questionId },
        });
      }
    };

    loadEvaluationHistory();
  }, [questionId, totalOptionsCount]);

  // Listen for trigger events from SurveyNavigation
  useEffect(() => {
    if (!inSurveyContext) return;

    const handleTriggerAddSuggestion = () => {
      if (!canAdd) return;
      trackAddSolutionClick(questionId, userId);
      setShowSolutionPrompt(true);
    };

    const handleTriggerViewProgress = () => {
      setShowCompletionScreen(true);
    };

    window.addEventListener('trigger-add-suggestion', handleTriggerAddSuggestion);
    window.addEventListener('trigger-view-progress', handleTriggerViewProgress);

    return () => {
      window.removeEventListener('trigger-add-suggestion', handleTriggerAddSuggestion);
      window.removeEventListener('trigger-view-progress', handleTriggerViewProgress);
    };
  }, [inSurveyContext, questionId, userId, canAdd]);

  // Dispatch show-view-progress event when in survey context
  useEffect(() => {
    if (inSurveyContext) {
      const event = new CustomEvent('show-view-progress', {
        detail: { show: allEvaluatedIds.size > 0 && showViewProgressEnabled }
      });
      window.dispatchEvent(event);
    }
  }, [allEvaluatedIds.size, inSurveyContext, showViewProgressEnabled]);

  // Show solution prompt after completing minimum evaluations (if admin enabled)
  useEffect(() => {
    if (
      askAfterEvaluation &&
      !hasShownAfterEvalPrompt &&
      minEvaluationsForPrompt > 0 &&
      allEvaluatedIds.size >= minEvaluationsForPrompt
    ) {
      setHasShownAfterEvalPrompt(true);
      setShowSolutionPrompt(true);
    }
  }, [askAfterEvaluation, hasShownAfterEvalPrompt, minEvaluationsForPrompt, allEvaluatedIds.size]);

  // Show batch complete banner when all solutions in current batch are evaluated (survey context)
  useEffect(() => {
    if (
      inSurveyContext &&
      allBatchEvaluated &&
      bannerShownForBatchRef.current !== batchCount
    ) {
      bannerShownForBatchRef.current = batchCount;
      setShowBatchCompleteBanner(true);

      // Auto-scroll banner into view
      setTimeout(() => {
        bannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
    }
  }, [inSurveyContext, allBatchEvaluated, batchCount]);

  // Handle "Next Question" from banner
  const handleNextQuestion = useCallback(() => {
    window.dispatchEvent(new CustomEvent('trigger-next-question'));
  }, []);

  /**
   * Handle evaluation from SolutionCard
   */
  const handleEvaluate = async (solutionId: string, score: number) => {
    const previousScore = evaluationScores.get(solutionId);
    const wasAlreadyEvaluated = allEvaluatedIds.has(solutionId);

    try {
      // Optimistic update
      setEvaluationScores((prev) => {
        const newMap = new Map(prev);
        newMap.set(solutionId, score);
        return newMap;
      });
      setAllEvaluatedIds((prev) => new Set(prev).add(solutionId));

      // Call API
      const response = await participantFetch(`/api/evaluations/${solutionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evaluation: score,
          ...(surveyId ? { surveyId } : {}),
        }),
      });

      if (!response.ok) {
        if (response.status === 404) {
          // Solution no longer exists - remove it from the list
          setSolutions((prev) => prev.filter((s) => s.statementId !== solutionId));
          setError(t('This solution is no longer available and has been removed.'));

          return;
        }
        throw new Error('Failed to save evaluation');
      }

      trackEvaluation(questionId, userId, solutionId, score);

      if (!wasAlreadyEvaluated) {
        window.dispatchEvent(new CustomEvent('solution-evaluated', {
          detail: { solutionId, score, questionId }
        }));
      }

      const newTotalEvaluated = allEvaluatedIds.size + (wasAlreadyEvaluated ? 0 : 1);
      if (totalOptionsCount > 0 && newTotalEvaluated >= totalOptionsCount) {
        setAllOptionsEvaluated(true);
      }
    } catch (error) {
      logError(error, {
        operation: 'SolutionFeedClient.handleEvaluate',
        metadata: { questionId, solutionId, score },
      });
      // Revert optimistic update
      setEvaluationScores((prev) => {
        const newMap = new Map(prev);
        if (previousScore !== undefined) {
          newMap.set(solutionId, previousScore);
        } else {
          newMap.delete(solutionId);
        }
        return newMap;
      });
      if (!wasAlreadyEvaluated) {
        setAllEvaluatedIds((prev) => {
          const newSet = new Set(prev);
          newSet.delete(solutionId);
          return newSet;
        });
      }
      setError(t('Failed to save your evaluation. Please try again.'));
    }
  };

  /**
   * Fetch new batch of solutions
   */
  const handleGetNewBatch = async () => {
    if (isLoadingBatch || allOptionsEvaluated) return;

    trackNewBatchRequest(questionId, userId, batchCount + 1);

    setIsLoadingBatch(true);
    setError(null);

    try {
      const response = await participantFetch(`/api/statements/${questionId}/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          size: 6,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to fetch new batch');
      }

      const data = await response.json();

      if (data.solutions && data.solutions.length > 0) {
        setSolutions(data.solutions);
        setEvaluationScores(new Map());
        setShowBatchCompleteBanner(false);
        setBatchCount((prev) => prev + 1);
        setIsLastBatch(data.hasMore === false);
      } else {
        setAllOptionsEvaluated(true);
        setIsLastBatch(true);
      }
    } catch (error) {
      logError(error, {
        operation: 'SolutionFeedClient.handleGetNewBatch',
        metadata: { questionId, batchCount },
      });
      setError(t('Failed to load new solutions. Please try again.'));
    } finally {
      setIsLoadingBatch(false);
    }
  };

  /**
   * The participant pressed submit in "Add an answer". The answer is still
   * pending, yet it already counts: it unlocks rating and is included in the
   * participant's answer count. The cards are refreshed now, as the modal
   * closes — never later, when the result arrives under the participant's hands.
   */
  const handleAnswerSubmitted = async () => {
    setShowSolutionPrompt(false);
    setHasSubmittedSolution(true);
    const newCount = userSolutionCount + 1;
    setUserSolutionCount(newCount);

    if (inSurveyContext) {
      window.dispatchEvent(new CustomEvent('user-solution-count', {
        detail: { count: newCount, questionId }
      }));
    }

    setIsLoadingBatch(true);
    try {
      const response = await participantFetch(`/api/statements/${questionId}/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          size: 6,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        // Add to the cards on screen, never replace them: the fresh batch
        // leaves out what this participant already rated, so replacing would
        // shrink the list (5 cards → 2) and drop the ratings shown on it.
        const incoming: Statement[] = data.solutions ?? [];
        const shownIds = new Set(solutions.map((s) => s.statementId));
        if (incoming.some((s) => !shownIds.has(s.statementId))) {
          setSolutions((current) => appendNewSolutions(current, incoming));
          setBatchCount((prev) => prev + 1);
        }
      }
    } catch (error) {
      logError(error, {
        operation: 'SolutionFeedClient.handleAnswerSubmitted',
        metadata: { questionId },
      });
    } finally {
      setIsLoadingBatch(false);
    }
  };

  const handleCompletionClose = () => {
    setShowCompletionScreen(false);
  };

  const handleViewProgress = () => {
    setShowCompletionScreen(true);
  };

  return (
    <div
      className={styles.feed}
      style={cardColorIntensityStyle(mergedSettings?.cardColorIntensity)}
    >
      {/* Title: the rating ask names the question, so no separate question header here */}
      <header className={styles.titleBlock}>
        <h1 className={styles.title}>
          <span className={styles.titleLead}>
            {requiredRatings === 1 && t('You need to rate at least one answer to the question before moving to the next question')}
            {requiredRatings > 1 && tWithParams('You need to rate at least {{count}} answers to the question before moving to the next question', { count: requiredRatings })}
            {requiredRatings === 0 && t('Rate the answers others suggested to the question')}
          </span>
          <span className={styles.titleQuestion}>
            <InlineMarkdown text={question.statement} />
          </span>
        </h1>
        {getParagraphsText(question.paragraphs) && (
          <p className={styles.description}>
            <InlineMarkdown text={getParagraphsText(question.paragraphs)} />
          </p>
        )}
      </header>

      {/* Error message */}
      {error && (
        <div className={styles.error}>
          <p>{error}</p>
          <button onClick={() => setError(null)}>{t('Dismiss')}</button>
        </div>
      )}

      {/* Empty state */}
      {hasNoSolutions ? (
        <div className={styles.emptyState}>
          <h3>{t(canAdd ? 'No solutions yet' : 'No options yet')}</h3>
          {canAdd ? (
            <>
              <p>{t('Be the first to submit a solution!')}</p>
              <button
                className={styles.addSolutionButtonPrimary}
                onClick={() => {
                  trackAddSolutionClick(questionId, userId);
                  setShowSolutionPrompt(true);
                }}
              >
                {t('mc.addAnswer')}
              </button>
            </>
          ) : (
            <p>{t('Solutions will appear here once they are added.')}</p>
          )}
        </div>
      ) : (
        <>
          {/* Inline evaluation progress */}
          <EvaluationProgress
            evaluatedCount={evaluatedInBatch}
            totalCount={solutions.length}
          />

          {/* Solution cards list */}
          <div className={styles.solutions}>
            {solutions.map((solution) => (
              <SolutionCard
                key={solution.statementId}
                solution={solution}
                onEvaluate={handleEvaluate}
                currentScore={evaluationScores.get(solution.statementId)}
                ratingMode={resolveEvaluationScaleKey(question.statementSettings)}
              />
            ))}
          </div>

          {/* Inline "get more" pill button below solutions */}
          {inSurveyContext && (
            <div className={styles.inlineGetMore}>
              <button
                className={`${styles.getMorePill} ${allBatchEvaluated ? styles.getMorePillReady : ''}`}
                onClick={() => {
                  setShowBatchCompleteBanner(false);
                  handleGetNewBatch();
                }}
                disabled={
                  isLoadingBatch ||
                  !allBatchEvaluated ||
                  allOptionsEvaluated ||
                  (isLastBatch && allBatchEvaluated)
                }
              >
                {isLoadingBatch
                  ? t('Loading...')
                  : allOptionsEvaluated || (isLastBatch && allBatchEvaluated)
                    ? t('allDoneMessage')
                    : allBatchEvaluated
                      ? t('getMoreSuggestions')
                      : isLastBatch
                        ? t('rateToFinish')
                        : tWithParams(
                            (solutions.length - evaluatedInBatch) <= 2 ? 'rateToUnlockAlmost' : 'rateToUnlock',
                            { count: solutions.length - evaluatedInBatch }
                          )
                }
              </button>
            </div>
          )}

          {/* Survey context: show banner after all options are rated */}
          {inSurveyContext ? (
            showBatchCompleteBanner && (
              <div className={styles.batchCompleteBanner} ref={bannerRef}>
                <span className={styles.bannerEmoji}>🎉</span>
                <h3 className={styles.bannerTitle}>{t('batchCompleteTitle')}</h3>
                <p className={styles.bannerSubtitle}>
                  {tWithParams('batchCompleteSubtitle', { count: evaluatedInBatch })}
                </p>
                <button
                  className={styles.bannerPrimaryButton}
                  onClick={handleNextQuestion}
                >
                  {t('goToNextQuestion')}
                </button>
              </div>
            )
          ) : (
            /* Non-survey: show batch controls as before */
            <div className={styles.batchControls}>
              {allOptionsEvaluated ? (
                <>
                  <p className={styles.hint}>
                    {tWithParams('You have evaluated all {{count}} available options', { count: totalOptionsCount })}
                  </p>
                  <button
                    className={styles.batchButton}
                    onClick={handleViewProgress}
                  >
                    {t('View Results')}
                  </button>
                </>
              ) : (
                <>
                  <button
                    className={`${styles.batchButton} ${!allBatchEvaluated ? styles.disabled : ''}`}
                    onClick={handleGetNewBatch}
                    disabled={isLoadingBatch || !allBatchEvaluated}
                  >
                    {isLoadingBatch
                      ? t('Loading...')
                      : `${t('Get New Suggestions')} (${evaluatedInBatch}/${solutions.length} ${t('evaluated')})`
                    }
                  </button>
                  {!allBatchEvaluated && (
                    <p className={styles.hint}>
                      {t('Rate all suggestions above to get new ones')}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}

      {/* Action buttons - only show when NOT in survey context */}
      {!inSurveyContext && !hasNoSolutions && (
        <div className={styles.actionButtons}>
          {allEvaluatedIds.size > 0 && showViewProgressEnabled && (
            <button
              className={styles.viewProgressButton}
              onClick={handleViewProgress}
            >
              {t('View Progress')}
            </button>
          )}
          {canAdd && (
            <button
              className={styles.addSolutionButton}
              onClick={() => {
                trackAddSolutionClick(questionId, userId);
                setShowSolutionPrompt(true);
              }}
            >
              {t('mc.addAnswer')}
            </button>
          )}
        </div>
      )}

      {/* Social Feed - real-time activity */}
      <SocialFeed isActive={!hasNoSolutions} />

      {/* Add an answer — not mounted at all when adding is blocked */}
      {canAdd && (
        <SolutionPromptModal
          isOpen={showSolutionPrompt}
          onClose={() => setShowSolutionPrompt(false)}
          onSubmitted={handleAnswerSubmitted}
          question={{
            questionId,
            questionNumber,
            questionText: question.statement,
            questionDescription: getParagraphsText(question.paragraphs),
          }}
          author={{ userId, surveyId }}
          settings={resolveAnswerSettings(question, mergedSettings)}
          title={requiresSolution && !hasCheckedUserSolutions ? t('mc.addYourAnswerFirst') : t('mc.addAnswer')}
        />
      )}

      {/* Progress/Completion screen */}
      {showCompletionScreen && (
        <CompletionScreen
          questionId={questionId}
          userId={userId}
          participantCount={participantCount}
          solutionsEvaluated={allEvaluatedIds.size}
          hasSubmittedSolution={hasSubmittedSolution}
          onClose={handleCompletionClose}
        />
      )}

    </div>
  );
}
