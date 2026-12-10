import React, { useEffect, useRef } from 'react';
import clsx from 'clsx';
import type { ProcessStatus, StudioProcessStage } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Button } from '@/components/atomic/atoms/Button';
import { Tag } from '@/components/atomic/atoms/Tag';
import {
	StageRow,
	type RailStyle,
	type StageRowMenuItem,
} from '@/components/atomic/molecules/StageRow';
import { farSourceNumbers, isBasedOnPrevious, nowAndNext } from '@/process/processView';

/**
 * ProcessPath organism — the stages of a process on their rail, over
 * `.process-path` (styles/organisms/_process-path.scss).
 *
 * One vertical path, the same on a phone and on a wide screen. The node's shape
 * is the stage's state; the open stage says "Now", the first planned one
 * "Next"; a source that is not the stage before shows as `[↑n]`. After the last
 * stage the path ends in a dashed node ("Add stage", "Plan with AI") and the
 * goal node, which holds "End the process" while it runs, and the outcome and
 * the closing note after the end.
 *
 * `compact` keeps only the node, number, name and the now/next word, so a wide
 * screen can show a stage beside the path (the same component, one prop).
 */

export interface ProcessPathProps {
	stages: StudioProcessStage[];
	status: ProcessStatus;
	closingNote?: string;
	/** Link of one stage's row. */
	stageHref: (stageId: string) => string;
	/** The stage shown beside the path (compact). */
	selectedStageId?: string;
	compact?: boolean;
	/** Managers only: the add node, the end/reopen buttons and the rows' menus. */
	canManage?: boolean;
	onAddStage?: () => void;
	onPlanWithAI?: () => void;
	onEnd?: () => void;
	onReopen?: () => void;
	/** The menu of one row (edit, move, skip, remove). */
	rowMenu?: (stage: StudioProcessStage, index: number) => StageRowMenuItem[];
	/** Sentence of a mismatch for a stage, when its activities disagree with it. */
	mismatchLabelOf?: (stage: StudioProcessStage) => string | undefined;
	/** Scroll the first "Now" row into view when the path appears. Default true. */
	scrollToNow?: boolean;
	className?: string;
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function railBetween(stages: StudioProcessStage[], index: number): RailStyle {
	if (index <= 0) return 'none';

	return isBasedOnPrevious(stages, stages[index].stageId) ? 'solid' : 'dashed';
}

const ProcessPath: React.FC<ProcessPathProps> = ({
	stages,
	status,
	closingNote,
	stageHref,
	selectedStageId,
	compact = false,
	canManage = false,
	onAddStage,
	onPlanWithAI,
	onEnd,
	onReopen,
	rowMenu,
	mismatchLabelOf,
	scrollToNow = true,
	className,
}) => {
	const { t } = useTranslation();
	const listRef = useRef<HTMLOListElement>(null);
	const { nowStageIds, nextStageId } = nowAndNext(stages);
	const ended = status === 'goalReached' || status === 'goalNotReached';
	const lastClosed = stages.reduce(
		(last, stage, index) => (stage.state === 'closed' ? index : last),
		-1,
	);
	const allDone =
		stages.length > 0 && stages.every((s) => s.state === 'closed' || s.state === 'skipped');
	const showAdd = canManage && !ended && !compact;
	const firstNowId = nowStageIds[0];

	useEffect(() => {
		if (!scrollToNow || !firstNowId) return;
		if (window.matchMedia?.(REDUCED_MOTION_QUERY).matches) return;
		const row = listRef.current?.querySelector('[aria-current="step"]')?.closest('li');
		if (row && typeof row.scrollIntoView === 'function') {
			row.scrollIntoView({ block: 'center', behavior: 'smooth' });
		}
	}, [firstNowId, scrollToNow]);

	// Into the add node the rail is dashed ("something can be added"), else it runs solid to the goal.
	const lastRailOut: RailStyle = compact ? 'none' : showAdd ? 'dashed' : 'solid';
	const addPrimary = stages.length === 0 || status === 'planning';
	const endPrimary = status === 'running' && allDone;

	return (
		<div className={clsx('process-path', compact && 'process-path--compact', className)}>
			<ol className="process-path__list" ref={listRef} aria-label={t('Stages')}>
				{stages.map((stage, index) => {
					const farSources = farSourceNumbers(stages, stage.stageId).map((number) => ({
						number,
						name: stages[number - 1]?.name ?? '',
					}));
					const isLast = index === stages.length - 1;

					return (
						<StageRow
							key={stage.stageId}
							stage={stage}
							number={index + 1}
							href={stageHref(stage.stageId)}
							now={nowStageIds.includes(stage.stageId)}
							next={stage.stageId === nextStageId}
							farSources={farSources}
							mismatchLabel={mismatchLabelOf?.(stage)}
							railIn={railBetween(stages, index)}
							railOut={isLast ? lastRailOut : railBetween(stages, index + 1)}
							railInDone={index <= lastClosed}
							railOutDone={index < lastClosed}
							compact={compact}
							selected={stage.stageId === selectedStageId}
							menuItems={canManage ? rowMenu?.(stage, index) : undefined}
						/>
					);
				})}

				{showAdd && (
					<li className="process-path__tail process-path__tail--add">
						<div className="process-path__node" aria-hidden="true">
							<span className="process-path__dot" />
						</div>
						<div className="process-path__tail-body">
							<Button
								text={`+ ${t('Add stage')}`}
								variant={addPrimary ? 'primary' : 'secondary'}
								onClick={onAddStage}
							/>
							{onPlanWithAI && stages.length === 0 && (
								<Button
									text={`✨ ${t('Plan with AI')}`}
									variant="secondary"
									onClick={onPlanWithAI}
								/>
							)}
						</div>
					</li>
				)}

				{!compact && (
					<li className="process-path__tail process-path__tail--goal">
						<div className="process-path__node" aria-hidden="true">
							<span className="process-path__flag">⚑</span>
						</div>
						<div className="process-path__tail-body">
							{ended && (
								<>
									<Tag
										processStatus={status}
										glyph={status === 'goalReached' ? '✓' : '✕'}
										size="large"
									>
										{t(`process.status.${status}`)}
									</Tag>
									{closingNote && (
										<p className="process-path__note" dir="auto">
											{closingNote}
										</p>
									)}
									{canManage && (
										<Button text={t('Reopen')} variant="secondary" onClick={onReopen} />
									)}
								</>
							)}
							{!ended && canManage && stages.length > 0 && (
								<Button
									text={t('End the process')}
									variant={endPrimary ? 'primary' : 'secondary'}
									onClick={onEnd}
								/>
							)}
						</div>
					</li>
				)}
			</ol>
		</div>
	);
};

export default ProcessPath;
