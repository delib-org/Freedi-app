import type { FC } from 'react';
import clsx from 'clsx';
import {
	toDisplayScore,
	type AgreementBand,
	type RankedAnswer,
	type ResultsLens,
} from '@freedi/shared-utils';
import { useTranslation } from '@freedi/shared-i18n/react';
import styles from './AnswerRow.module.scss';

/**
 * One ranked answer: its text, agreement and how many rated it, plus what the
 * lens adds (the band in Freedi, activists and organizers in Join). Counts
 * only, never who.
 */

const BAND_KEYS: Record<AgreementBand, string> = {
	broad: 'Broad agreement',
	partial: 'Partial agreement',
	split: 'Split',
	opposition: 'Opposition',
};

export interface AnswerRowProps {
	answer: RankedAnswer;
	lens: ResultsLens;
}

const AnswerRow: FC<AnswerRowProps> = ({ answer, lens }) => {
	const { t, tWithParams } = useTranslation();
	const score = toDisplayScore(answer.score);
	const signed = score > 0 ? `+${score}` : String(score);
	const showBand = lens === 'main';
	const note = answer.tooFew
		? t('Too few ratings so far')
		: showBand && answer.band
			? t(BAND_KEYS[answer.band])
			: '';

	return (
		<li className={clsx(styles.row, answer.leading && styles.leading)}>
			<span className={styles.text} dir="auto">
				{answer.text}
			</span>
			<span className={styles.stats}>
				<span className={styles.score} dir="ltr">
					{tWithParams('Agreement {{score}}', { score: signed })}
				</span>
				<span>{tWithParams('{{count}} rated', { count: answer.ratedCount })}</span>
				{note && <span>{note}</span>}
				{lens === 'join' && answer.activists > 0 && (
					<span>
						{t('Activists')} {answer.activists}
					</span>
				)}
				{lens === 'join' && answer.organizers > 0 && (
					<span>
						{t('Organizers')} {answer.organizers}
					</span>
				)}
			</span>
		</li>
	);
};

export default AnswerRow;
