import React from 'react';
import clsx from 'clsx';
import { useTranslation } from '@freedi/shared-i18n/react';
import type { StageActivityView } from '@/db/processActivities';
import { Skeleton } from '@/components/atomic/atoms/Skeleton';
import { StatusPill, getToolPresentation } from '@/components/atomic/atoms/Tag';
import { PopMenu, type PopMenuItem } from '@/components/atomic/molecules/PopMenu';

/**
 * StageActivityRow — one activity of a stage, over `.stage-activity`
 * (styles/molecules/_activity-board-stage.scss). The row of a stage differs
 * from the board's: a LABEL cell leads ("שולחן 3 · חינוך"), and there is no
 * type cell (every activity of a stage runs on the stage's tool) and no order
 * cell (the order is the label).
 *
 * The row opens the activity's panel. What a manager comes for (results, the
 * live run) is a button on the row; the rest is in `[⋯]`. An activity
 * whose target is gone stays in the list, says so, and offers to leave the stage.
 */

export interface StageActivityRowProps {
	item: StageActivityView;
	selected?: boolean;
	/** Menu items already built by the screen (open in its app, remove). */
	actions: PopMenuItem[];
	/** Shown on the row itself, not in the menu: results, the live run. */
	quickActions?: PopMenuItem[];
	/** The row was pressed: open the panel (or the activity in its app). */
	onSelect: (activityId: string) => void;
	/** "Remove from this stage" on a row whose activity was not found. */
	onRemove?: (activityId: string) => void;
	/** Labels mode: the label is a field, for all rows at once. */
	labelValue?: string;
	onLabelChange?: (activityId: string, label: string) => void;
	/** Enter in this row's field (focus moves to the next row). */
	onLabelEnter?: (activityId: string) => void;
	labelListId?: string;
	/** One activity in the stage: the stage's own numbers say it all, the row repeats nothing. */
	showNumber?: boolean;
	labelInputRef?: (element: HTMLInputElement | null) => void;
	readOnly?: boolean;
}

function formatCount(value: number, locale: string): string {
	try {
		return new Intl.NumberFormat(locale).format(value);
	} catch {
		return String(value);
	}
}

const StageActivityRow: React.FC<StageActivityRowProps> = ({
	item,
	selected = false,
	actions,
	quickActions = [],
	onSelect,
	onRemove,
	labelValue,
	onLabelChange,
	onLabelEnter,
	labelListId,
	labelInputRef,
	showNumber = true,
	readOnly = false,
}) => {
	const { t, currentLanguage } = useTranslation();
	const tool = getToolPresentation(item.tool);
	const title = item.title.trim() || t('Untitled');
	const showTitle = Boolean(item.label?.trim()) && item.label?.trim() !== title;
	const first = item.numbers[0];
	const missing = item.lookup === 'notFound';
	const labelling = labelValue !== undefined;

	// A Tables registration has its own status words; show them as the nearest run state.
	const tablesState =
		item.tool === 'tables' && item.tableStatus
			? item.tableStatus === 'draft'
				? 'queued'
				: item.tableStatus === 'registrationOpen'
					? 'open'
					: 'closed'
			: null;
	const state = item.runState ?? tablesState;

	return (
		<li
			className={clsx(
				'stage-activity',
				`stage-activity--tool-${tool.modifier}`,
				selected && 'stage-activity--selected',
				missing && 'stage-activity--missing',
			)}
			aria-busy={item.lookup === 'loading' || undefined}
		>
			{item.lookup === 'loading' ? (
				<div className="stage-activity__main">
					<Skeleton variant="text" width="60%" />
				</div>
			) : missing ? (
				<div className="stage-activity__main">
					<span className="stage-activity__label" dir="auto">
						{item.label?.trim() || title}
					</span>
					<span className="stage-activity__title">{t('Activity not found')}</span>
				</div>
			) : labelling ? (
				<div className="stage-activity__main">
					<input
						ref={labelInputRef}
						className="stage-activity__label-field"
						type="text"
						list={labelListId}
						value={labelValue}
						dir="auto"
						aria-label={`${t('Label')}: ${title}`}
						onChange={(event) => onLabelChange?.(item.activityId, event.target.value)}
						onKeyDown={(event) => {
							if (event.key === 'Enter') {
								event.preventDefault();
								onLabelEnter?.(item.activityId);
							}
						}}
					/>
					<span className="stage-activity__title" dir="auto">
						{title}
					</span>
				</div>
			) : (
				<button
					type="button"
					className="stage-activity__main stage-activity__open"
					aria-current={selected || undefined}
					onClick={() => onSelect(item.activityId)}
				>
					<span className="stage-activity__label" dir="auto">
						{item.label?.trim() || title}
					</span>
					{(showTitle || (!item.label?.trim() && tool.appName)) && (
						<span className="stage-activity__title" dir="auto">
							{showTitle ? title : tool.appName}
						</span>
					)}
				</button>
			)}

			{!missing && item.lookup === 'found' && state && (
				<span className="stage-activity__state">
					<StatusPill status={state} document={item.tool === 'sign'} />
				</span>
			)}

			{!missing && showNumber && first && (
				<span className="stage-activity__number">
					<span className="visually-hidden">{t(first.caption)}: </span>
					{formatCount(first.value, currentLanguage)}
				</span>
			)}

			{!missing && !labelling && item.lookup === 'found' && quickActions.length > 0 && (
				<span className="stage-activity__actions">
					{quickActions.map((action) => (
						<button
							key={action.id}
							type="button"
							className="stage-activity__action"
							onClick={action.onSelect}
						>
							{action.label}
						</button>
					))}
				</span>
			)}

			<span className="stage-activity__menu">
				{missing && onRemove && !readOnly ? (
					<button
						type="button"
						className="stage-activity__remove"
						onClick={() => onRemove(item.activityId)}
					>
						{t('Remove from this stage')}
					</button>
				) : (
					actions.length > 0 && <PopMenu items={actions} ariaLabel={t('More actions')} />
				)}
			</span>
		</li>
	);
};

export default StageActivityRow;
