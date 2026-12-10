import React, { useId, useState } from 'react';
import clsx from 'clsx';
import { Link } from 'react-router-dom';
import type { ProcessStatus } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button } from '@/components/atomic/atoms/Button';
import { Tag } from '@/components/atomic/atoms/Tag';
import ProcessHeadMenu, { type ProcessHeadMenuItem } from './ProcessHeadMenu';

/**
 * ProcessHead molecule — name, goal and status of the process, over
 * `.process-head` (styles/molecules/_process-head.scss). Present on every
 * screen at depth 1-3, and the way back:
 *  - `process` variant: the process screen. The name is the page's `h1`, the
 *    goal is unfolded, `‹` goes to the list of processes.
 *  - `stage` variant: a stage screen. The name is a link to the process, the
 *    goal is one line that a tap unfolds over the page.
 *
 * Status is information (glyph and word, never a button). The `[⋯]` menu shows
 * only when `menuItems` is given (managers, process screen). A legacy process
 * has no goal: a manager gets the prompt, a viewer sees no goal line.
 */

export type ProcessHeadVariant = 'process' | 'stage';

export interface ProcessHeadProps {
	name: string;
	goal?: string;
	status: ProcessStatus;
	variant?: ProcessHeadVariant;
	/** Where the back arrow (and, in a stage, the name) leads. */
	backTo: string;
	/** Accessible name of the back link (already translated). */
	backLabel: string;
	/** The `[⋯]` menu. Absent or empty = no menu (viewers, stage screens). */
	menuItems?: ProcessHeadMenuItem[];
	/** Offered when the goal is missing: a manager can add it. */
	onAddGoal?: (goal: string) => void | Promise<void>;
	className?: string;
}

const STATUS_GLYPHS: Record<ProcessStatus, string> = {
	planning: '○',
	running: '●',
	goalReached: '✓',
	goalNotReached: '✕',
};

/** i18n key of the status word. */
export const PROCESS_STATUS_KEYS: Record<ProcessStatus, string> = {
	planning: 'process.status.planning',
	running: 'process.status.running',
	goalReached: 'process.status.goalReached',
	goalNotReached: 'process.status.goalNotReached',
};

const ProcessHead: React.FC<ProcessHeadProps> = ({
	name,
	goal,
	status,
	variant = 'process',
	backTo,
	backLabel,
	menuItems,
	onAddGoal,
	className,
}) => {
	const { t } = useTranslation();
	const goalId = useId();
	const [unfolded, setUnfolded] = useState(false);
	const [draftGoal, setDraftGoal] = useState('');
	const hasGoal = Boolean(goal?.trim());
	const isStage = variant === 'stage';

	const submitGoal = (event: React.FormEvent) => {
		event.preventDefault();
		const next = draftGoal.trim();
		if (!next) return;
		void onAddGoal?.(next);
	};

	const nameContent = isStage ? (
		<p className="process-head__name">
			<Link to={backTo} className="process-head__name-link">
				<bdi>{name}</bdi>
			</Link>
		</p>
	) : (
		<h1 className="process-head__name">
			<bdi>{name}</bdi>
		</h1>
	);

	return (
		<header
			className={clsx(
				'process-head',
				`process-head--${variant}`,
				unfolded && 'process-head--unfolded',
				className,
			)}
		>
			<div className="process-head__row">
				<Link to={backTo} className="process-head__back" aria-label={backLabel}>
					<span aria-hidden="true">‹</span>
				</Link>
				{nameContent}
				<Tag processStatus={status} glyph={STATUS_GLYPHS[status]} className="process-head__status">
					{t(PROCESS_STATUS_KEYS[status])}
				</Tag>
				{menuItems && menuItems.length > 0 && <ProcessHeadMenu items={menuItems} />}
			</div>

			{hasGoal && !isStage && (
				<p className="process-head__goal" dir="auto">
					{goal}
				</p>
			)}

			{hasGoal && isStage && (
				<div className="process-head__goal">
					<button
						type="button"
						className="process-head__goal-toggle"
						aria-expanded={unfolded}
						aria-controls={unfolded ? goalId : undefined}
						onClick={() => setUnfolded((value) => !value)}
					>
						<span className="process-head__goal-text" dir="auto">
							{goal}
						</span>
						<span className="process-head__chevron" aria-hidden="true">
							⌄
						</span>
					</button>
					{unfolded && (
						<p id={goalId} className="process-head__goal-full" dir="auto">
							{goal}
						</p>
					)}
				</div>
			)}

			{!hasGoal && onAddGoal && (
				<form className="process-head__goal-prompt" onSubmit={submitGoal}>
					<input
						className="process-head__goal-field"
						type="text"
						value={draftGoal}
						onChange={(event) => setDraftGoal(event.target.value)}
						aria-label={t('What is the goal of this process?')}
						placeholder={t('What is the goal of this process?')}
					/>
					<Button
						text={t('Add a goal')}
						variant="secondary"
						type="submit"
						disabled={!draftGoal.trim()}
					/>
				</form>
			)}
		</header>
	);
};

export default ProcessHead;
