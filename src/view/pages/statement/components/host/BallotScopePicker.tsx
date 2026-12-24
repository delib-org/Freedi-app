import { FC } from 'react';
import { Statement } from '@freedi/shared-types';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { setBallotScopeToDB } from '@/controllers/db/vote/setBallotScope';
import { uxAnalytics } from '@/services/analytics';
import { BALLOT_SCOPE_OPTIONS, BallotScope, getBallotScope } from '@/helpers/ballot';
import { useBallot } from '../../hooks/useBallot';
import { canParticipantsAddAnswers } from '../questionScreen/questionScreenLogic';
import BallotEditor from './BallotEditor';
import styles from './HostHubSheet.module.scss';

interface BallotScopePickerProps {
	statement: Statement;
	onStatus: (message: string) => void;
}

/** Shown in Host tools while the question votes: which answers are put to the vote. */
const BallotScopePicker: FC<BallotScopePickerProps> = ({ statement, onStatus }) => {
	const { t } = useTranslation();
	const scope = getBallotScope(statement);
	const { ballot, children } = useBallot(statement, true);

	// The sheet offers the two everyday choices; the third shows only where it is in use.
	const options = BALLOT_SCOPE_OPTIONS.filter(
		({ value }) => value !== 'positivelyEvaluated' || scope === value,
	);

	async function pick(next: BallotScope) {
		uxAnalytics.settingChanged(statement.statementId, 'ballotScope', next);
		try {
			await setBallotScopeToDB(statement, next);
			onStatus(t('Saved'));
		} catch {
			// setBallotScopeToDB already logged it with context.
			onStatus(t('Could not save. Please try again.'));
		}
	}

	return (
		<div className={styles.hub__ballot} data-testid="host-ballot">
			<span className={styles.hub__ballotTitle}>{t('Options shown in voting')}</span>
			<div
				className={styles.hub__stages}
				role="radiogroup"
				aria-label={t('Options shown in voting')}
			>
				{options.map(({ value, label }) => (
					<button
						key={value}
						type="button"
						role="radio"
						aria-checked={scope === value}
						className={`${styles.hub__stage} ${scope === value ? styles['hub__stage--on'] : ''}`}
						onClick={() => pick(value)}
						data-testid={`host-ballot-${value}`}
					>
						{t(label)}
					</button>
				))}
			</div>
			<p className={styles.hub__ballotNote}>
				{t('ballot.count').replace('{n}', String(ballot.length))}
				{scope !== 'all' && canParticipantsAddAnswers(statement) && (
					<> · {t('ballot.newAnswersJoin')}</>
				)}
			</p>
			<BallotEditor statement={statement} ballot={ballot} loaded={children} onStatus={onStatus} />
		</div>
	);
};

export default BallotScopePicker;
