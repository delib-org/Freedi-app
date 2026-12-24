'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Statement, QuestionOverrideSettings, SurveyDemographicPage, UserDemographicQuestion, SurveyExplanationPage } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/next';
import { useAuth } from '@/components/auth/AuthProvider';
import { authedFetch } from '@/lib/api/authedFetch';
import { Survey, CreateSurveyRequest, DEFAULT_SURVEY_SETTINGS, SuggestionMode, DisplayMode } from '@/types/survey';
import QuestionPicker from './QuestionPicker';
import UnifiedFlowEditor from './UnifiedFlowEditor';
import ConfirmDialog from '@/components/shared/ConfirmDialog';
import { useQuestionRemoval } from './useQuestionRemoval';
import { dropRemovedQuestionIds } from './questionRemoval';
import CompletionMessageEditor from './CompletionMessageEditor';
import LanguageSelector from './LanguageSelector';
import { CreateQuestionModal } from './CreateQuestionModal';
import OpeningSlideManager from './OpeningSlideManager';
import CardColorIntensityControl from './CardColorIntensityControl';
import StakeholderCountField from './StakeholderCountField';
import { toWireTargetPopulation } from '@/lib/utils/targetPopulation';
import { logError } from '@/lib/utils/errorHandling';
import { UI } from '@/constants/common';
import styles from './Admin.module.scss';

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface SurveyFormProps {
  existingSurvey?: Survey;
  onSurveyUpdate?: (survey: Survey) => void;
}

/** Hosts WizCol Studio may send us back to (open-redirect guard). */
const RETURN_TO_HOSTS = ['studio.wizcol.com', 'wizcol-studio.web.app', 'wizcol-studio.firebaseapp.com', 'localhost'];

function safeReturnTo(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const allowed = RETURN_TO_HOSTS.some((h) => url.hostname === h);
    if (!allowed || !['https:', 'http:'].includes(url.protocol)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Form for creating or editing a survey
 */
export default function SurveyForm({ existingSurvey, onSurveyUpdate }: SurveyFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useTranslation();
  const { refreshToken } = useAuth();

  // Pre-seeded from WizCol Studio: `?questionId=` (an MC question already
  // created under the Studio top question), `?parentStatementId=` (that top
  // question) and `?returnTo=` (the Studio drawer to go back to after saving).
  const seedQuestionId = searchParams?.get('questionId') ?? null;
  const seedParentStatementId = searchParams?.get('parentStatementId') ?? null;
  const returnTo = safeReturnTo(searchParams?.get('returnTo'));

  const [title, setTitle] = useState(existingSurvey?.title || '');
  const [description, setDescription] = useState(existingSurvey?.description || '');
  const [selectedQuestions, setSelectedQuestions] = useState<Statement[]>([]);
  const [settings, setSettings] = useState(existingSurvey?.settings || DEFAULT_SURVEY_SETTINGS);
  const [questionSettings, setQuestionSettings] = useState<Record<string, QuestionOverrideSettings>>(
    existingSurvey?.questionSettings || {}
  );
  const [removedQuestionIds, setRemovedQuestionIds] = useState<string[]>(
    existingSurvey?.removedQuestionIds || []
  );
  const [defaultLanguage, setDefaultLanguage] = useState(existingSurvey?.defaultLanguage || '');
  const [forceLanguage, setForceLanguage] = useState(existingSurvey?.forceLanguage ?? false);
  const [demographicPages, setDemographicPages] = useState<SurveyDemographicPage[]>(
    existingSurvey?.demographicPages || []
  );
  const [explanationPages, setExplanationPages] = useState<SurveyExplanationPage[]>(
    existingSurvey?.explanationPages || []
  );
  const [completionMessage, setCompletionMessage] = useState<SurveyExplanationPage | undefined>(
    existingSurvey?.completionMessage
  );
  const [customDemographicQuestions, setCustomDemographicQuestions] = useState<UserDemographicQuestion[]>([]);
  const [showEmailSignup, setShowEmailSignup] = useState(existingSurvey?.showEmailSignup ?? true);
  const [customEmailTitle, setCustomEmailTitle] = useState(existingSurvey?.customEmailTitle || '');
  const [customEmailDescription, setCustomEmailDescription] = useState(existingSurvey?.customEmailDescription || '');
  const [showAllSolutionsLink, setShowAllSolutionsLink] = useState(existingSurvey?.showAllSolutionsLink ?? false);
  const [allSolutionsLinkLabel, setAllSolutionsLinkLabel] = useState(existingSurvey?.allSolutionsLinkLabel || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false);
  const [isCreateQuestionModalOpen, setIsCreateQuestionModalOpen] = useState(false);

  const [demographicsLoaded, setDemographicsLoaded] = useState(!existingSurvey);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [saveRetryTick, setSaveRetryTick] = useState(0);
  // Questions the number of stakeholders could not be set on (nobody running the survey administers them)
  const [populationSkipped, setPopulationSkipped] = useState(0);

  const isEditing = !!existingSurvey;
  const editingSurveyId = existingSurvey?.surveyId;
  // Loads run once per survey. Keyed on the id, not the object: every
  // autosave hands the parent a fresh survey, and re-running the loads on
  // that would refetch the questions under the admin's cursor.
  const initialQuestionIdsRef = useRef(existingSurvey?.questionIds ?? []);

  // Load existing questions when editing a survey
  const loadExistingQuestions = useCallback(async () => {
    const questionIds = initialQuestionIdsRef.current;
    if (!editingSurveyId || questionIds.length === 0) return;

    setIsLoadingQuestions(true);
    try {
      if (!(await refreshToken())) {
        router.push('/login?redirect=' + encodeURIComponent(window.location.pathname));
        return;
      }

      // Fetch each question by ID
      const questionPromises = questionIds.map(async (questionId) => {
        const response = await authedFetch(`/api/statements/${questionId}`);
        if (response.ok) {
          const data = await response.json();
          return data.statement as Statement;
        }
        return null;
      });

      const questions = await Promise.all(questionPromises);
      const validQuestions = questions.filter((q): q is Statement => q !== null);
      setSelectedQuestions(validQuestions);
    } catch (err) {
      logError(err, { operation: 'SurveyForm.loadExistingQuestions', metadata: { surveyId: editingSurveyId } });
    } finally {
      setIsLoadingQuestions(false);
    }
  }, [editingSurveyId, refreshToken, router]);

  useEffect(() => {
    loadExistingQuestions();
  }, [loadExistingQuestions]);

  // Load the Studio-seeded question (create mode only) and prefill the title.
  useEffect(() => {
    if (isEditing || !seedQuestionId) return;
    let cancelled = false;
    (async () => {
      setIsLoadingQuestions(true);
      try {
        const token = await refreshToken();
        if (!token) {
          router.push('/login?redirect=' + encodeURIComponent(window.location.pathname + window.location.search));
          return;
        }
        const response = await fetch(`/api/statements/${seedQuestionId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok || cancelled) return;
        const data = await response.json();
        const question = data.statement as Statement;
        setSelectedQuestions((prev) =>
          prev.some((q) => q.statementId === question.statementId) ? prev : [...prev, question]
        );
        setTitle((prev) => prev || question.statement);
      } catch (err) {
        logError(err, { operation: 'SurveyForm.loadSeedQuestion', statementId: seedQuestionId });
      } finally {
        if (!cancelled) setIsLoadingQuestions(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isEditing, seedQuestionId, refreshToken, router]);

  // Load existing demographic questions when editing a survey
  const loadDemographicQuestions = useCallback(async () => {
    if (!editingSurveyId) return;

    try {
      if (!(await refreshToken())) {
        router.push('/login?redirect=' + encodeURIComponent(window.location.pathname));
        return;
      }

      const response = await authedFetch(`/api/surveys/${editingSurveyId}/demographics`);

      if (response.ok) {
        const data = await response.json();
        if (data.questions && data.questions.length > 0) {
          setCustomDemographicQuestions(data.questions);
        }
      }
    } catch (err) {
      logError(err, { operation: 'SurveyForm.loadDemographicQuestions', metadata: { surveyId: editingSurveyId } });
    } finally {
      setDemographicsLoaded(true);
    }
  }, [editingSurveyId, refreshToken, router]);

  useEffect(() => {
    loadDemographicQuestions();
  }, [loadDemographicQuestions]);

  const buildSurveyData = (): CreateSurveyRequest => {
    // Clean up questionSettings to only include selected questions
    const cleanedQuestionSettings: Record<string, QuestionOverrideSettings> = {};
    const selectedIds = new Set(selectedQuestions.map((q) => q.statementId));
    for (const [questionId, overrides] of Object.entries(questionSettings)) {
      if (selectedIds.has(questionId)) {
        cleanedQuestionSettings[questionId] = overrides;
      }
    }

    return {
      title: title.trim(),
      description: description.trim() || undefined,
      questionIds: [...new Set(selectedQuestions.map((q) => q.statementId))],
      // 0 = the admin cleared the number; the server drops the key (JSON drops undefined)
      settings: { ...settings, targetPopulation: toWireTargetPopulation(settings.targetPopulation) },
      questionSettings: cleanedQuestionSettings,
      removedQuestionIds: dropRemovedQuestionIds(removedQuestionIds, [...selectedIds]),
      defaultLanguage: defaultLanguage || undefined,
      forceLanguage: forceLanguage || undefined,
      demographicPages: demographicPages,
      explanationPages: explanationPages,
      showEmailSignup: showEmailSignup,
      customEmailTitle: customEmailTitle.trim() || undefined,
      customEmailDescription: customEmailDescription.trim() || undefined,
      showAllSolutionsLink: showAllSolutionsLink,
      allSolutionsLinkLabel: allSolutionsLinkLabel.trim() || undefined,
      // null, not undefined: JSON drops undefined, and the server needs to hear "removed"
      completionMessage: completionMessage ?? null,
      parentStatementId: seedParentStatementId || existingSurvey?.parentStatementId || undefined,
    };
  };

  /** Saves the demographic questions; returns temp-id → real-id for new ones. */
  const saveDemographics = async (
    surveyId: string,
    pages: SurveyDemographicPage[],
    questions: UserDemographicQuestion[]
  ): Promise<Record<string, string>> => {
    if (questions.length === 0 && pages.length === 0) return {};

    const demographicsResponse = await authedFetch(
      `/api/surveys/${surveyId}/demographics`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          demographicPages: pages,
          questions: questions.map((q) => ({
            // Pass temp ID for new questions so API can map them
            questionId: (q.userQuestionId || '').startsWith('demo-q-') ? undefined : q.userQuestionId,
            tempId: (q.userQuestionId || '').startsWith('demo-q-') ? q.userQuestionId : undefined,
            question: q.question,
            type: q.type,
            options: q.options,
            order: q.order,
            required: q.required,
            allowOther: q.allowOther,
            // Range-specific fields
            min: q.min,
            max: q.max,
            step: q.step,
            minLabel: q.minLabel,
            maxLabel: q.maxLabel,
          })),
        }),
      }
    );

    if (!demographicsResponse.ok) {
      throw new Error('Failed to save demographic questions');
    }

    const data = await demographicsResponse.json();

    return (data.idMapping as Record<string, string> | undefined) ?? {};
  };

  // ---- Autosave (edit mode) ----------------------------------------------
  // Every change is written shortly after the admin stops touching the form.
  // Saves never overlap: one that comes due mid-save waits for it to finish.
  const surveyData = buildSurveyData();
  const autosaveSnapshot = JSON.stringify({ surveyData, customDemographicQuestions });
  const isHydrated = isEditing && !isLoadingQuestions && demographicsLoaded;
  const lastSavedSnapshotRef = useRef<string | null>(null);
  const isSavingRef = useRef(false);
  const pendingSaveRef = useRef(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRef = useRef({ surveyData, autosaveSnapshot, demographicPages, customDemographicQuestions });
  latestRef.current = { surveyData, autosaveSnapshot, demographicPages, customDemographicQuestions };
  // Read through refs so the save callback stays stable: a new identity
  // would re-run the unmount flush below and fire a pending save early.
  const callbacksRef = useRef({ onSurveyUpdate, refreshToken, router });
  callbacksRef.current = { onSurveyUpdate, refreshToken, router };

  const autosave = useCallback(async () => {
    if (!editingSurveyId) return;
    if (isSavingRef.current) {
      pendingSaveRef.current = true;

      return;
    }

    const { surveyData: data, autosaveSnapshot: snapshot, demographicPages: pages, customDemographicQuestions: questions } = latestRef.current;
    if (snapshot === lastSavedSnapshotRef.current) return;

    isSavingRef.current = true;
    setSaveStatus('saving');
    try {
      if (!(await callbacksRef.current.refreshToken())) {
        callbacksRef.current.router.push('/login?redirect=' + encodeURIComponent(window.location.pathname));

        return;
      }

      const response = await authedFetch(`/api/surveys/${editingSurveyId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      });

      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error || 'Failed to save survey');
      }

      const updatedSurvey = (await response.json()) as Survey & { targetPopulationSkipped?: number };
      setPopulationSkipped(updatedSurvey.targetPopulationSkipped ?? 0);
      const idMapping = await saveDemographics(editingSurveyId, pages, questions);

      lastSavedSnapshotRef.current = snapshot;
      setSaveStatus('saved');
      setError(null);

      // New demographic questions now have real ids; adopt them so the next
      // save updates those questions instead of creating them again.
      if (Object.keys(idMapping).length > 0) {
        setCustomDemographicQuestions((prev) =>
          prev.map((q) => {
            const realId = q.userQuestionId ? idMapping[q.userQuestionId] : undefined;

            return realId ? { ...q, userQuestionId: realId } : q;
          })
        );
        setDemographicPages((prev) =>
          prev.map((page) => ({
            ...page,
            customQuestionIds: page.customQuestionIds.map((id) => idMapping[id] || id),
          }))
        );
      }

      callbacksRef.current.onSurveyUpdate?.(updatedSurvey);
    } catch (err) {
      logError(err, { operation: 'SurveyForm.autosave', metadata: { surveyId: editingSurveyId } });
      setSaveStatus('error');
    } finally {
      isSavingRef.current = false;
      if (pendingSaveRef.current) {
        pendingSaveRef.current = false;
        // Re-run through the effect so it sees any state set above.
        setSaveRetryTick((tick) => tick + 1);
      }
    }
    // saveDemographics is a plain helper over its arguments
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingSurveyId]);

  useEffect(() => {
    if (!isHydrated) return;
    // The first settled state is what is already stored — nothing to save.
    if (lastSavedSnapshotRef.current === null) {
      lastSavedSnapshotRef.current = autosaveSnapshot;

      return;
    }
    if (autosaveSnapshot === lastSavedSnapshotRef.current) return;
    if (!title.trim()) {
      setSaveStatus('idle');

      return;
    }

    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      autosaveTimerRef.current = null;
      autosave();
    }, UI.AUTOSAVE_DELAY);
  }, [isHydrated, autosaveSnapshot, saveRetryTick, title, autosave]);

  // Leaving the editor with an edit still waiting on its timer: save it now.
  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
        autosave();
      }
    };
  }, [autosave]);

  // Warn before closing the tab while a change has not reached the database.
  useEffect(() => {
    if (!isEditing) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const dirty = isSavingRef.current
        || autosaveTimerRef.current !== null
        || (lastSavedSnapshotRef.current !== null && latestRef.current.autosaveSnapshot !== lastSavedSnapshotRef.current);
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isEditing]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Edit mode saves as you go; Enter in a field must not navigate away.
    if (isEditing) return;

    if (!title.trim()) {
      setError(t('titleRequired'));
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      if (!(await refreshToken())) {
        router.push('/login?redirect=' + encodeURIComponent(window.location.pathname));
        return;
      }

      const response = await authedFetch('/api/surveys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(surveyData),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to save survey');
      }

      const survey = await response.json();

      try {
        await saveDemographics(survey.surveyId, demographicPages, customDemographicQuestions);
      } catch (err) {
        logError(err, { operation: 'SurveyForm.handleSubmit.saveDemographics', metadata: { surveyId: survey.surveyId } });
      }

      if (returnTo) {
        const back = new URL(returnTo);
        back.searchParams.set('surveyId', survey.surveyId);
        window.location.assign(back.toString());
        return;
      }
      router.push(`/admin/surveys/${survey.surveyId}`);
    } catch (err) {
      logError(err, { operation: 'SurveyForm.handleSubmit' });
      setError(err instanceof Error ? err.message : 'Failed to save survey');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuestionsChange = (questions: Statement[]) => {
    setSelectedQuestions(questions);
    // Re-adding a question (picker, suggestions, search) takes it off the removed list
    setRemovedQuestionIds((prev) => dropRemovedQuestionIds(prev, questions.map((q) => q.statementId)));
  };

  const handleReorder = (reorderedQuestions: Statement[]) => {
    setSelectedQuestions(reorderedQuestions);
  };

  const { pendingQuestion, requestRemoval, confirmRemoval, cancelRemoval } = useQuestionRemoval({
    selectedQuestions,
    questionSettings,
    setSelectedQuestions,
    setQuestionSettings,
    setRemovedQuestionIds,
  });

  const handleQuestionSettingsChange = (
    questionId: string,
    overrides: QuestionOverrideSettings
  ) => {
    setQuestionSettings((prev) => ({
      ...prev,
      [questionId]: overrides,
    }));
  };

  const handleQuestionTextChange = async (questionId: string, newText: string) => {
    // Update local state immediately for responsive UI
    setSelectedQuestions((prev) =>
      prev.map((q) =>
        q.statementId === questionId ? { ...q, statement: newText } : q
      )
    );

    // Don't save empty text to database
    if (!newText.trim()) return;

    // Save to database
    try {
      if (!(await refreshToken())) return;

      // The survey lets its editors change the question even when they are
      // not admins of the question itself
      const surveyQuery = existingSurvey?.surveyId ? `?surveyId=${encodeURIComponent(existingSurvey.surveyId)}` : '';
      const response = await authedFetch(`/api/statements/${questionId}${surveyQuery}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ statement: newText }),
      });

      if (!response.ok) {
        logError(new Error('Failed to save question text'), {
          operation: 'SurveyForm.handleQuestionTextChange',
          statementId: questionId,
        });
      }
    } catch (err) {
      logError(err, {
        operation: 'SurveyForm.handleQuestionTextChange',
        statementId: questionId,
      });
    }
  };

  return (
    <form className={styles.surveyForm} onSubmit={handleSubmit}>
      <div className={styles.formHeader}>
        <h1>{isEditing ? t('editSurvey') : t('createSurvey')}</h1>
        <p>{isEditing ? t('editSurveyDescription') : t('createSurveyDescription')}</p>
      </div>

      {error && (
        <div className={styles.error}>
          <p>{error}</p>
        </div>
      )}

      {/* Step 1: Basic Info */}
      <div className={styles.formSection}>
        <h2 className={styles.sectionTitle}>{t('basicInfo')}</h2>

        <div className={styles.formGroup}>
          <label htmlFor="title">
            {t('surveyTitle')} <span aria-hidden="true">*</span>
          </label>
          <input
            id="title"
            type="text"
            className={styles.textInput}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('surveyTitlePlaceholder')}
            required
          />
        </div>

        <div className={styles.formGroup}>
          <label htmlFor="description">{t('surveyDescriptionLabel')}</label>
          <textarea
            id="description"
            className={styles.textArea}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('surveyDescriptionPlaceholder')}
          />
        </div>

        <StakeholderCountField
          value={settings.targetPopulation}
          onChange={(targetPopulation) => setSettings({ ...settings, targetPopulation })}
          surveyId={editingSurveyId}
          questionIds={selectedQuestions.map((q) => q.statementId)}
          isSaved={saveStatus === 'saved'}
          skippedCount={populationSkipped}
        />

        {/* Opening Slide Settings */}
        {existingSurvey && onSurveyUpdate && (
          <div className={styles.formGroup}>
            <h3 style={{ marginBottom: '0.5rem' }}>{t('openingSlide')}</h3>
            <OpeningSlideManager survey={existingSurvey} onUpdate={onSurveyUpdate} />
          </div>
        )}
      </div>

      {/* Step 2: Select Questions */}
      <div className={styles.formSection}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h2 className={styles.sectionTitle} style={{ marginBottom: 0 }}>{t('selectQuestions')}</h2>
          <button
            type="button"
            className={styles.createButton}
            onClick={() => setIsCreateQuestionModalOpen(true)}
            style={{ padding: '0.5rem 1rem', fontSize: '0.875rem' }}
          >
            {t('createNewQuestion') || '+ Create New Question'}
          </button>
        </div>
        {isLoadingQuestions ? (
          <div className={styles.loadingQuestions}>
            <div className={styles.spinner} />
            <p>{t('loadingQuestions')}</p>
          </div>
        ) : (
          <QuestionPicker
            selectedQuestions={selectedQuestions}
            onQuestionsChange={handleQuestionsChange}
            onRemoveQuestion={requestRemoval}
            removedQuestionIds={dropRemovedQuestionIds(
              removedQuestionIds,
              selectedQuestions.map((q) => q.statementId)
            )}
          />
        )}
      </div>

      <ConfirmDialog
        isOpen={pendingQuestion !== null}
        title={t('removeQuestionFromSurvey')}
        message={t('removeQuestionConfirmMessage')}
        confirmLabel={t('remove')}
        cancelLabel={t('cancel')}
        onConfirm={confirmRemoval}
        onCancel={cancelRemoval}
      />

      {/* Create Question Modal */}
      <CreateQuestionModal
        isOpen={isCreateQuestionModalOpen}
        onClose={() => setIsCreateQuestionModalOpen(false)}
        onQuestionCreated={(question, initialSettings) => {
          // The modal closes itself — after its pictures upload, when it has any
          setSelectedQuestions((prev) => [...prev, question]);
          if (initialSettings) handleQuestionSettingsChange(question.statementId, initialSettings);
        }}
        defaultParentId={selectedQuestions.length > 0 ? selectedQuestions[0].parentId : undefined}
      />

      {/* Step 3: Unified Flow Editor (Questions, Demographics, Explanations) */}
      {!isLoadingQuestions && (
        <div className={styles.formSection}>
          <h2 className={styles.sectionTitle}>{t('surveyFlow') || 'Survey Flow'}</h2>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
            {t('dragToReorderFlow') || 'Drag to reorder questions, demographics, and explanations. Click to expand settings.'}
          </p>
          <UnifiedFlowEditor
            questions={selectedQuestions}
            demographicPages={demographicPages}
            explanationPages={explanationPages}
            customDemographicQuestions={customDemographicQuestions}
            surveySettings={settings}
            questionSettings={questionSettings}
            onQuestionsChange={handleReorder}
            onDemographicPagesChange={setDemographicPages}
            onExplanationPagesChange={setExplanationPages}
            onCustomDemographicQuestionsChange={setCustomDemographicQuestions}
            onQuestionSettingsChange={handleQuestionSettingsChange}
            onQuestionTextChange={handleQuestionTextChange}
            onRemoveQuestion={requestRemoval}
            surveyId={existingSurvey?.surveyId}
          />
          <CompletionMessageEditor
            message={completionMessage}
            surveyId={existingSurvey?.surveyId}
            onChange={setCompletionMessage}
          />
        </div>
      )}

      {/* Step 4: Survey-Level Settings */}
      <div className={styles.formSection}>
        <h2 className={styles.sectionTitle}>{t('surveySettings')}</h2>

        <div className={styles.formGroup}>
          <div className={styles.testModeToggle}>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={settings.allowSkipping}
                onChange={(e) =>
                  setSettings({ ...settings, allowSkipping: e.target.checked })
                }
              />
              <span className={styles.toggleSlider}></span>
            </label>
            <span className={styles.toggleLabel}>{t('allowSkipping')}</span>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
            {t('allowSkippingNote') || 'When enabled, overrides all per-question skip settings'}
          </p>
        </div>

        <div className={styles.formGroup}>
          <div className={styles.testModeToggle}>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={settings.allowReturning}
                onChange={(e) =>
                  setSettings({ ...settings, allowReturning: e.target.checked })
                }
              />
              <span className={styles.toggleSlider}></span>
            </label>
            <span className={styles.toggleLabel}>{t('allowReturning')}</span>
          </div>
        </div>

        <div className={styles.formGroup}>
          <label htmlFor="minEvaluations">{t('minEvaluationsPerQuestion')}</label>
          <input
            id="minEvaluations"
            type="number"
            className={styles.textInput}
            value={settings.minEvaluationsPerQuestion}
            onChange={(e) =>
              setSettings({
                ...settings,
                minEvaluationsPerQuestion: parseInt(e.target.value) || 3,
              })
            }
            min={1}
            max={10}
            style={{ width: '100px' }}
          />
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
            {t('minEvaluationsNote') || 'Default for all questions. Can be overridden per question.'}
          </p>
        </div>

        <div className={styles.formGroup}>
          <div className={styles.testModeToggle}>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={settings.allowParticipantsToAddSuggestions || false}
                onChange={(e) =>
                  setSettings({ ...settings, allowParticipantsToAddSuggestions: e.target.checked })
                }
              />
              <span className={styles.toggleSlider}></span>
            </label>
            <span className={styles.toggleLabel}>
              {t('allowParticipantsToAddSuggestions') || 'Allow participants to add answers'}
            </span>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
            {t('allowSuggestionsNote') || 'Default for all questions. Each question can override it.'}{' '}
            {t('Questions set to "Admin options only" stay closed either way.')}
          </p>
        </div>

        {/* Suggestion Mode - controls UX when adding new suggestions */}
        <div className={styles.formGroup}>
          <label className={styles.groupLabel}>{t('suggestionMode') || 'Suggestion Mode'}</label>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
            {t('suggestionModeDescription') || 'Controls how easy it is for users to add new answers vs. merging with existing ones'}
          </p>
          <div className={styles.radioGroup}>
            <label className={styles.radioOption}>
              <input
                type="radio"
                name="suggestionMode"
                value={SuggestionMode.encourage}
                checked={settings.suggestionMode === SuggestionMode.encourage}
                onChange={() => setSettings({ ...settings, suggestionMode: SuggestionMode.encourage })}
              />
              <div className={styles.radioContent}>
                <span className={styles.radioLabel}>{t('suggestionModeEncourage') || 'Encourage New Ideas'}</span>
                <span className={styles.radioDescription}>
                  {t('suggestionModeEncourageDesc') || '"Add as New" is primary. Easy for users to contribute unique suggestions.'}
                </span>
              </div>
            </label>
            <label className={styles.radioOption}>
              <input
                type="radio"
                name="suggestionMode"
                value={SuggestionMode.balanced}
                checked={settings.suggestionMode === SuggestionMode.balanced}
                onChange={() => setSettings({ ...settings, suggestionMode: SuggestionMode.balanced })}
              />
              <div className={styles.radioContent}>
                <span className={styles.radioLabel}>{t('suggestionModeBalanced') || 'Balanced'}</span>
                <span className={styles.radioDescription}>
                  {t('suggestionModeBalancedDesc') || 'Both options shown equally. Users choose freely between adding new or merging.'}
                </span>
              </div>
            </label>
            <label className={styles.radioOption}>
              <input
                type="radio"
                name="suggestionMode"
                value={SuggestionMode.restrict}
                checked={(settings.suggestionMode === SuggestionMode.restrict) || !settings.suggestionMode}
                onChange={() => setSettings({ ...settings, suggestionMode: SuggestionMode.restrict })}
              />
              <div className={styles.radioContent}>
                <span className={styles.radioLabel}>{t('suggestionModeRestrict') || 'Encourage Merging'}</span>
                <span className={styles.radioDescription}>
                  {t('suggestionModeRestrictDesc') || '"Merge" is primary with confirmation for new. Consolidates similar ideas.'}
                </span>
              </div>
            </label>
          </div>
        </div>

        {/* Automatic AI handling of submissions (survey defaults; overridable per question) */}
        <div className={styles.formGroup}>
          <div className={styles.testModeToggle}>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={settings.autoSplitMultiSuggestions ?? false}
                onChange={(e) =>
                  setSettings({ ...settings, autoSplitMultiSuggestions: e.target.checked })
                }
              />
              <span className={styles.toggleSlider}></span>
            </label>
            <span className={styles.toggleLabel}>
              {t('autoSplitMultiSuggestions') || 'Split multi-answer submissions automatically'}
            </span>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
            {t('autoSplitMultiSuggestionsHint') || 'When one submission holds several answers, add each as its own answer without asking the participant.'}
          </p>
        </div>

        <div className={styles.formGroup}>
          <div className={styles.testModeToggle}>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={settings.autoMergeSimilar ?? false}
                onChange={(e) =>
                  setSettings({ ...settings, autoMergeSimilar: e.target.checked })
                }
              />
              <span className={styles.toggleSlider}></span>
            </label>
            <span className={styles.toggleLabel}>
              {t('autoMergeSimilar') || 'Merge similar answers automatically'}
            </span>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
            {t('autoMergeSimilarHint') || 'When a similar answer already exists, merge into it without asking and count the participant as agreeing (+1) with the merged answer.'}
          </p>
        </div>
      </div>

      {/* Synthesis Settings */}
      <div className={styles.formSection}>
        <h2 className={styles.sectionTitle}>{t('synthesisSettings') || 'AI Synthesis'}</h2>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
          {t('synthesisSettingsDescription') || 'Live synthesis automatically merges near-duplicate options into clusters as participants vote. Enabled by default for Mass-Consensus questions.'}
        </p>

        <div className={styles.formGroup}>
          <div className={styles.testModeToggle}>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={
                  typeof (settings as unknown as Record<string, unknown>)['liveSynthEnabled'] === 'boolean'
                    ? Boolean((settings as unknown as Record<string, unknown>)['liveSynthEnabled'])
                    : true
                }
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    liveSynthEnabled: e.target.checked,
                  } as typeof settings)
                }
              />
              <span className={styles.toggleSlider}></span>
            </label>
            <span className={styles.toggleLabel}>
              {t('liveSynthEnabledForSurvey') || 'Auto-synthesis enabled for this survey'}
            </span>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
            {t('liveSynthSurveyNote') || 'Master kill switch. When off, no question in this survey will auto-synthesize regardless of per-question setting.'}
          </p>
        </div>

        <div className={styles.formGroup}>
          <div className={styles.testModeToggle}>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={
                  (settings as unknown as Record<string, unknown>)['synthesisModelTier'] === 'premium'
                }
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    synthesisModelTier: e.target.checked ? 'premium' : 'standard',
                  } as typeof settings)
                }
              />
              <span className={styles.toggleSlider}></span>
            </label>
            <span className={styles.toggleLabel}>
              {t('synthesisPremiumModel') || 'Use premium AI model for answers'}
            </span>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
            {t('synthesisPremiumModelNote') || 'Off (standard) by default — cheaper and merges answers safely. Turn on for a high-stakes survey to use the premium model: tighter answers and slightly better duplicate detection (mainly in Hebrew), at higher cost.'}
          </p>
        </div>
      </div>

      {/* Display Mode Toggle */}
      <div className={styles.formSection}>
        <h2 className={styles.sectionTitle}>{t('displayMode') || 'Display Mode'}</h2>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
          {t('displayModeDescription') || 'Choose how participants see and evaluate answers'}{' '}
          {t('displayModeDefaultNote') || 'Default for all questions. Each question can override it.'}
        </p>

        <div className={styles.formGroup}>
          <div className={styles.radioGroup}>
            <label className={styles.radioOption}>
              <input
                type="radio"
                name="displayMode"
                value={DisplayMode.swipe}
                checked={(settings.displayMode === DisplayMode.swipe) || !settings.displayMode}
                onChange={() => setSettings({ ...settings, displayMode: DisplayMode.swipe })}
              />
              <div className={styles.radioContent}>
                <span className={styles.radioLabel}>{t('displayModeSwipe') || 'Swipe (Tinder-style)'}</span>
                <span className={styles.radioDescription}>
                  {t('displayModeSwipeDesc') || 'One card at a time. Users swipe or tap buttons to rate each answer.'}
                </span>
              </div>
            </label>
            <label className={styles.radioOption}>
              <input
                type="radio"
                name="displayMode"
                value={DisplayMode.classic}
                checked={settings.displayMode === DisplayMode.classic}
                onChange={() => setSettings({ ...settings, displayMode: DisplayMode.classic })}
              />
              <div className={styles.radioContent}>
                <span className={styles.radioLabel}>{t('displayModeClassic') || 'Classic (Multi-card)'}</span>
                <span className={styles.radioDescription}>
                  {t('displayModeClassicDesc') || 'Card stack with swipe left/right. Shows batch progress and card stack preview.'}
                </span>
              </div>
            </label>
          </div>
        </div>

        <div className={styles.formGroup}>
          <CardColorIntensityControl
            value={settings.cardColorIntensity}
            onChange={(cardColorIntensity) => setSettings({ ...settings, cardColorIntensity })}
          />
        </div>

        <div className={styles.formGroup}>
          <div className={styles.testModeToggle}>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                aria-labelledby="soundEffectsLabel"
                aria-describedby="soundEffectsHint"
                checked={settings.soundEffects !== false}
                onChange={(e) => setSettings({ ...settings, soundEffects: e.target.checked })}
              />
              <span className={styles.toggleSlider}></span>
            </label>
            <span id="soundEffectsLabel" className={styles.toggleLabel}>
              {t('soundEffects')}
            </span>
          </div>
          <p id="soundEffectsHint" className={styles.hint}>
            {t('soundEffectsHint')}
          </p>
        </div>
      </div>

      {/* Email Signup Settings */}
      <div className={styles.formSection}>
        <h2 className={styles.sectionTitle}>{t('emailSignupCustomization')}</h2>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
          {t('emailSignupCustomizationDescription')}
        </p>

        <div className={styles.formGroup}>
          <div className={styles.testModeToggle}>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={showEmailSignup}
                onChange={(e) => setShowEmailSignup(e.target.checked)}
              />
              <span className={styles.toggleSlider}></span>
            </label>
            <span className={styles.toggleLabel}>{t('showEmailSignup')}</span>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
            {t('showEmailSignupDescription')}
          </p>
        </div>

        {showEmailSignup && (
          <>
            <div className={styles.formGroup}>
              <label htmlFor="customEmailTitle">{t('emailSignupTitle')}</label>
              <input
                id="customEmailTitle"
                type="text"
                className={styles.textInput}
                value={customEmailTitle}
                onChange={(e) => setCustomEmailTitle(e.target.value)}
                placeholder={t('stayUpdated')}
              />
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                {t('leaveBlankForDefault')}
              </p>
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="customEmailDescription">{t('emailSignupDescriptionLabel')}</label>
              <textarea
                id="customEmailDescription"
                className={styles.textArea}
                value={customEmailDescription}
                onChange={(e) => setCustomEmailDescription(e.target.value)}
                placeholder={t('emailSignupDescription')}
              />
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                {t('leaveBlankForDefault')}
              </p>
            </div>
          </>
        )}

        <div className={styles.formGroup}>
          <div className={styles.testModeToggle}>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={showAllSolutionsLink}
                onChange={(e) => setShowAllSolutionsLink(e.target.checked)}
              />
              <span className={styles.toggleSlider}></span>
            </label>
            <span className={styles.toggleLabel}>{t('showAllSolutionsLink')}</span>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
            {t('showAllSolutionsLinkDescription')}
          </p>
        </div>

        {showAllSolutionsLink && (
          <div className={styles.formGroup}>
            <label htmlFor="allSolutionsLinkLabel">{t('allSolutionsLinkLabel')}</label>
            <input
              id="allSolutionsLinkLabel"
              type="text"
              className={styles.textInput}
              value={allSolutionsLinkLabel}
              onChange={(e) => setAllSolutionsLinkLabel(e.target.value)}
              placeholder={t('seeAllSolutions')}
            />
            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              {t('leaveBlankForDefault')}
            </p>
          </div>
        )}
      </div>

      {/* Step 5: Language Settings */}
      <div className={styles.formSection}>
        <h2 className={styles.sectionTitle}>{t('languageSettings') || 'Language Settings'}</h2>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
          {t('languageSettingsDescription') || 'Set the default language for this survey. RTL languages (Hebrew, Arabic) will automatically use right-to-left layout.'}
        </p>

        <div className={styles.languageSettings}>
          <div className={styles.formGroup}>
            <label>{t('defaultLanguage') || 'Default Language'}</label>
            <LanguageSelector
              currentLanguage={defaultLanguage}
              onChange={setDefaultLanguage}
            />
          </div>

          {defaultLanguage && (
            <div className={styles.forceLanguageRow}>
              <label className={styles.toggleSwitch}>
                <input
                  id="forceLanguage"
                  type="checkbox"
                  checked={forceLanguage}
                  onChange={(e) => setForceLanguage(e.target.checked)}
                />
                <span className={styles.toggleSlider}></span>
              </label>
              <label htmlFor="forceLanguage" className={styles.forceLanguageLabel}>
                <span className={styles.forceLanguageTitle}>
                  {t('forceSurveyLanguage') || 'Force survey language'}
                </span>
                <span className={styles.forceLanguageDescription}>
                  {t('forceSurveyLanguageDescription') || 'When enabled, all participants will see the survey in the selected language, overriding their browser preferences.'}
                </span>
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Actions */}
      {isEditing ? (
        <div className={styles.formActions}>
          <span className={styles.autosaveStatus} role="status" aria-live="polite">
            {saveStatus === 'saving' && t('saving')}
            {saveStatus === 'saved' && t('allChangesSaved')}
            {saveStatus === 'error' && (
              <>
                <span className={styles.autosaveStatusError}>{t('saveFailed')}</span>
                <button type="button" className={styles.cancelButton} onClick={() => autosave()}>
                  {t('retry')}
                </button>
              </>
            )}
            {saveStatus === 'idle' && !title.trim() && t('titleRequired')}
          </span>
          <Link href="/admin/surveys" className={styles.cancelButton}>
            {t('backToSurveys')}
          </Link>
        </div>
      ) : (
        <div className={styles.formActions}>
          {/* The create button is disabled without a title; say why, right beside it */}
          <span className={styles.autosaveStatus} role="status" aria-live="polite">
            {!title.trim() && t('titleRequired')}
          </span>
          <Link href="/admin/surveys" className={styles.cancelButton}>
            {t('cancel')}
          </Link>
          <button
            type="submit"
            className={styles.submitButton}
            disabled={isSubmitting || !title.trim()}
          >
            {isSubmitting ? t('saving') : t('createSurvey')}
          </button>
        </div>
      )}
    </form>
  );
}
