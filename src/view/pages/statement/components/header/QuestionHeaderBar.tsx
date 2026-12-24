import { FC, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Screen, Statement, StatementType } from '@freedi/shared-types';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { useAppSelector } from '@/controllers/hooks/reduxHooks';
import { useOpenAskQuestion } from '@/controllers/hooks/useOpenAskQuestion';
import { creatorSelector } from '@/redux/creator/creatorSlice';
import { statementSelector, statementSubsSelector } from '@/redux/statements/statementsSlice';
import { signLinkFor } from '@/utils/signLink';
import { buildStatementPath } from '@/routes/statementPaths';
import ApproveMembers from '@/view/components/approveMembers/WaitingList';
import NotificationBtn from '@/view/components/notificationBtn/NotificationBtn';
import AnswerFollowRow from '@/view/components/notifications/AnswerFollowRow';
import NotificationSettingsButton from '@/view/components/notifications/NotificationSettingsButton';
import HeaderMenu from '../nav/top/headerMenu/HeaderMenu';
import { HOME_PATH } from '@/view/components/atomic/organisms/BottomNav/bottomNavModel';
import Back from './Back';
import styles from './QuestionHeader.module.scss';

/** Colours the menu reads as strings; resolved by the lilac header's tokens. */
const TINT_STYLE = { color: 'var(--tone-lilac-ink)', backgroundColor: 'var(--tone-lilac-ink)' };

interface QuestionHeaderBarProps {
	statement: Statement;
	spaceName?: string;
	isHost: boolean;
	onShare: () => void;
	onOpenHub: () => void;
	onFollowMe: () => void;
	onInvitePanel: () => void;
	onLogout: () => void;
	isMenuOpen: boolean;
	setIsMenuOpen: (open: boolean) => void;
}

/**
 * Top row of the question header: back · space name · שיתוף · ⚙ מארח/ת, then
 * the inbox and the menu (maps, follow me, invite, research, settings,
 * language, disconnect) and, after Share, what to notify me about here.
 */
const QuestionHeaderBar: FC<QuestionHeaderBarProps> = ({
	statement,
	spaceName,
	isHost,
	onShare,
	onOpenHub,
	onFollowMe,
	onInvitePanel,
	onLogout,
	isMenuOpen,
	setIsMenuOpen,
}) => {
	const { t, currentLanguage } = useTranslation();
	const navigate = useNavigate();
	const topParent = useAppSelector(statementSelector(statement.topParentId));
	const user = useAppSelector(creatorSelector);
	const children = useAppSelector(statementSubsSelector(statement.statementId));
	const signUrl = useMemo(
		() => signLinkFor(statement, children, user?.uid)?.url,
		[statement, children, user?.uid],
	);
	const openAskQuestion = useOpenAskQuestion();
	// A group is where questions are asked; the phone Discussion tab has no
	// floating bar "+" any more, so the menu carries it (signed-in people only).
	const canAskQuestion = !!user && statement.statementType === StatementType.group;
	const isFollowMeActive = !!topParent?.followMe && topParent.followMe !== '';

	const isAnswer = statement.statementType === StatementType.option;

	// Someone pressed an answer's row whose state is decided here, on its
	// question: open the panel for them, once (a reload must not repeat it).
	const location = useLocation();
	const asksForNotifications =
		(location.state as { openNotifications?: boolean } | null)?.openNotifications === true;
	const [sentToNotifications, setSentToNotifications] = useState(false);
	useEffect(() => {
		if (!asksForNotifications || isAnswer) return;
		setSentToNotifications(true);
		setIsMenuOpen(true);
		navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
	}, [asksForNotifications, isAnswer]);
	useEffect(() => {
		if (!isMenuOpen && !asksForNotifications) setSentToNotifications(false);
	}, [isMenuOpen]);

	function goToScreen(target: Screen | 'settings') {
		setIsMenuOpen(false);
		navigate(`/statement-screen/${statement.statementId}/${target}`);
	}

	return (
		<div className={styles.header__bar}>
			<Back
				statement={statement}
				className={styles.header__back}
				iconClassName={styles.header__backIcon}
			/>
			<span className={styles.header__space} title={spaceName}>
				{spaceName}
			</span>
			<ApproveMembers />
			<button
				type="button"
				className={`${styles.header__pill} ${styles['header__pill--glass']}`}
				onClick={onShare}
				data-testid="question-share"
			>
				{t('question.share')}
			</button>
			{isHost && (
				<button
					type="button"
					className={`${styles.header__pill} ${styles['header__pill--host']}`}
					onClick={onOpenHub}
					aria-haspopup="dialog"
					data-testid="question-host-hub"
				>
					<span aria-hidden="true">⚙</span> {t('Host')}
				</button>
			)}
			<span className={styles.header__icon}>
				<NotificationBtn />
			</span>
			<HeaderMenu
				statement={statement}
				isMenuOpen={isMenuOpen}
				setIsMenuOpen={setIsMenuOpen}
				headerStyle={TINT_STYLE}
				variant="tint"
				signUrl={signUrl}
				isAdmin={isHost}
				currentLanguage={currentLanguage}
				t={t}
				onShare={onShare}
				onLogout={onLogout}
				onFollowMe={onFollowMe}
				onInvitePanel={onInvitePanel}
				onNavigateToSettings={() => goToScreen('settings')}
				onNavigateToScreen={(target) => goToScreen(target)}
				onNavigateToClusterMap={() => {
					setIsMenuOpen(false);
					navigate(
						buildStatementPath({ statementId: statement.statementId, view: Screen.clusterBoard }),
					);
				}}
				onNavigateHome={() => {
					setIsMenuOpen(false);
					navigate(HOME_PATH);
				}}
				onAskQuestion={
					canAskQuestion
						? () => {
								setIsMenuOpen(false);
								openAskQuestion();
							}
						: undefined
				}
				isFollowMeActive={isFollowMeActive}
				notificationItem={
					isAnswer ? (
						<AnswerFollowRow isInHeader answer={statement} onLeave={() => setIsMenuOpen(false)} />
					) : (
						<NotificationSettingsButton statement={statement} startsOpen={sentToNotifications} />
					)
				}
			/>
		</div>
	);
};

export default QuestionHeaderBar;
