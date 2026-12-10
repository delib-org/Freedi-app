import React, { useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { StatementType, type Statement } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { EmptyState, Input, Skeleton } from '@/components/atomic/atoms';
import { Tag } from '@/components/atomic/atoms/Tag';
import { useLinkableQuestions, type LinkableQuestion } from '@/db/orgActivities';
import { choiceKey, type FinderChoice } from './finderChoice';
import { useFinderLookup } from './useFinderLookup';

/**
 * ActivityFinder molecule — find existing activities from any app, over
 * `.activity-finder` (styles/molecules/_activity-finder.scss). Lifted out of
 * "Add an existing question" so the stage's "Link an existing activity" step
 * uses the same box.
 *
 * One box takes a search word, an id, or one or SEVERAL pasted links (one per
 * line or separated by spaces). It lists what the signed-in person administers,
 * and shows a row for each pasted reference: a statement read back by id, a
 * survey, or a Tables registration. The component is controlled: the parent
 * owns the selection and what happens with it.
 */

export interface ActivityFinderProps {
	userId: string;
	/** Ids already on the board or in the stage: left out of the list and of the lookup. */
	hiddenIds: ReadonlySet<string>;
	/** `choiceKey` of every chosen row. */
	selectedKeys: ReadonlySet<string>;
	/** A row was pressed: choose it, or un-choose it if it already is. */
	onToggle: (choice: FinderChoice) => void;
	disabled?: boolean;
	/** Which kinds of pasted references show a row. Default: all three. */
	kinds?: readonly FinderChoice['kind'][];
	/** Which statements a pasted id may resolve to. Default: questions. */
	acceptsStatement?: (statement: Statement) => boolean;
	/** Narrows the person's own list (e.g. to the stage's tool). */
	listFilter?: (question: LinkableQuestion) => boolean;
	/** Label of the box and of the list; defaults suit "Add an existing question". */
	searchLabel?: string;
	searchPlaceholder?: string;
	listLabel?: string;
	emptyTitle?: string;
	emptyText?: string;
	/** Also list the Sign documents the person administers (own group, after the pinned one). */
	includeDocuments?: boolean;
	/** Ids listed first, as their own group (e.g. what was removed from this process). */
	pinnedIds?: ReadonlySet<string>;
	pinnedLabel?: string;
	documentsLabel?: string;
	/** Focus the box when it appears. */
	autoFocus?: boolean;
	className?: string;
}

/** How many matches to render before asking the person to narrow the search. */
const MAX_ROWS = 40;

const ALL_KINDS: readonly FinderChoice['kind'][] = ['statement', 'survey', 'tableAssignment'];

const isQuestion = (statement: Statement): boolean =>
	statement.statementType === StatementType.question;

const ActivityFinder: React.FC<ActivityFinderProps> = ({
	userId,
	hiddenIds,
	selectedKeys,
	onToggle,
	disabled = false,
	kinds = ALL_KINDS,
	acceptsStatement = isQuestion,
	listFilter,
	searchLabel,
	searchPlaceholder,
	listLabel,
	emptyTitle,
	emptyText,
	includeDocuments = false,
	pinnedIds,
	pinnedLabel,
	documentsLabel,
	autoFocus = true,
	className,
}) => {
	const { t, tWithParams } = useTranslation();
	const searchRef = useRef<HTMLDivElement>(null);
	const [search, setSearch] = useState('');
	const { data: candidates, loading } = useLinkableQuestions(userId, { includeDocuments });

	const available = useMemo(
		() =>
			candidates.filter(
				(question) => !hiddenIds.has(question.statementId) && (listFilter?.(question) ?? true),
			),
		[candidates, hiddenIds, listFilter],
	);
	const filtered = useMemo(() => {
		const needle = search.trim().toLowerCase();
		if (!needle) return available;

		return available.filter((question) => question.title.toLowerCase().includes(needle));
	}, [available, search]);
	const shown = filtered.slice(0, MAX_ROWS);
	const pinned = shown.filter((question) => pinnedIds?.has(question.statementId));
	const documents = shown.filter(
		(question) => question.isDocument && !pinnedIds?.has(question.statementId),
	);
	const others = shown.filter(
		(question) => !pinnedIds?.has(question.statementId) && !question.isDocument,
	);
	const hiddenCount = filtered.length - shown.length;

	// Ids that need no lookup: they are a row already, or already placed.
	const skipIds = useMemo(
		() => new Set([...hiddenIds, ...available.map((question) => question.statementId)]),
		[hiddenIds, available],
	);
	const { refs, found, notFound, lookingUp } = useFinderLookup(search, skipIds, acceptsStatement);

	const pastedStatements = refs.filter((ref) => ref.kind === 'statement');
	const alreadyAdded = pastedStatements.some((ref) => hiddenIds.has(ref.id));
	const pastedSurveys = kinds.includes('survey') ? refs.filter((ref) => ref.kind === 'survey') : [];
	const pastedTables = kinds.includes('tableAssignment')
		? refs.filter((ref) => ref.kind === 'tableAssignment')
		: [];
	const hasPaste = refs.length > 0;
	const foundVisible = found.filter((statement) => !hiddenIds.has(statement.statementId));

	const rowClass = (isSelected: boolean) =>
		clsx('activity-finder__row', isSelected && 'activity-finder__row--selected');

	const pastedRow = (key: string, choice: FinderChoice, title: string, dir?: 'auto') => (
		<li key={`${choice.kind}:${key}`}>
			<button
				type="button"
				className={rowClass(selectedKeys.has(choiceKey(choice)))}
				aria-pressed={selectedKeys.has(choiceKey(choice))}
				disabled={disabled}
				onClick={() => onToggle(choice)}
			>
				<span className="activity-finder__title" dir={dir}>
					{title}
				</span>
				<Tag outline>{t('By link')}</Tag>
			</button>
		</li>
	);

	const renderGroup = (items: LinkableQuestion[], label: string) => (
		<ul
			key={label}
			className="activity-finder__list"
			role="listbox"
			aria-label={label}
			aria-multiselectable="true"
		>
			{items.map((question) => {
				const isSelected = selectedKeys.has(question.statementId);

				return (
					<li key={question.statementId}>
						<button
							type="button"
							role="option"
							aria-selected={isSelected}
							className={rowClass(isSelected)}
							disabled={disabled}
							onClick={() =>
								onToggle({
									kind: 'statement',
									statementId: question.statementId,
									title: question.title,
								})
							}
						>
							<span className="activity-finder__title" dir="auto">
								{question.title.trim() || t('Untitled')}
							</span>
							{!question.isTopLevel && <Tag outline>{t('Activity')}</Tag>}
						</button>
					</li>
				);
			})}
		</ul>
	);

	return (
		<div className={clsx('activity-finder', className)}>
			<div ref={searchRef} tabIndex={-1} className="activity-finder__search">
				<Input
					label={searchLabel ?? t('Find a question, or paste a link or ID')}
					value={search}
					onChange={setSearch}
					placeholder={searchPlaceholder ?? t('Search, or paste a link from any Freedi app')}
					fullWidth
					autoFocus={autoFocus}
					disabled={disabled}
				/>
			</div>

			{/* ---- what pasted ids and links resolved to ---- */}

			{alreadyAdded && (
				<p className="activity-finder__hint" role="status">
					{t('That question is already on this board.')}
				</p>
			)}

			{(pastedSurveys.length > 0 || pastedTables.length > 0) && !disabled && (
				<ul className="activity-finder__list" aria-label={t('Pasted reference')}>
					{pastedSurveys.map((ref) =>
						pastedRow(ref.id, { kind: 'survey', surveyId: ref.id }, t('Crowd survey')),
					)}
					{pastedTables.map((ref) =>
						pastedRow(
							ref.id,
							{ kind: 'tableAssignment', tableAssignmentId: ref.id },
							t('Table registration'),
						),
					)}
					{pastedSurveys.length > 0 && (
						<li className="activity-finder__hint">
							{t('The question this survey is built around will be added.')}
						</li>
					)}
				</ul>
			)}

			{lookingUp && <Skeleton variant="text" />}

			{foundVisible.length > 0 && (
				<ul className="activity-finder__list" aria-label={t('Pasted reference')}>
					{foundVisible.map((statement) =>
						pastedRow(
							statement.statementId,
							{
								kind: 'statement',
								statementId: statement.statementId,
								title: statement.statement,
								// What the pasted link's host named (an old Join session has no marker).
								tool: refs.find((ref) => ref.id === statement.statementId)?.tool,
							},
							statement.statement.trim() || t('Untitled'),
							'auto',
						),
					)}
				</ul>
			)}

			{notFound.length > 0 && !lookingUp && (
				<p className="activity-finder__hint" role="status">
					{t('No question with that ID. Check the link and try again.')}
				</p>
			)}

			{/* ---- the person's own questions ---- */}

			{loading && (
				<div className="activity-finder__list">
					<Skeleton variant="text" />
					<Skeleton variant="text" width="80%" />
					<Skeleton variant="text" width="60%" />
				</div>
			)}

			{!loading && available.length === 0 && !hasPaste && (
				<EmptyState
					icon="🔗"
					title={emptyTitle ?? t('Nothing to add')}
					text={
						emptyText ??
						t('Questions you administer will appear here, ready to add to this organization.')
					}
					compact
				/>
			)}

			{!loading && available.length > 0 && filtered.length === 0 && !hasPaste && (
				<EmptyState icon="🔍" title={t('No question matches that search.')} compact />
			)}

			{pinned.length > 0 && renderGroup(pinned, pinnedLabel ?? t('Removed from this process'))}
			{documents.length > 0 &&
				renderGroup(documents, documentsLabel ?? t('Documents you administer'))}
			{others.length > 0 && renderGroup(others, listLabel ?? t('Your questions'))}

			{hiddenCount > 0 && (
				<p className="activity-finder__hint">
					{tWithParams('{{count}} more — narrow the search to see them.', { count: hiddenCount })}
				</p>
			)}
		</div>
	);
};

export default ActivityFinder;
