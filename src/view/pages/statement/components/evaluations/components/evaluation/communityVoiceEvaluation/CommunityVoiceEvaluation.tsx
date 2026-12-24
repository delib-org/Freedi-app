import { FC, ReactNode, useState, useEffect } from 'react';
import styles from './CommunityVoiceEvaluation.module.scss';
import { communityVoiceOptions, CommunityVoiceOption } from './CommunityVoiceEvaluationModel';
import { setEvaluationToDB } from '@/controllers/db/evaluation/setEvaluation';
import { useAppSelector } from '@/controllers/hooks/reduxHooks';
import { useUserConfig } from '@/controllers/hooks/useUserConfig';
import { evaluationSelector } from '@/redux/evaluations/evaluationsSlice';
import { Statement } from '@freedi/shared-types';
import { useAuthentication } from '@/controllers/hooks/useAuthentication';
import { useDecreaseLearningRemain } from '@/controllers/hooks/useDecreaseLearningRemain';
import { Tooltip } from '@/view/components/tooltip/Tooltip';
import { useSelector } from 'react-redux';
import { statementSelectorById } from '@/redux/statements/statementsSlice';
import { ResultsStrip } from '@/view/components/atomic/molecules/ResultsStrip';
import { EvaluationCircle, EvaluationCircleRow } from '../shared/EvaluationCircle';
import type { EvaluationVariant } from '../Evaluation';
import ScoreRevealHint from '../shared/ScoreRevealHint';
import CardEvaluationLayout from '../shared/CardEvaluationLayout';
import { useCardAnswerScoreGate } from '../../../../questionScreen/useAnswerScoreGate';

interface CommunityVoiceEvaluationProps {
	statement: Statement;
	enableEvaluation?: boolean;
	/** 'card' = Join's look: centered filled circles, results as chips. */
	variant?: EvaluationVariant;
	/** Footer layout (card only): see CardEvaluationLayout. */
	compact?: boolean;
	/** With `compact`: the host's action row; the caller must not render it again. */
	footerSlot?: ReactNode;
}

const CommunityVoiceEvaluation: FC<CommunityVoiceEvaluationProps> = ({
	statement,
	enableEvaluation = true,
	variant = 'default',
	compact = false,
	footerSlot,
}) => {
	const { learning, t } = useUserConfig();

	const parentStatement = useSelector(statementSelectorById(statement.parentId));
	const { canSee: showEvaluation, showRevealHint } = useCardAnswerScoreGate(
		statement,
		parentStatement,
	);

	const evaluationScore = useAppSelector(evaluationSelector(statement.statementId));

	const isCard = variant === 'card';

	if (isCard) {
		return (
			<CardEvaluationLayout
				compact={compact}
				footerSlot={footerSlot}
				wrapOnPhone
				faces={
					<EvaluationCircleRow hasSelection={Boolean(evaluationScore)} label={t('Rating scale')}>
						{communityVoiceOptions.map((option) => (
							<VoiceOptionButton
								key={option.id}
								option={option}
								evaluationScore={evaluationScore}
								statement={statement}
								enableEvaluation={enableEvaluation}
								showLabels={false}
								variant={variant}
							/>
						))}
					</EvaluationCircleRow>
				}
				results={
					showEvaluation && <ResultsStrip statement={statement} variant="chips" inline={compact} />
				}
				hint={showRevealHint && <ScoreRevealHint />}
			/>
		);
	}

	return (
		<div className={styles.evaluation}>
			<div className={styles['community-voice']}>
				<div className={styles['voice-options']}>
					{communityVoiceOptions.map((option) => (
						<VoiceOptionButton
							key={option.id}
							option={option}
							evaluationScore={evaluationScore}
							statement={statement}
							enableEvaluation={enableEvaluation}
							showLabels={learning.communityVoiceLabels > 0}
						/>
					))}
				</div>
			</div>
			{/* Consensus / average / evaluators, spelled out — the same three
			    numbers every other evaluation mode now shows. */}
			<div className={styles['evaluation-score']}>
				{showEvaluation && <ResultsStrip statement={statement} />}
				{showRevealHint && <ScoreRevealHint />}
			</div>
		</div>
	);
};

export default CommunityVoiceEvaluation;

interface VoiceOptionButtonProps {
	statement: Statement;
	evaluationScore: number | undefined;
	option: CommunityVoiceOption;
	enableEvaluation?: boolean;
	showLabels: boolean;
	variant?: EvaluationVariant;
}

const VoiceOptionButton: FC<VoiceOptionButtonProps> = ({
	option,
	evaluationScore,
	statement,
	enableEvaluation = true,
	showLabels,
	variant = 'default',
}) => {
	const { creator } = useAuthentication();
	const { t } = useUserConfig();
	const decreaseLearning = useDecreaseLearningRemain();
	const [isPending, setIsPending] = useState(false);
	const [optimisticScore, setOptimisticScore] = useState<number | undefined>(evaluationScore);

	useEffect(() => {
		setOptimisticScore(evaluationScore);
		setIsPending(false);
	}, [evaluationScore]);

	const isActive = optimisticScore !== undefined && optimisticScore === option.evaluation;

	const handleSetEvaluation = (): void => {
		// Toggle: if already selected, deselect (set to 0), otherwise select
		const newScore = isActive ? 0 : option.evaluation;

		setOptimisticScore(newScore === 0 ? undefined : newScore);
		setIsPending(true);

		setEvaluationToDB(statement, creator, newScore).finally(() => {
			setIsPending(false);
		});

		decreaseLearning({
			communityVoiceLabel: true,
		});
	};

	const optionLabel = t(option.labelKey);
	const disabledLabel = t('Voting disabled - view only');

	const button =
		variant === 'card' ? (
			<EvaluationCircle
				color={option.cardColor}
				isActive={isActive}
				disabled={isPending || !enableEvaluation}
				label={optionLabel}
				disabledLabel={enableEvaluation ? optionLabel : disabledLabel}
				onClick={handleSetEvaluation}
				testId={`community-voice-${option.id}`}
				monoGlyph
			>
				<img src={option.svg} alt="" />
			</EvaluationCircle>
		) : (
			<div className={styles['voice-option-wrapper']}>
				<button
					className={`${styles['voice-option']} ${isActive ? styles.active : ''} ${isPending ? styles.pending : ''} ${!enableEvaluation ? styles.disabled : ''}`}
					onClick={enableEvaluation ? handleSetEvaluation : undefined}
					disabled={isPending || !enableEvaluation}
					aria-disabled={!enableEvaluation}
					aria-label={enableEvaluation ? t(option.labelKey) : t('Voting disabled - view only')}
				>
					<img src={option.svg} alt={t(option.alt)} />
				</button>
				{showLabels && <span className={styles['voice-label']}>{t(option.labelKey)}</span>}
			</div>
		);

	if (!enableEvaluation) {
		return (
			<Tooltip content={t('Voting is currently disabled by the moderator')} position="top">
				{button}
			</Tooltip>
		);
	}

	return button;
};
