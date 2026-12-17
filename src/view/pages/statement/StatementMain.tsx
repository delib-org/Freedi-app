import React from 'react';
import { useDispatch } from 'react-redux';
import { readMarksSpaceOf } from '@freedi/shared-types';

// Components
import LoadingPage from '../loadingPage/LoadingPage';
import Page404 from '../page404/Page404';
import Page401 from '../page401/Page401';
import WaitingPage from '../waiting/WaitingPage';

// Types
import { useAuthorization } from '@/controllers/hooks/useAuthorization';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { RootState } from '@/redux/store';

// Custom hooks
import { useStatementData } from './hooks/useStatementData';
import { useStatementListeners } from './hooks/useStatementListeners';
import { useHostLevelListeners } from './hooks/useHostLevelListeners';
import { useNotificationSetup } from './hooks/useNotificationSetup';
import { useDocumentTitle } from './hooks/useDocumentTitle';
import { useComponentState } from './hooks/useComponentState';
import { useStatementViewTracking } from '@/controllers/hooks/useStatementViewTracking';
import { analyticsService } from '@/services/analytics';
import { useMarkDiscussionRead } from './hooks/useMarkDiscussionRead';
import { useReadMarks } from '@/controllers/hooks/useReadMarks';
import { useAppSelector } from '@/controllers/hooks/reduxHooks';
import { closePanels } from '@/controllers/hooks/panelUtils';

// Components
import { StatementProvider } from './components/StatementProvider';
import { StatementErrorBoundary } from './components/StatementErrorBoundary';

// Constants
import { COMPONENT_STATES } from './constants';
import { creatorSelector } from '@/redux/creator/creatorSlice';
import { setShowNewStatementModal } from '@/redux/statements/newStatementSlice';
import { createStatementsByParentSelector } from '@/redux/utils/selectorFactories';

// Create selectors
const selectSubStatementsByParent = createStatementsByParentSelector(
	(state: RootState) => state.statements.statements,
);
export const subStatementsSelector = selectSubStatementsByParent;

const StatementMain: React.FC = () => {
	const dispatch = useDispatch();
	const { t } = useTranslation();
	const prevStatementIdRef = React.useRef<string | undefined>(undefined);

	// Use custom hooks to manage data and side effects
	const {
		statementId,
		statement,
		topParentStatement,
		role,
		userDemographicQuestions,
		showNewStatement,
		showUserDemographicQuestions,
		talker,
		isStatementNotFound,
		error,
		newStatementType,
		newQuestionType,
		isMassConsensus,
		setIsStatementNotFound,
		setError,
		setNewStatementType,
		setNewQuestionType,
		handleShowTalker,
		resetError,
		stage,
		screen,
	} = useStatementData();

	const { isAuthorized, loading, isWaitingForApproval } = useAuthorization(statementId);

	// Use component state machine
	const { currentState } = useComponentState({
		loading,
		isAuthorized,
		isWaitingForApproval,
		isStatementNotFound,
		error,
		role,
	});

	// Set up listeners
	useStatementListeners({
		statementId,
		stageId: stage?.statementId,
		screen,
		isStatementNotFound,
		setIsStatementNotFound,
		setError,
	});

	// Set up notifications
	useNotificationSetup({ statement, setError });

	// Set document title
	useDocumentTitle({ statement });

	// Track statement view and interaction time
	const { elementRef } = useStatementViewTracking({
		statementId: statementId || '',
		threshold: 0.5,
		minViewTime: 1000,
	});
	// TODO: Use markInteraction when user votes or comments

	// Get user from store
	const user = useAppSelector(creatorSelector);

	// The hosts of an answer or a message are found on the levels above it
	useHostLevelListeners(statementId, user);

	// Track initial view when statement loads and update read timestamp
	React.useEffect(() => {
		if (statement && statementId && user?.uid) {
			analyticsService.trackStatementView(statementId, 'direct');
		}
	}, [statementId, statement, user?.uid]);

	// What this person has seen in the tree, so cards below the top level can show unread numbers
	useReadMarks(user?.uid, [statement && (readMarksSpaceOf(statement) ?? statement.statementId)]);

	// Mark as read on open, then only when newer content arrives (throttled)
	useMarkDiscussionRead({
		statementId,
		userId: user?.uid,
		isLoaded: Boolean(statement),
		lastChildUpdate: statement?.lastChildUpdate,
		descendantMessageCount: statement?.descendantMessageCount,
	});

	// Reset new statement modal when component unmounts or navigating to a different statement
	React.useEffect(() => {
		return () => {
			dispatch(setShowNewStatementModal(false));
		};
	}, [statementId, dispatch]);

	// Close panels when navigating to a new statement (but not on initial mount)
	React.useEffect(() => {
		// Only close panels if statementId has changed (not on initial mount)
		if (prevStatementIdRef.current !== undefined && prevStatementIdRef.current !== statementId) {
			closePanels();
		}
		// Update the ref to the current statementId
		prevStatementIdRef.current = statementId;
	}, [statementId]);

	// Handle different states
	const renderContent = () => {
		switch (currentState) {
			case COMPONENT_STATES.ERROR:
				return (
					<div className="page">
						<h1>{t('Something went wrong')}</h1>
						{error && <p>{t(error)}</p>}
						<button onClick={resetError}>{t('Retry')}</button>
					</div>
				);
			case COMPONENT_STATES.NOT_FOUND:
				return <Page404 />;
			case COMPONENT_STATES.WAITING_APPROVAL:
				return <WaitingPage />;
			case COMPONENT_STATES.LOADING:
				return <LoadingPage />;
			case COMPONENT_STATES.UNAUTHORIZED:
				return <Page401 />;
			case COMPONENT_STATES.AUTHORIZED:
				return (
					<StatementProvider
						statement={statement}
						stage={stage}
						topParentStatement={topParentStatement}
						talker={talker}
						role={role}
						newStatementType={newStatementType}
						newQuestionType={newQuestionType}
						showNewStatement={showNewStatement}
						showUserDemographicQuestions={showUserDemographicQuestions}
						userDemographicQuestions={userDemographicQuestions}
						screen={screen}
						isMassConsensus={isMassConsensus}
						handleShowTalker={handleShowTalker}
						setNewStatementType={setNewStatementType}
						setNewQuestionType={setNewQuestionType}
					/>
				);
			default:
				return <Page401 />;
		}
	};

	return (
		<StatementErrorBoundary>
			<div ref={elementRef} style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
				{renderContent()}
			</div>
		</StatementErrorBoundary>
	);
};

export default React.memo(StatementMain);
