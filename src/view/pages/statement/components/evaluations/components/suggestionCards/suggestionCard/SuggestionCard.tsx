import React, { FC, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Sparkles } from 'lucide-react';
import clsx from 'clsx';
import { logError } from '@/utils/errorHandling';

// Third Party

// Redux Store
import StatementChatMore from '../../../../chat/components/statementChatMore/StatementChatMore';
import CreateStatementModal from '../../../../createStatementModal/CreateStatementModal';
import Evaluation from '../../evaluation/Evaluation';
import SolutionMenu from '../../solutionMenu/SolutionMenu';
import EyeIcon from '@/assets/icons/eye.svg?react';
import EyeCrossIcon from '@/assets/icons/eyeCross.svg?react';
import CheckIcon from '@/assets/icons/checkIcon.svg?react';
import {
	removeStatementMainImage,
	toggleStatementHide,
} from '@/controllers/db/statements/setStatements';
import { changeStatementType } from '@/controllers/db/statements/changeStatementType';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import EditableStatement from '@/view/components/edit/EditableStatement';
import { hasParagraphsContent } from '@/utils/paragraphUtils';
import styles from './SuggestionCard.module.scss';
import { StatementType, Statement, isTheme } from '@freedi/shared-types';
import { useAuthorization } from '@/controllers/hooks/useAuthorization';
import JoinButtons from '@/view/pages/statement/components/joining/JoinButtons';
import Joined from '@/view/components/joined/Joined';
import CommunityBadge from '@/view/components/badges/CommunityBadge';
import AnchoredBadge from '@/view/components/badges/AnchoredBadge';
import UploadImage from '@/view/components/uploadImage/UploadImage';
import StatementImage from './StatementImage';
import IntegrateSuggestionsModal from '@/view/components/integrateSuggestions/IntegrateSuggestionsModal';
import RoomBadge from '@/view/components/roomBadge/RoomBadge';
import { useSelector } from 'react-redux';
import { creatorSelector } from '@/redux/creator/creatorSlice';
import { getCreatorDisplayName } from '@/helpers/getCreatorDisplayName';
import MergeBadge from './MergeBadge';
import YouTubeEmbed from './YouTubeEmbed';
import { extractYouTubeVideo } from '@/helpers/youtubeLinks';
import { useIsClamped } from './hasClampedContent';
import { useAnswerScoreInput } from '../../../../questionScreen/useAnswerScoreGate';
import { AnswerScoreGateContext } from '../../../../questionScreen/answerScoreGateContext';
import { canSeeScore, isQuestionResultsOff } from '../../../../questionScreen/canSeeScore';
import { resolveCardMarks } from './cardMarks';
import { isHostOfAnswer } from '@/helpers/answerModeration';
import { useAnswerHostContext } from '@/controllers/hooks/useAnswerVisibility';
import { isAnswerHeldByModeration } from '@freedi/shared-types';
import { useSynthesisAdminActions } from '@/view/components/atomic/molecules/GroupedSuggestionCard/useSynthesisAdminActions';

interface Props {
	statement: Statement | undefined;
	parentStatement?: Statement | undefined;
	/** Clusters (AI proposals / groups) that already represent this idea. When
	 *  present, the card shows a "Part of …" back-reference so a deduplicated
	 *  original surfaced via the "show originals" override still reads as
	 *  belonging to its proposal rather than as a loose duplicate. */
	memberOfClusters?: Statement[];
	/** An AI proposal (synthesis) shown among the answers: wears the AI mark
	 *  and gives admins the redraft / reverse actions in its menu. */
	isAiProposal?: boolean;
}

const SuggestionCard: FC<Props> = ({
	parentStatement,
	statement,
	memberOfClusters,
	isAiProposal = false,
}) => {
	// Hooks
	if (!parentStatement)
		logError(new Error('parentStatement is not defined'), {
			operation: 'suggestionCard.SuggestionCard.unknown',
		});

	const { t } = useTranslation();
	// Use parent's authorization instead of individual card authorization
	const { isAuthorized, isAdmin } = useAuthorization(parentStatement?.statementId);
	const answerHostContext = useAnswerHostContext();
	const creator = useSelector(creatorSelector);
	const enableJoining = parentStatement?.statementSettings?.joiningEnabled;
	const minJoinMembers = parentStatement?.statementSettings?.minJoinMembers;
	const maxJoinMembers = parentStatement?.statementSettings?.maxJoinMembers;
	const scoreInput = useAnswerScoreInput(statement, parentStatement);
	const canSeeMarks = canSeeScore(scoreInput);
	const showBadges =
		parentStatement?.evaluationSettings?.anchored?.differentiateBetweenAnchoredAndNot;
	const isAnchored = statement?.anchored === true;
	const anchorIcon = parentStatement?.evaluationSettings?.anchored?.anchorIcon;
	const anchorDescription = parentStatement?.evaluationSettings?.anchored?.anchorDescription;
	const anchorLabel = parentStatement?.evaluationSettings?.anchored?.anchorLabel;
	const synthesisActions = useSynthesisAdminActions(
		statement?.statementId ?? '',
		statement?.integratedOptions?.length ?? 0,
	);

	// Use Refs
	const elementRef = useRef<HTMLDivElement>(null);
	const textContainerRef = useRef<HTMLDivElement>(null);
	const descriptionRef = useRef<HTMLParagraphElement>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);

	// Early return if statement is not defined
	if (!statement) return null;

	// Join count/status indicators apply to activists only (min/max on joined[]).
	const joinedCount = statement?.joined?.length ?? 0;
	const isBelowMinimum =
		enableJoining && minJoinMembers !== undefined && joinedCount < minJoinMembers;
	const isAboveMinimum =
		enableJoining && minJoinMembers !== undefined && joinedCount >= minJoinMembers;
	// Note: exceeding max is handled by admin splitting into rooms, not by blocking joining
	const exceedsMaximum =
		enableJoining && maxJoinMembers !== undefined && joinedCount > maxJoinMembers;

	// Use States
	const [isEdit, setIsEdit] = useState(false);
	const [shouldShowAddSubQuestionModal, setShouldShowAddSubQuestionModal] = useState(false);
	const [isCardMenuOpen, setIsCardMenuOpen] = useState(false);
	const [isExpanded, setIsExpanded] = useState(false);

	// Image states
	const imageUrl = statement?.imagesURL?.main ?? '';
	const [image, setImage] = useState<string>(imageUrl);
	const [showImageUpload, setShowImageUpload] = useState(false);

	// Integration modal state
	const [showIntegrationModal, setShowIntegrationModal] = useState(false);

	// Real-time listener for image changes
	useEffect(() => {
		if (statement?.imagesURL?.main !== undefined) {
			setImage(statement.imagesURL.main);
		}
	}, [statement?.imagesURL?.main]);

	// Removed sortSubStatements call - sorting is handled at parent level in SuggestionCards

	// Statement-type colour used to paint this card's left border and text.
	// Dropped: on a list where every card is the same type it encoded nothing,
	// and it competed with the status rule for the same edge.

	// "Show more" appears only when the title or the body is really cut off. The
	// description is clamped independently of the title, so a short title with a
	// long body still needs it. Re-measured on resize and when fonts arrive.
	const isCutOff = useIsClamped(
		[textContainerRef, descriptionRef],
		isExpanded,
		`${statement?.statement ?? ''}|${statement?.description ?? ''}|${statement?.paragraphs?.length ?? 0}`,
	);
	const hasOverflow = isCutOff || isExpanded;

	async function handleSetOption() {
		try {
			if (statement?.statementType === StatementType.option) {
				const cancelOption = window.confirm('Are you sure you want to cancel this option?');
				if (!cancelOption) return;
			}

			const newType =
				statement?.statementType === StatementType.option
					? StatementType.statement
					: StatementType.option;

			const result = await changeStatementType(statement, newType, isAuthorized);
			if (!result.success && result.error) {
				alert(result.error);
			}
		} catch (error) {
			logError(error, { operation: 'suggestionCard.SuggestionCard.handleSetOption' });
		}
	}

	const statementAge = new Date().getTime() - statement.createdAt;
	// The chat bubble is governed by the parent's "Discussion chat" (hasChat)
	// toggle. Older questions predate that flag, so fall back to the
	// "Enable Sub-Conversations" (hasChildren) flag that used to gate it.
	const parentSettings = parentStatement?.statementSettings;
	const showChat = parentSettings?.hasChat ?? parentSettings?.hasChildren ?? false;

	function handleRightClick(e: React.MouseEvent) {
		e.preventDefault();
		setIsCardMenuOpen(!isCardMenuOpen);
	}

	// Block any clicks that might propagate to chat button
	function handleCardAreaClick(e: React.MouseEvent<HTMLDivElement>) {
		const target = e.target as HTMLElement;

		// If click is on the chat button or within it, let it proceed
		const chatButton = elementRef.current?.querySelector(
			'[data-testid="statement-chat-more-button"]',
		);
		if (chatButton && chatButton.contains(target)) {
			return; // Allow chat button clicks
		}

		// For all other clicks, make absolutely sure they don't bubble to parent handlers
		// and don't trigger any navigation
		if (target.closest('button') || target.closest('a') || target.closest('[role="button"]')) {
			// These are interactive elements, let them handle themselves
			return;
		}

		e.stopPropagation();
	}

	// Also handle pointer events to catch all interaction types
	function handleCardPointerDown(e: React.PointerEvent<HTMLDivElement>) {
		const target = e.target as HTMLElement;
		const chatButton = elementRef.current?.querySelector(
			'[data-testid="statement-chat-more-button"]',
		);

		// Don't block pointer events on the chat button
		if (chatButton && chatButton.contains(target)) {
			return;
		}

		// Text fields keep the browser's default: cancelling pointerdown there
		// stops the caret from being placed and a selection from being dragged,
		// so the card's own text could not be edited with the mouse.
		if (target.closest('input, textarea, select, [contenteditable="true"]')) {
			return;
		}

		// Block pointer events on non-interactive areas
		if (!target.closest('button') && !target.closest('a') && !target.closest('[role="button"]')) {
			e.preventDefault();
		}
	}

	const { showVotingWinner, showInResults } = resolveCardMarks(
		statement,
		parentStatement,
		canSeeMarks,
	);

	// While the automatic check holds an answer, only its host may restore it.
	const canUnhide = isAnswerHeldByModeration(statement)
		? isAdmin || isHostOfAnswer(statement, answerHostContext)
		: isAuthorized;

	function handleToggleHide(e: React.MouseEvent) {
		e.stopPropagation();
		toggleStatementHide(statement.statementId);
	}

	// Status is resolved to a single winner here rather than letting every
	// condition paint independently. See the channel table in the stylesheet:
	// hidden outranks voting winner outranks results winner outranks the join
	// warning, and only the top one claims the card's rule and wash.
	const statusModifier = statement.hide
		? styles['statement-evaluation-card--hidden']
		: showVotingWinner
			? styles['statement-evaluation-card--voted']
			: showInResults
				? styles['statement-evaluation-card--winner']
				: isBelowMinimum
					? styles['statement-evaluation-card--below-minimum']
					: '';

	// Own answer: mint chip + mint border; the face scale hides itself (Evaluation variant="card").
	const isOwnAnswer = !!creator?.uid && statement.creatorId === creator.uid;
	// A merged answer represents several originals (manual integration or
	// auto-merge both write isCluster + integratedOptions).
	const isMerged = statement.isCluster === true && (statement.integratedOptions?.length ?? 0) > 0;
	// Options are shown without an author name by design (getCreatorDisplayName
	// returns '' for them); the rater count lives in the results chips.
	const bylineText = getCreatorDisplayName(statement);

	const cardClassName = clsx(
		styles['statement-evaluation-card'],
		statusModifier,
		isOwnAnswer && styles['statement-evaluation-card--own'],
		statementAge < 10000 && styles['statement-evaluation-card--new'],
		isCardMenuOpen && styles['statement-evaluation-card--menu-open'],
		image && styles['statement-evaluation-card--with-photo'],
	);

	// Legacy inline paragraphs are rendered by EditableStatement; newer
	// statements keep their body in child paragraph statements and expose only
	// this cached preview.
	const descriptionPreview = hasParagraphsContent(statement.paragraphs)
		? ''
		: (statement.description ?? '').trim();

	const youTubeVideo = extractYouTubeVideo(statement.statement);
	const showBadgeRow = statement.hide || showVotingWinner;
	const showJoinRow = Boolean(enableJoining);
	const showMetaRow = (memberOfClusters && memberOfClusters.length > 0) || (showBadges ?? false);
	const showAddImage = !image && isAdmin;

	// Bottom row like Join: the chat as a small round button at the end. (Add
	// image lives in the card's menu.)
	const actionRow = showChat ? (
		<div className={styles.actionRow}>
			<div className={styles.chat}>
				<StatementChatMore statement={statement} variant="round" opensSheet />
			</div>
		</div>
	) : null;

	return (
		<div
			onContextMenu={(e) => handleRightClick(e)}
			onClick={handleCardAreaClick}
			onPointerDown={handleCardPointerDown}
			className={cardClassName}
			style={{
				pointerEvents: statement.hide && !isAuthorized && !canUnhide ? 'none' : 'auto',
			}}
			ref={elementRef}
			id={statement.statementId}
		>
			{/* Status badges (channel C3). In-flow, so an absent badge costs no
			    reserved space — the old floating pills hung off the card's top
			    edge and forced a margin + !important padding to make room. */}
			{showBadgeRow && (
				<div className={styles.badgeRow}>
					{statement.hide && (
						<button
							type="button"
							className={clsx(
								styles.statusBadge,
								styles['statusBadge--hidden'],
								canUnhide && styles['statusBadge--clickable'],
							)}
							onClick={canUnhide ? handleToggleHide : undefined}
							title={canUnhide ? t('Click to unhide') : t('Hidden from participants')}
							aria-label={canUnhide ? t('Unhide this card') : t('This card is hidden')}
						>
							<EyeCrossIcon />
							<span>{t('Hidden')}</span>
						</button>
					)}

					{showVotingWinner && (
						<span
							className={clsx(styles.statusBadge, styles['statusBadge--winner'])}
							title={t('Selected as the winning option')}
						>
							<CheckIcon />
							<span>{t('Selected')}</span>
						</span>
					)}
				</div>
			)}

			{/* Quick unhide button - appears on hover for admins on hidden cards */}
			{statement.hide && canUnhide && (
				<button
					type="button"
					className={styles.quickUnhideBtn}
					onClick={handleToggleHide}
					title={t('Unhide')}
					aria-label={t('Unhide this card')}
				>
					<EyeIcon />
				</button>
			)}

			{(isMerged || isAiProposal) && <MergeBadge cluster={statement} isAiProposal={isAiProposal} />}

			{isOwnAnswer && (
				<span className={styles.ownChip} data-testid="own-answer-chip">
					{t('Your answer')}
				</span>
			)}

			{/* Photo: a full-height column at the inline-start edge of the card (absolutely
			    placed, so it follows the text column's height instead of setting it).
			    Pressing it opens it full size. */}
			{image && (
				<StatementImage
					statement={statement}
					image={image}
					setImage={setImage}
					displayMode="thumb"
					onRemove={async () => {
						setImage('');
						await removeStatementMainImage(statement);
					}}
					isAdmin={isAdmin}
					fileInputRef={fileInputRef}
				/>
			)}

			{/* A YouTube link in the option text plays here; the link itself is hidden from the text. */}
			{youTubeVideo && <YouTubeEmbed embedUrl={youTubeVideo.embedUrl} />}
			<div className={styles.body}>
				<div className={styles.info}>
					<div className={clsx(styles.text, hasOverflow && styles.hasOverflow)}>
						<div
							className={`${styles.textContent} ${isExpanded ? styles.textContentExpanded : ''}`}
							ref={textContainerRef}
							onClick={(e) => {
								e.stopPropagation();
								e.preventDefault();
							}}
						>
							<EditableStatement
								statement={statement}
								multiline={true}
								forceEditing={isEdit}
								onSaveSuccess={() => setIsEdit(false)}
								onEditEnd={() => setIsEdit(false)}
								className={styles.editableCard}
								inputClassName={styles.editInput}
								saveButtonClassName={styles.editButtons}
								displayValue={youTubeVideo?.textWithoutLinks}
							/>
						</div>

						{/* Body preview. The rich body lives in child paragraph
						    statements; `description` is the cached ~200-char preview
						    of them, which is what a card should read rather than
						    querying the children. Only rendered when there are no
						    legacy `paragraphs` — EditableStatement already renders
						    those above, and showing both would duplicate the text. */}
						{descriptionPreview && (
							<p
								ref={descriptionRef}
								className={`${styles.description} ${isExpanded ? styles.descriptionExpanded : ''}`}
							>
								{descriptionPreview}
							</p>
						)}

						<button
							type="button"
							onClick={() => setIsExpanded(!isExpanded)}
							className={styles.showMore}
						>
							{isExpanded ? t('Show less') : t('Show more')}
						</button>
					</div>
					<div className={styles.menu}>
						<SolutionMenu
							statement={statement}
							isAuthorized={isAuthorized}
							isAdmin={isAdmin}
							canToggleHide={canUnhide}
							isCardMenuOpen={isCardMenuOpen}
							setIsCardMenuOpen={setIsCardMenuOpen}
							isEdit={isEdit}
							setIsEdit={setIsEdit}
							handleSetOption={handleSetOption}
							onIntegrate={() => setShowIntegrationModal(true)}
							onAddImage={showAddImage ? () => setShowImageUpload(true) : undefined}
							onRegenerateProposal={
								isAiProposal ? synthesisActions.handleRegenerateProposal : undefined
							}
							onReverseSynthesis={
								isAiProposal ? synthesisActions.handleReverseSynthesis : undefined
							}
						/>
					</div>
				</div>

				{/* Meta row (channel C4): identity facts, not lifecycle status. */}
				{showMetaRow && (
					<div className={styles.meta}>
						{memberOfClusters && memberOfClusters.length > 0 && (
							<div className={styles.memberRefs}>
								{memberOfClusters.map((cluster) => (
									<Link
										key={cluster.statementId}
										to={`/statement/${cluster.statementId}`}
										className={styles.memberRef}
										title={t('Part of: {title}').replace('{title}', cluster.statement)}
									>
										<Sparkles size={12} aria-hidden />
										<span className={styles.memberRefText}>
											{t('Part of: {title}').replace('{title}', cluster.statement)}
										</span>
									</Link>
								))}
							</div>
						)}
						{/* Badge for anchored/community statements */}
						{showBadges && (
							<div className={styles['badge-element']}>
								{isAnchored ? (
									<AnchoredBadge
										customIcon={anchorIcon}
										customDescription={anchorDescription}
										customLabel={anchorLabel}
									/>
								) : (
									<CommunityBadge />
								)}
							</div>
						)}
					</div>
				)}

				{/* Joining is a primary action and gets its own row. */}
				{showJoinRow && (
					<div className={styles.joinRow}>
						<Joined statement={statement} />
						{/* Room Badge - shows user's assigned room for this option */}
						<RoomBadge statementId={statement.statementId} />
						{/* Join count indicator — activists only */}
						{(minJoinMembers !== undefined || maxJoinMembers !== undefined) && (
							<span
								className={clsx(
									styles.joinIndicator,
									isBelowMinimum && styles['joinIndicator--warning'],
									isAboveMinimum && styles['joinIndicator--success'],
									exceedsMaximum && styles['joinIndicator--exceeds'],
								)}
							>
								<span className={styles.joinCount}>
									{joinedCount}
									{maxJoinMembers !== undefined && `/${maxJoinMembers}`}
								</span>{' '}
								{t('members')}
							</span>
						)}
						<JoinButtons statement={statement} parentStatement={parentStatement} />
					</div>
				)}

				{bylineText && <span className={styles.bylineText}>{bylineText}</span>}

				{/* Face circles, the action row, then (after you rate) the results
				    chips: one footer, the chips share the action row's line. */}
				<div className={styles.cardFooter}>
					<div className={styles['evolution-element']}>
						{isTheme(statement) ? (
							actionRow
						) : (
							<AnswerScoreGateContext.Provider
								value={{ answerId: statement.statementId, input: scoreInput }}
							>
								<Evaluation statement={statement} variant="card" compact footerSlot={actionRow} />
							</AnswerScoreGateContext.Provider>
						)}
					</div>
				</div>
				{shouldShowAddSubQuestionModal && (
					<CreateStatementModal
						allowedTypes={[StatementType.question]}
						parentStatement={statement}
						isOption={false}
						setShowModal={setShouldShowAddSubQuestionModal}
					/>
				)}
			</div>
			{/* Upload area for initial image upload */}
			{!image && showImageUpload && (
				<div className={styles.uploadArea}>
					<UploadImage
						statement={statement}
						fileInputRef={fileInputRef}
						image={image}
						setImage={(newImage) => {
							setImage(newImage);
							setShowImageUpload(false);
						}}
						isAdmin={isAdmin}
					/>
					<button onClick={() => setShowImageUpload(false)} className={styles.closeUploadBtn}>
						✕
					</button>
				</div>
			)}
			{/* Integration Modal */}
			{showIntegrationModal && parentStatement && (
				<IntegrateSuggestionsModal
					sourceStatementId={statement.statementId}
					parentStatementId={parentStatement.statementId}
					showScores={!isQuestionResultsOff(parentStatement, Date.now())}
					onClose={() => setShowIntegrationModal(false)}
					onSuccess={() => {
						setShowIntegrationModal(false);
					}}
				/>
			)}
		</div>
	);
};

// Memoized: cards only re-render when their own statement/parent props
// change, not on every store dispatch reaching the list container.
export default React.memo(SuggestionCard);
