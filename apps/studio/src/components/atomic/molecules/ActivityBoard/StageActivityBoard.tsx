import React, { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/react';
import type { StageActivityView } from '@/db/processActivities';
import { ChoiceGroup, type ChoiceOption } from '@/components/atomic/atoms/ChoiceGroup';
import { Input } from '@/components/atomic/atoms/Input';
import type { PopMenuItem } from '@/components/atomic/molecules/PopMenu';
import {
	filterCounts,
	narrowActivities,
	showsFilter,
	sortByLabel,
	type ActivityFilter,
} from '@/process/stageModel';
import StageActivityRow from './StageActivityRow';

/**
 * StageActivityBoard — the activities of ONE stage: a list of label-led rows,
 * over `.stage-activities` (styles/molecules/_activity-board-stage.scss).
 *
 * One activity or a few: just the rows. Above eight (IA §8) the state filter
 * (one pill with counts) and the search by label appear above them. Rows are
 * sorted by label, then by their order in the stage.
 *
 * In labels mode every row's label is a field; Enter moves to the next row, so
 * twelve tables are labelled in one pass and saved together by the parent.
 */

export interface StageActivityBoardProps {
	items: StageActivityView[];
	selectedId?: string;
	loading?: boolean;
	readOnly?: boolean;
	actionsFor: (item: StageActivityView) => PopMenuItem[];
	/** The buttons shown on each row (results, the live run). */
	quickActionsFor?: (item: StageActivityView) => PopMenuItem[];
	onSelect: (activityId: string) => void;
	onRemove?: (activityId: string) => void;
	/** Labels being edited (all rows at once), keyed by activity id. Absent = not editing. */
	labelDraft?: Record<string, string>;
	onLabelChange?: (activityId: string, label: string) => void;
	/** Labels already used in this stage's sources, offered while typing. */
	labelSuggestions?: string[];
	/** Accessible name of the list. */
	ariaLabel?: string;
	className?: string;
}

const StageActivityBoard: React.FC<StageActivityBoardProps> = ({
	items,
	selectedId,
	loading = false,
	readOnly = false,
	actionsFor,
	quickActionsFor,
	onSelect,
	onRemove,
	labelDraft,
	onLabelChange,
	labelSuggestions = [],
	ariaLabel,
	className,
}) => {
	const { t } = useTranslation();
	const [filter, setFilter] = useState<ActivityFilter>('all');
	const [search, setSearch] = useState('');
	const inputs = useRef<Map<string, HTMLInputElement>>(new Map());
	const listId = React.useId();

	const filtering = showsFilter(items.length);
	const rows = useMemo(
		() => sortByLabel(filtering ? narrowActivities(items, filter, search) : items),
		[items, filtering, filter, search],
	);
	const counts = useMemo(() => filterCounts(items), [items]);

	const options: ChoiceOption<ActivityFilter>[] = (
		['all', 'open', 'queued', 'frozen', 'closed'] as const
	)
		.filter((id) => id === 'all' || counts[id] > 0)
		.map((id) => ({
			id,
			label: `${id === 'all' ? t('All') : t(STATE_LABEL_KEYS[id])} ${counts[id]}`,
		}));

	// Labelling starts with the first field ready to type in.
	const labelling = labelDraft !== undefined;
	const firstRowId = rows[0]?.activityId;
	const focused = useRef(false);
	useEffect(() => {
		if (!labelling) focused.current = false;
	}, [labelling]);

	const focusNext = (activityId: string) => {
		const index = rows.findIndex((row) => row.activityId === activityId);
		const next = rows[index + 1];
		if (next) inputs.current.get(next.activityId)?.focus();
	};

	return (
		<div className={clsx('stage-activities', className)}>
			{filtering && (
				<div className="stage-activities__tools">
					<ChoiceGroup
						options={options}
						value={filter}
						onChange={setFilter}
						ariaLabel={t('Filter by state')}
					/>
					<Input
						type="search"
						label={t('Search')}
						value={search}
						onChange={setSearch}
						placeholder={t('Search by label')}
					/>
				</div>
			)}

			<ul
				className="stage-activities__list"
				aria-label={ariaLabel ?? t('Activities')}
				aria-busy={loading || undefined}
			>
				{rows.map((item) => (
					<StageActivityRow
						key={item.activityId}
						item={item}
						selected={item.activityId === selectedId}
						actions={actionsFor(item)}
						quickActions={quickActionsFor?.(item)}
						onSelect={onSelect}
						onRemove={onRemove}
						readOnly={readOnly}
						labelValue={labelDraft ? (labelDraft[item.activityId] ?? item.label ?? '') : undefined}
						onLabelChange={onLabelChange}
						onLabelEnter={focusNext}
						labelListId={listId}
						showNumber={items.length > 1}
						labelInputRef={(element) => {
							if (!element) {
								inputs.current.delete(item.activityId);

								return;
							}
							inputs.current.set(item.activityId, element);
							// The first field takes focus once, whenever it appears (rows may remount as live data arrives).
							if (!focused.current && item.activityId === firstRowId) {
								focused.current = true;
								element.focus();
							}
						}}
					/>
				))}
			</ul>

			{labelDraft && (
				<datalist id={listId}>
					{labelSuggestions.map((label) => (
						<option key={label} value={label} />
					))}
				</datalist>
			)}

			{filtering && rows.length === 0 && (
				<p className="stage-activities__none" role="status">
					{t('No activity matches that.')}
				</p>
			)}
		</div>
	);
};

/** i18n keys of the run-state words, shared with `StatusPill`. */
const STATE_LABEL_KEYS: Record<Exclude<ActivityFilter, 'all'>, string> = {
	queued: 'Not yet open',
	open: 'Open',
	frozen: 'Frozen',
	closed: 'Closed',
};

export default StageActivityBoard;
