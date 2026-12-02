import React from 'react';
import { HomeQuestion, HomeSpace, Translate } from '../homeModel';
import { QuestionRow, SpaceCard } from './HomeLists';
import styles from './HomeOverview.module.scss';

interface HomeSearchResultsProps {
	term: string;
	spaces: HomeSpace[];
	questions: HomeQuestion[];
	/** More results may still arrive, so "nothing found" must wait. */
	searching: boolean;
	failed: boolean;
	locale: string;
	onOpenStatement: (id: string) => void;
	t: Translate;
}

function noticeFor({
	term,
	searching,
	failed,
	t,
}: Pick<HomeSearchResultsProps, 'term' | 'searching' | 'failed' | 't'>): string {
	if (searching) return t('Searching…');
	if (failed) return t('Search is not available right now');

	return t('Nothing found for "{q}".').replace('{q}', term);
}

/** What a search on home found: matching spaces, then matching questions. */
export default function HomeSearchResults({
	term,
	spaces,
	questions,
	searching,
	failed,
	locale,
	onOpenStatement,
	t,
}: HomeSearchResultsProps) {
	const now = Date.now();
	const isEmpty = spaces.length === 0 && questions.length === 0;

	return (
		<section className={styles.home__results} aria-label={t('Search questions and spaces')}>
			{(isEmpty || searching || failed) && (
				<p className={styles.home__notice} role="status">
					{noticeFor({ term, searching, failed, t })}
				</p>
			)}
			{spaces.length > 0 && (
				<div className={styles.home__stack} data-testid="home-search-spaces">
					<h2 className={styles.home__resultsTitle}>{t('Spaces')}</h2>
					{spaces.map((space) => (
						<SpaceCard
							key={space.id}
							space={space}
							onOpen={(opened) => onOpenStatement(opened.id)}
							t={t}
						/>
					))}
				</div>
			)}
			{questions.length > 0 && (
				<div className={styles.home__stack} data-testid="home-search-questions">
					<h2 className={styles.home__resultsTitle}>{t('Questions')}</h2>
					<ul className={styles.home__list}>
						{questions.map((question) => (
							<QuestionRow
								key={question.id}
								question={question}
								onOpen={onOpenStatement}
								now={now}
								locale={locale}
								t={t}
							/>
						))}
					</ul>
				</div>
			)}
		</section>
	);
}
