import React, { ReactNode, useEffect, useMemo, useState } from 'react';
import { KeyRound, Plus, Search } from 'lucide-react';
import SegmentedControl from '@/view/components/atomic/atoms/SegmentedControl/SegmentedControl';
import ConversationWelcome from '@/view/components/atomic/organisms/ThinkingSpace/ConversationWelcome';
import { filterHomeQuestions, HomeModel, HomeQuestion, HomeSpace, Translate } from '../homeModel';
import { QuestionRow, SpaceCard } from './HomeLists';
import HomeSearchResults from './HomeSearchResults';
import styles from './HomeOverview.module.scss';

export type HomeView = 'spaces' | 'questions';

export interface HomeSearch extends HomeModel {
	searching: boolean;
	failed: boolean;
}

interface HomeOverviewProps {
	firstName: string;
	spaces: HomeSpace[];
	questions: HomeQuestion[];
	loading: boolean;
	locale: string;
	/** The search text, owned by the caller together with its results. */
	searchText: string;
	onSearchTextChange: (text: string) => void;
	search: HomeSearch;
	/** Opens a space or a question — both are statements with their own screen. */
	onOpenStatement: (id: string) => void;
	onCreateQuestion: () => void;
	onCreateGroup: () => void;
	onOpenPin: () => void;
	/** Tells the lazy loader which list is on screen. */
	onVisibleViewChange: (view: HomeView) => void;
	more?: ReactNode;
	t: Translate;
}

/** Home (WizCol slice 6): greeting → search → מרחבים / שאלות אחרונות → PIN. */
export default function HomeOverview({
	firstName,
	spaces,
	questions,
	loading,
	locale,
	searchText,
	onSearchTextChange,
	search,
	onOpenStatement,
	onCreateQuestion,
	onCreateGroup,
	onOpenPin,
	onVisibleViewChange,
	more,
	t,
}: HomeOverviewProps) {
	const [view, setView] = useState<HomeView>('questions');
	const [hostOnly, setHostOnly] = useState(false);
	const term = searchText.trim();
	const now = Date.now();

	useEffect(() => onVisibleViewChange(view), [view, onVisibleViewChange]);

	const shownQuestions = useMemo(
		() => filterHomeQuestions(questions, { hostOnly }),
		[questions, hostOnly],
	);
	const hostsAny = questions.some((question) => question.hosting);
	const isEmpty = !loading && spaces.length === 0 && questions.length === 0;

	// A space is a screen of its own — opening it shows every question inside,
	// including ones this person has not joined yet.
	function openSpace(space: HomeSpace) {
		onOpenStatement(space.id);
	}

	function changeView(next: string) {
		setView(next === 'spaces' ? 'spaces' : 'questions');
	}

	return (
		<main className={styles.home} data-testid="home-overview">
			<div className={styles.home__inner}>
				<h1 className={styles.home__greeting}>
					{firstName
						? t("What's waiting for you, {name}").replace('{name}', firstName)
						: t("What's waiting for you?")}
				</h1>

				<div className={styles.search}>
					<Search size={18} className={styles.search__icon} aria-hidden="true" />
					<input
						type="search"
						className={styles.search__input}
						value={searchText}
						onChange={(event) => onSearchTextChange(event.target.value)}
						placeholder={t('Search questions and spaces')}
						aria-label={t('Search questions and spaces')}
						data-testid="home-search"
					/>
					{searchText && (
						<button
							type="button"
							className={styles.search__clear}
							onClick={() => onSearchTextChange('')}
							data-testid="home-search-clear"
						>
							{t('Clear')}
						</button>
					)}
				</div>

				{term ? (
					<HomeSearchResults
						term={term}
						spaces={search.spaces}
						questions={search.questions}
						searching={search.searching}
						failed={search.failed}
						locale={locale}
						onOpenStatement={onOpenStatement}
						t={t}
					/>
				) : loading ? (
					<p className={styles.home__notice} role="status">
						{t('Gathering your conversations…')}
					</p>
				) : isEmpty ? (
					<div className={styles.home__empty}>
						<ConversationWelcome t={t} compact />
						<h2>{t('Something good can start here.')}</h2>
						<p>{t('Bring a question and a few people. You can figure out the rest together.')}</p>
						<div className={styles.home__emptyActions}>
							<button
								type="button"
								className={styles.primaryButton}
								onClick={onCreateQuestion}
								data-cy="add-statement"
							>
								{t('Ask a question')}
							</button>
							<button type="button" className={styles.dashedButton} onClick={onCreateGroup}>
								+ {t('New space')}
							</button>
						</div>
					</div>
				) : (
					<section className={styles.home__lists} aria-label={t('Your conversations')}>
						<SegmentedControl
							variant="track"
							ariaLabel={t('Your conversations')}
							activeId={view}
							onChange={changeView}
							segments={[
								{ id: 'spaces', label: t('Spaces'), count: spaces.length },
								{ id: 'questions', label: t('Recent questions'), count: shownQuestions.length },
							]}
						/>

						{view === 'spaces' ? (
							<div className={styles.home__stack}>
								{spaces.map((space) => (
									<SpaceCard key={space.id} space={space} onOpen={openSpace} t={t} />
								))}
							</div>
						) : (
							<div className={styles.home__stack}>
								<div className={styles.home__toolbar}>
									<span className={styles.home__spacer} />
									{hostsAny && (
										<div
											className={styles.pills}
											role="group"
											aria-label={t('Filter conversations')}
										>
											<button
												type="button"
												aria-pressed={!hostOnly}
												className={styles.pill}
												onClick={() => setHostOnly(false)}
											>
												{t('All')}
											</button>
											<button
												type="button"
												aria-pressed={hostOnly}
												className={styles.pill}
												onClick={() => setHostOnly(true)}
												data-testid="home-host-filter"
											>
												{t("I'm hosting")}
											</button>
										</div>
									)}
									<button
										type="button"
										className={styles.newQuestion}
										onClick={onCreateQuestion}
										data-cy="add-statement"
									>
										<Plus size={16} aria-hidden="true" />
										{t('Ask a question')}
									</button>
								</div>
								{shownQuestions.length > 0 && (
									<ul className={styles.home__list}>
										{shownQuestions.map((question) => (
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
								)}
								{shownQuestions.length === 0 && (
									<p className={styles.home__notice}>{t('No conversations found')}</p>
								)}
							</div>
						)}
						{more}
					</section>
				)}

				<button
					type="button"
					className={styles.dashedButton}
					onClick={onOpenPin}
					data-testid="home-join-pin"
				>
					<KeyRound size={16} aria-hidden="true" />
					{t('Have a code? Join with PIN')}
				</button>
			</div>
		</main>
	);
}
