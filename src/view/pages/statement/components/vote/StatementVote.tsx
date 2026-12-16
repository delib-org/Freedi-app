import { FC, useContext, useMemo, useState } from 'react';
import { getStepsInfo } from '../settings/components/QuestionSettings/QuestionStageRadioBtn/helpers';
import StatementInfo from './components/info/StatementInfo';
import VotingArea from './components/votingArea/VotingArea';
import { NO_VOTE, useOptimisticVotes } from './useOptimisticVotes';
import { useQuestionScoreAccess } from '../questionScreen/useAnswerScoreGate';
import { canSeeVoteTallies } from '../questionScreen/canSeeScore';
import { areResultsOffForEveryone } from '../questionScreen/resultsLogic';
import HandIcon from '@/assets/icons/handIcon.svg?react';
import X from '@/assets/icons/x.svg?react';

// Custom components
import Button from '@/view/components/buttons/button/Button';
import Modal from '@/view/components/modal/Modal';
import styles from './StatementVote.module.scss';

// Helpers
import Toast from '@/view/components/toast/Toast';
import ActionToast from '@/view/components/atomic/molecules/ActionToast';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { StatementContext } from '../../StatementCont';
import {
	Statement,
	QuestionStep,
	combinedAnswerByOriginal,
	resolveVotedAnswer,
} from '@freedi/shared-types';
import { ballotVotes } from '@/helpers/ballot';
import { useBallot } from '../../hooks/useBallot';

const StatementVote: FC = () => {
	// * Hooks * //
	const { t } = useTranslation();
	const { statement } = useContext(StatementContext);
	const { facts: scoreFacts } = useQuestionScoreAccess(statement);
	const { ballot, children } = useBallot(statement, areResultsOffForEveryone(scoreFacts));

	const currentStep = statement?.questionSettings?.currentStep;
	const isCurrentStepVoting = currentStep === QuestionStep.voting;
	const stageInfo = getStepsInfo(currentStep);
	const toastMessage = stageInfo ? stageInfo.message : '';

	// * Use State * //
	const [showMultiStageMessage, setShowMultiStageMessage] = useState(isCurrentStepVoting);
	const [isStatementInfoModalOpen, setIsStatementInfoModalOpen] = useState(false);
	const [statementInfo, setStatementInfo] = useState<Statement | undefined>(undefined);

	// * Variables * //
	const {
		selectionsById,
		votedOptionId: votedId,
		castVote,
		voteCountedId,
		dismissVoteCounted,
	} = useOptimisticVotes(statement);
	// A vote for an answer that was combined since counts for the combined answer.
	const owners = useMemo(() => combinedAnswerByOriginal(children), [children]);
	const votes = useMemo(
		() => ballotVotes(selectionsById, ballot, owners),
		[selectionsById, ballot, owners],
	);
	const totalVotes = Object.values(votes).reduce((total, count) => total + count, 0);
	const votedOptionId = resolveVotedAnswer(votedId, owners);
	const showTallies = canSeeVoteTallies(scoreFacts, votedOptionId !== NO_VOTE);

	return (
		<>
			<div className={styles.statementVote}>
				{showMultiStageMessage && (
					<Toast
						text={t(`${toastMessage}`)}
						type="message"
						show={showMultiStageMessage}
						setShow={setShowMultiStageMessage}
					>
						<Button
							text={t('Got it')}
							iconOnRight={true}
							icon={<X />}
							onClick={() => setShowMultiStageMessage(false)}
						/>
					</Toast>
				)}
				{showTallies && (
					<div className={styles.numberOfVotesMark}>
						<HandIcon /> {totalVotes}
					</div>
				)}
				<VotingArea
					totalVotes={totalVotes}
					showTallies={showTallies}
					selectionsById={votes}
					votedOptionId={votedOptionId}
					castVote={castVote}
					setShowInfo={setIsStatementInfoModalOpen}
					subStatements={ballot}
					setStatementInfo={setStatementInfo}
				/>
			</div>
			{isStatementInfoModalOpen && (
				<Modal>
					<StatementInfo statement={statementInfo} setShowInfo={setIsStatementInfoModalOpen} />
				</Modal>
			)}
			{voteCountedId > 0 && (
				<ActionToast
					key={voteCountedId}
					message={t('question.voteCounted')}
					variant="success"
					onDismiss={dismissVoteCounted}
				/>
			)}
		</>
	);
};

export default StatementVote;
