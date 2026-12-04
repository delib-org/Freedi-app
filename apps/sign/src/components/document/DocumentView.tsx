'use client';
import { MAIN_APP_URL } from '@/lib/mainApp';

import AgreementJourney from './AgreementJourney';
import journeyStyles from './AgreementJourney.module.scss';
import { useState, useMemo, useEffect } from 'react';
import { useTranslation } from '@freedi/shared-i18n/next';
import { Signature } from '@/lib/firebase/queries';
import { Paragraph, StatementWithParagraphs, TextDirection, TocSettings, ExplanationVideoMode, FooterMode, DEFAULT_LOGO_URL, DEFAULT_BRAND_NAME, DEVELOPED_BY_URL, HeaderColors, DEFAULT_HEADER_COLORS } from '@/types';
import { SignUser } from '@/lib/utils/user';
import dynamic from 'next/dynamic';
import { resolveTextDirection } from '@/lib/utils/textDirection';
import { useRealtimeParagraphs } from '@/hooks/useParagraphSuggestions';
import { useRealtimeSignatureCounts } from '@/hooks/useRealtimeSignatureCounts';
import { calculateHeadingNumbers } from '@/utils/headingNumbering';
import { useHeatMapStore } from '@/store/heatMapStore';
import { useUIStore } from '@/store/uiStore';
import DocumentClient from './DocumentClient';
import { IdentityDisplayProvider } from '../providers/IdentityDisplayProvider';
import { IdentityDisplayMode } from '@/types/demographics';
import ResearchConsentBanner from '../shared/ResearchConsentBanner';
import SignButton from './SignButton';
import { hasWordings } from '@/lib/researchMode/view';

// Import ParagraphCard dynamically to prevent SSR hydration mismatches
const ParagraphCard = dynamic(() => import('../paragraph/ParagraphCard'), {
  ssr: false,
  loading: () => <div style={{ minHeight: '100px', background: 'var(--card-default, #f5f5f5)', borderRadius: '8px', margin: '1rem 0' }} />,
});
const InsertionPoint = dynamic(() => import('../paragraph/InsertionPoint'), {
  ssr: false,
});
const ResearchModeProvider = dynamic(() => import('../researchMode/ResearchModeProvider'));
const DocumentQuestions = dynamic(() => import('../researchMode/DocumentQuestions'), { ssr: false });
const ResearchWorkBar = dynamic(() => import('../researchMode/ResearchWorkBar'), { ssr: false });
const ResearchHeatMapSync = dynamic(() => import('../researchMode/ResearchHeatMapSync'), { ssr: false });
const FilteredParagraph = dynamic(() => import('../researchMode/FilteredParagraph'), { ssr: false });
const FamilyLine = dynamic(() => import('../researchMode/documents/FamilyLine'), { ssr: false });
const DraftBar = dynamic(() => import('../researchMode/documents/DraftBar'), { ssr: false });
import RejectButton from './RejectButton';
import SatisfactionScale from './SatisfactionScale';
import ExplanationButton from './ExplanationButton';
import ExplanationVideoOverlay from './ExplanationVideoOverlay';
import ProgressBar from './ProgressBar';
import UserAvatar from '../shared/UserAvatar';
import { TableOfContents, TocMobileMenu, useTocItems } from '../toc';
import VersionSelector from '../versions/VersionSelector';
import { AccessibilityWidget } from '../accessibility';
import styles from './DocumentView.module.scss';

interface DocumentViewProps {
  document: StatementWithParagraphs;
  paragraphs: Paragraph[];
  user: SignUser | null;
  userSignature: Signature | null;
  userEvaluations: Record<string, number>;
  commentCounts: Record<string, number>;
  suggestionCounts?: Record<string, number>;
  userInteractions?: string[];
  textDirection?: TextDirection;
  logoUrl?: string;
  brandName?: string;
  isAdmin?: boolean;
  tocSettings?: TocSettings;
  enableSuggestions?: boolean;
  /** Whether refinement workflow is enabled */
  enableRefinement?: boolean;
  /** When true, all interactions are frozen — the document is read-only for everyone */
  frozen?: boolean;
  /** When true, shows ghosted interaction buttons always (for elderly users / accessibility) */
  enhancedVisibility?: boolean;
  /** YouTube video URL for explanation video */
  explanationVideoUrl?: string;
  /** Video display mode: 'optional' (button only) or 'before_viewing' (blocking overlay) */
  explanationVideoMode?: ExplanationVideoMode;
  /** When true, headers (h1-h6) will show interaction buttons like other paragraphs */
  allowHeaderReactions?: boolean;
  /** Custom colors for each heading level */
  headerColors?: HeaderColors;
  /** When true, non-interactive paragraphs use normal text color instead of dimmed/disabled styling */
  nonInteractiveNormalStyle?: boolean;
  /** When true, automatically numbers headings hierarchically (1, 1.1, 1.1.1, etc.) */
  enableHeadingNumbering?: boolean;
  /** When true, users must sign in with Google to interact (comment, suggest, approve, sign) */
  requireGoogleLogin?: boolean;
  /** When true, hide display names in comments, suggestions, and interactions */
  hideUserIdentity?: boolean;
  /** How user identity is shown on interactions: anonymous pseudo-names, account name, or the name collected in the pre-form */
  identityDisplayMode?: IdentityDisplayMode;
  /** When true, shows signed/rejected counts to all users in the document footer */
  showSignatureCounts?: boolean;
  /** Footer behavior: 'sign' shows Sign/Reject buttons, 'satisfaction' shows a -1..1 satisfaction scale */
  footerMode?: FooterMode;
  /** When true, research logging is enabled and consent banner should be shown */
  enableResearchLogging?: boolean;
  /** When true, paragraphs show their wordings and arguments instead of the interaction bar */
  researchMode?: boolean;
}

interface ResearchScopeProps {
  on: boolean;
  documentId: string;
  isDocumentAdmin: boolean;
  children: React.ReactNode;
}

/** With the mode off it adds nothing around the page. */
function ResearchScope({ on, documentId, isDocumentAdmin, children }: ResearchScopeProps) {
  return on ? (
    <ResearchModeProvider documentId={documentId} isDocumentAdmin={isDocumentAdmin}>
      <ResearchHeatMapSync />
      {children}
    </ResearchModeProvider>
  ) : (
    <>{children}</>
  );
}

export default function DocumentView({
  document,
  paragraphs: initialParagraphs,
  user,
  userSignature,
  userEvaluations,
  commentCounts,
  suggestionCounts = {},
  userInteractions = [],
  textDirection = 'auto',
  logoUrl = DEFAULT_LOGO_URL,
  brandName = DEFAULT_BRAND_NAME,
  isAdmin = false,
  tocSettings,
  enableSuggestions = false,
  enableRefinement = false,
  frozen = false,
  enhancedVisibility = false,
  explanationVideoUrl = '',
  explanationVideoMode = 'optional',
  allowHeaderReactions = false,
  headerColors = DEFAULT_HEADER_COLORS,
  nonInteractiveNormalStyle = false,
  enableHeadingNumbering = false,
  requireGoogleLogin = false,
  hideUserIdentity = true,
  identityDisplayMode,
  showSignatureCounts = true,
  footerMode = 'sign',
  enableResearchLogging = false,
  researchMode = false,
}: DocumentViewProps) {
  const { t } = useTranslation();

  // Global "show all comments" toggle - force-open every paragraph's interaction bar
  const showAllInteractions = useUIStore((state) => state.showAllInteractions);
  const toggleShowAllInteractions = useUIStore((state) => state.toggleShowAllInteractions);

  // State to track if blocking video overlay has been dismissed
  const [videoOverlayDismissed, setVideoOverlayDismissed] = useState(false);

  // Real-time signature counts for showing inside Sign/Reject buttons
  const { signedCount, rejectedCount } = useRealtimeSignatureCounts(document.statementId);

  // Real-time paragraph updates - listens for admin-approved changes
  const paragraphs = useRealtimeParagraphs(document.statementId, initialParagraphs);

  // Sync real-time evaluation data into heat map store
  // Heat map uses -1 to 1 scale: (positive - negative) / total
  const updateApprovalValues = useHeatMapStore((state) => state.updateApprovalValues);
  useEffect(() => {
    const approvalMap: Record<string, number> = {};
    let hasValues = false;

    for (const p of paragraphs) {
      const pos = p.positiveEvaluations ?? 0;
      const neg = p.negativeEvaluations ?? 0;
      const total = pos + neg;

      if (total > 0) {
        const score = Math.round(((pos - neg) / total) * 100) / 100;
        approvalMap[p.paragraphId] = score;
        hasValues = true;
      }
    }

    if (hasValues) {
      updateApprovalValues(approvalMap);
    }
  }, [paragraphs, updateApprovalValues]);

  // Convert array to Set for O(1) lookup
  const userInteractionsSet = new Set(userInteractions);

  // Resolve text direction based on setting and content
  const paragraphContents = paragraphs.map((p) => p.content);
  const resolvedDirection = resolveTextDirection(textDirection, paragraphContents);

  // Calculate heading numbers if enabled
  const headingNumbers = useMemo(
    () => enableHeadingNumbering ? calculateHeadingNumbers(paragraphs) : new Map(),
    [paragraphs, enableHeadingNumbering]
  );

  // Extract TOC items from paragraphs
  const tocItems = useTocItems(paragraphs, tocSettings?.tocMaxLevel ?? 2, headingNumbers);

  // Determine if TOC should be shown
  const showToc = tocSettings?.tocEnabled && tocItems.length > 0;

  // Fallback for callers that only pass the legacy hideUserIdentity prop.
  // Admins always see real names (account mode), regardless of the public
  // anonymity setting — consistent with the admin panel.
  const resolvedIdentityMode: IdentityDisplayMode = isAdmin
    ? 'account'
    : identityDisplayMode ?? (hideUserIdentity ? 'anonymous' : 'account');

  return (
      <IdentityDisplayProvider
        documentId={document.statementId}
        mode={resolvedIdentityMode}
      >
      {document.agreementMeta && <a className={journeyStyles.backLink} href={`${MAIN_APP_URL}/statement/${document.agreementMeta.questionId}?tab=covenant`}>← {t('Back to the question')}</a>}
      {enableResearchLogging && (
        <ResearchConsentBanner topParentId={document.statementId} />
      )}
      <DocumentClient
        documentId={document.statementId}
        user={user}
        userSignature={userSignature}
        commentCounts={commentCounts}
        suggestionCounts={suggestionCounts}
        userInteractions={userInteractions}
        isAdmin={isAdmin}
        enableSuggestions={enableSuggestions}
        enableRefinement={enableRefinement}
        paragraphs={paragraphs}
        textDirection={resolvedDirection}
        requireGoogleLogin={requireGoogleLogin}
        hideUserIdentity={hideUserIdentity}
        headingNumbers={headingNumbers}
      >
        <ResearchScope on={researchMode} documentId={document.statementId} isDocumentAdmin={isAdmin}>
        <div
          className={`${styles.pageLayout} ${showToc ? styles.pageLayoutWithToc : ''}`}
          dir={resolvedDirection}
          data-text-dir={resolvedDirection}
        >
          {/* Desktop Table of Contents sidebar */}
          {showToc && (
            <TableOfContents
              items={tocItems}
              textDirection={resolvedDirection}
            />
          )}

          <div className={researchMode ? `${styles.container} ${styles.containerWide}` : styles.container}>
            {/* Top Bar with Logo and User Avatar */}
            <div className={styles.topBar}>
              {/* Mobile TOC hamburger menu */}
              {showToc && (
                <TocMobileMenu
                  items={tocItems}
                  textDirection={resolvedDirection}
                />
              )}
              <a href={`/doc/${document.statementId}`} className={styles.logo}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={logoUrl}
                  alt={brandName}
                  className={styles.logoImage}
                />
              </a>
              <div className={styles.topBarActions}>
                {!researchMode && <button
                  type="button"
                  className={`${styles.commentsToggle} ${showAllInteractions ? styles.commentsToggleActive : ''}`}
                  onClick={toggleShowAllInteractions}
                  aria-pressed={showAllInteractions}
                  title={showAllInteractions ? t('Hide all comments') : t('Show all comments')}
                  aria-label={showAllInteractions ? t('Hide all comments') : t('Show all comments')}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />
                  </svg>
                </button>}
                {isAdmin && (
                  <a href={`/doc/${document.statementId}/admin`} className={styles.adminButton}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
                      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1Z" />
                    </svg>
                    {t('admin') || 'Admin'}
                  </a>
                )}
                <UserAvatar
                  user={user}
                  documentId={document.statementId}
                  isAdmin={isAdmin}
                />
              </div>
            </div>

            {/* Document Header */}
            <header className={styles.header}>
          {document.researchIsDraft === true && (
            <DraftBar documentId={document.statementId} place="view" isDraft />
          )}
          {researchMode && <FamilyLine documentId={document.statementId} />}
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{document.statement}</h1>
            <VersionSelector documentId={document.statementId} />
          </div>

          {/* Progress indicator; in Research Mode paragraphs are not approved one by one */}
          {!researchMode && user && paragraphs.length > 0 && (
            <ProgressBar
              initialEvaluations={userEvaluations}
              totalParagraphs={paragraphs.length}
            />
          )}
        </header>

        {/* Frozen notice - interactions are paused by the admin */}
        {frozen && (
          <div className={styles.frozenBanner} role="status">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            <span>
              {t('Interactions are paused by the document admin. You can read the document, but commenting, suggesting, and signing are disabled.')}
            </span>
          </div>
        )}

        {researchMode && <ResearchWorkBar />}
        {researchMode && <DocumentQuestions />}

        {/* Paragraphs */}
        <main className={styles.content}>
          {paragraphs.length === 0 ? (
            <div className={styles.empty}>
              <p>{t('noParagraphsYet') || 'No paragraphs in this document yet.'}</p>
            </div>
          ) : (
            paragraphs.map((paragraph) => {
              if (paragraph.isInsertionPoint) {
                return frozen ? null : (
                  <InsertionPoint
                    key={paragraph.paragraphId}
                    paragraph={paragraph}
                    documentId={document.statementId}
                    isLoggedIn={!!user}
                    enableSuggestions={enableSuggestions}
                    hideUserIdentity={hideUserIdentity}
                    requireGoogleLogin={requireGoogleLogin}
                    isAnonymous={!user || user.isAnonymous}
                  />
                );
              }

              const isResearched = researchMode && hasWordings(paragraph);
              const card = (
                <ParagraphCard
                  key={paragraph.paragraphId}
                  paragraph={paragraph}
                  documentId={document.statementId}
                  userEvaluation={userEvaluations[paragraph.paragraphId]}
                  isLoggedIn={!!user}
                  isAdmin={isAdmin}
                  commentCount={commentCounts[paragraph.paragraphId] || 0}
                  suggestionCount={suggestionCounts[paragraph.paragraphId] || 0}
                  enableSuggestions={enableSuggestions}
                  hasInteracted={userInteractionsSet.has(paragraph.paragraphId)}
                  enhancedVisibility={enhancedVisibility}
                  allowHeaderReactions={allowHeaderReactions}
                  headerColors={headerColors}
                  nonInteractiveNormalStyle={nonInteractiveNormalStyle}
                  headingNumber={headingNumbers.get(paragraph.paragraphId)}
                  requireGoogleLogin={requireGoogleLogin}
                  isAnonymous={!user || user.isAnonymous}
                  // Its wordings replace the interaction bar
                  frozen={frozen || isResearched}
                />
              );

              return researchMode ? (
                <FilteredParagraph
                  key={paragraph.paragraphId}
                  paragraphId={paragraph.paragraphId}
                  hasWordings={isResearched}
                  text={paragraph.content}
                >
                  {card}
                </FilteredParagraph>
              ) : (
                card
              );
            })
          )}
            </main>

            {/* Sign/Reject buttons at bottom */}
            {paragraphs.length > 0 && !document.agreementMeta && (
              <footer className={researchMode ? `${styles.footer} ${styles.footerInPage}` : styles.footer}>
                <div className={styles.footerContent}>
                <div className={styles.signatureStatus}>
                  {frozen ? (
                    <p className={styles.unsignedStatus}>
                      {t('Interactions are currently paused by the document admin')}
                    </p>
                  ) : footerMode === 'satisfaction' ? (
                    !user ? (
                      <p className={styles.unsignedStatus}>
                        {t('signInToRate') || 'Sign in to rate this document'}
                      </p>
                    ) : userSignature?.satisfaction !== undefined ? (
                      <p className={styles.signedStatus}>
                        {t('satisfactionThankYou') || 'Thank you for your feedback!'}
                      </p>
                    ) : (
                      <p className={styles.unsignedStatus}>
                        {t('satisfactionQuestion') || 'What do you think about this proposal?'}
                      </p>
                    )
                  ) : !user ? (
                    <p className={styles.unsignedStatus}>
                      {t('signInToReview') || 'Sign in to review and sign this document'}
                    </p>
                  ) : userSignature ? (
                    <p className={styles.signedStatus}>
                      {userSignature.signed === 'signed' && (t('youHaveSigned') || 'You have signed this document')}
                      {userSignature.signed === 'rejected' && (t('youHaveRejected') || 'You have rejected this document')}
                      {userSignature.signed === 'viewed' && (t('youHaveViewed') || 'You have viewed this document')}
                    </p>
                  ) : (
                    <p className={styles.unsignedStatus}>
                      {researchMode ? t('researchMode.signHelp') : t('reviewAndSign') || 'Review all paragraphs and sign or reject the document'}
                    </p>
                  )}
                </div>

                {!frozen && (
                <div className={styles.signatureActions}>
                  {!user ? (
                    <a
                      href={`/login?redirect=/doc/${document.statementId}`}
                      className={styles.signButton}
                      style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      {footerMode === 'satisfaction'
                        ? (t('signInToRate') || 'Sign in to rate this document')
                        : (t('signInToSign') || 'Sign In to Sign')}
                    </a>
                  ) : footerMode === 'satisfaction' ? (
                    <SatisfactionScale currentScore={userSignature?.satisfaction} />
                  ) : (
                    <>
                      <RejectButton
                        isRejected={userSignature?.signed === 'rejected'}
                        count={showSignatureCounts ? rejectedCount : undefined}
                      />
                      <SignButton
                        isSigned={userSignature?.signed === 'signed'}
                        count={showSignatureCounts ? signedCount : undefined}
                      />
                    </>
                  )}
                </div>
                )}
                </div>
              </footer>
            )}

            {document.agreementMeta && <AgreementJourney questionId={document.agreementMeta.questionId} documentId={document.statementId}/> }
            {/* Developed by credit */}
            <div className={styles.developedBy}>
              {t('developedBy') || 'Developed by'}{' '}
              <a href={DEVELOPED_BY_URL} target="_blank" rel="noopener noreferrer">
                WizCol
              </a>
            </div>

            {/* Floating Explanation Video Button (optional mode only) */}
            {explanationVideoUrl && explanationVideoMode === 'optional' && (
              <ExplanationButton
                videoUrl={explanationVideoUrl}
                documentId={document.statementId}
              />
            )}

            {/* Blocking Video Overlay (before_viewing mode) */}
            {explanationVideoUrl && explanationVideoMode === 'before_viewing' && !videoOverlayDismissed && (
              <ExplanationVideoOverlay
                videoUrl={explanationVideoUrl}
                documentId={document.statementId}
                onDismiss={() => setVideoOverlayDismissed(true)}
              />
            )}

            {/* Accessibility Widget (IS 5568 compliance) */}
            <AccessibilityWidget documentId={document.statementId} />
          </div>
        </div>
        </ResearchScope>
      </DocumentClient>
      </IdentityDisplayProvider>
  );
}
