import { useMemo, useState, type FC } from 'react';
import type { Statement } from '@freedi/shared-types';
import {
	MIN_RATERS,
	areResultsHiddenFromParticipants,
	rankForLens,
	readingOf,
	type RankedAnswer,
	type ResultsLens,
} from '@freedi/shared-utils';
import { useTranslation } from '@freedi/shared-i18n/react';
import AnswerRow from './AnswerRow';
import ExportMenu from './ExportMenu';
import styles from './QuestionResults.module.scss';

/**
 * One question of an activity: its answers ranked in the chosen lens, what the
 * lens cannot say (hidden, left out, too early to read), a search once the list
 * is long, and the export. Counts only, never who answered or rated.
 */

/** About one phone screen: past this the list gets a search and a "Show more". */
export const ANSWERS_FIRST_SCREEN = 20;

export interface QuestionResultsProps {
	questionId: string;
	title: string;
	question?: Statement;
	children: Statement[];
	lens: ResultsLens;
	/** Owners and admins only; a viewer reads and never exports. */
	exportTarget?: { orgId: string; processId: string; activityId: string };
}

function matches(answer: RankedAnswer, needle: string): boolean {
	return answer.text.toLowerCase().includes(needle);
}

const QuestionResults: FC<QuestionResultsProps> = ({
	questionId,
	title,
	question,
	children,
	lens,
	exportTarget,
}) => {
	const { t, tWithParams } = useTranslation();
	const [search, setSearch] = useState('');
	const [showAll, setShowAll] = useState(false);
	const ranking = useMemo(
		() => rankForLens(lens, { question, children }),
		[lens, question, children],
	);
	const reading = readingOf(ranking);
	const needle = search.trim().toLowerCase();
	const isLong = ranking.answers.length > ANSWERS_FIRST_SCREEN;
	const filtered = needle ? ranking.answers.filter((a) => matches(a, needle)) : ranking.answers;
	// The leading group is never cut: the first screen is at least as long as it.
	const firstScreen = Math.max(ANSWERS_FIRST_SCREEN, ranking.leadingCount);
	const visible = needle || showAll ? filtered : filtered.slice(0, firstScreen);
	const hidden = filtered.length - visible.length;
	const leading = visible.filter((answer) => answer.leading);
	const rest = visible.filter((answer) => !answer.leading);
	const lensNote =
		ranking.note === 'randomFallback'
			? t('In Join the order is random; ranked here by agreement')
			: ranking.note === 'newestFallback'
				? t('In Join the order is newest first; ranked here by agreement')
				: '';

	return (
		<section id={`q-${questionId}`} className={styles.question}>
			<h2 className={styles.title} dir="auto">
				{title}
			</h2>
			<div className={styles.notes}>
				{areResultsHiddenFromParticipants(question) && (
					<p>{t('Participants do not see the results right now')}</p>
				)}
				{ranking.hiddenCount > 0 && (
					<p>
						{tWithParams('{{count}} hidden answers are not ranked', { count: ranking.hiddenCount })}
					</p>
				)}
				{ranking.omittedCount > 0 && (
					<p>
						{tWithParams('{{count}} more answers are not ranked in Mass Consensus', {
							count: ranking.omittedCount,
						})}
					</p>
				)}
				{lensNote && <p>{lensNote}</p>}
				{reading === 'noneRated' && <p>{t('Nobody has rated yet')}</p>}
				{reading === 'tooEarly' && (
					<p>
						{tWithParams('Fewer than {{count}} people rated each answer: too early to read', {
							count: MIN_RATERS,
						})}
					</p>
				)}
			</div>

			{reading === 'noAnswers' ? (
				<p className={styles.empty}>{t('No answers yet')}</p>
			) : (
				<>
					{isLong && (
						<input
							type="search"
							className={styles.search}
							value={search}
							placeholder={t('Search answers')}
							aria-label={t('Search answers')}
							onChange={(event) => setSearch(event.target.value)}
						/>
					)}
					{leading.length > 0 && (
						<>
							<h3 className={styles.group}>{t('Leading now')}</h3>
							<ol className={styles.list}>
								{leading.map((answer) => (
									<AnswerRow key={answer.statementId} answer={answer} lens={lens} />
								))}
							</ol>
							{rest.length > 0 && <h3 className={styles.group}>{t('Answers')}</h3>}
						</>
					)}
					<ol className={styles.list}>
						{rest.map((answer) => (
							<AnswerRow key={answer.statementId} answer={answer} lens={lens} />
						))}
					</ol>
					{hidden > 0 && (
						<button type="button" className={styles.more} onClick={() => setShowAll(true)}>
							{t('Show more')} ({hidden})
						</button>
					)}
					{ranking.facilitatorAnswers.length > 0 && (
						<>
							<h3 className={styles.group}>{t('From the facilitator')}</h3>
							<ol className={styles.list}>
								{ranking.facilitatorAnswers.map((answer) => (
									<AnswerRow key={answer.statementId} answer={answer} lens={lens} />
								))}
							</ol>
						</>
					)}
				</>
			)}
			{exportTarget && <ExportMenu {...exportTarget} questionId={questionId} />}
		</section>
	);
};

export default QuestionResults;
