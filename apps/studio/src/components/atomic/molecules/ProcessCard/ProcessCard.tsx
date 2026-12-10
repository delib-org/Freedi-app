import React from 'react';
import clsx from 'clsx';
import { Link } from 'react-router-dom';
import type { StudioProcess } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { Tag } from '@/components/atomic/atoms/Tag';
import { PROCESS_STATUS_KEYS } from '@/components/atomic/molecules/ProcessHead';
import { cardSummary } from '@/process/processView';

/**
 * ProcessCard molecule — one process on the Processes list, over
 * `.process-card` (styles/molecules/_process-card.scss).
 *
 * Words on the card: name, goal (two lines at most), status, "Stage n of total"
 * with the open stage's name (or only "{{count}} stages" when none is open).
 * The row of small nodes repeats that sentence as a picture, so it is hidden
 * from assistive tech. No funnel, no member count, no tool chips: they belong
 * to the stages.
 */

export interface ProcessCardProps {
	process: StudioProcess;
	to: string;
	className?: string;
}

const STATUS_GLYPHS = {
	planning: '○',
	running: '●',
	goalReached: '✓',
	goalNotReached: '✕',
} as const;

const ProcessCard: React.FC<ProcessCardProps> = ({ process, to, className }) => {
	const { t, tWithParams } = useTranslation();
	const summary = cardSummary(process);
	const summaryText =
		summary.kind === 'stageOf'
			? `${tWithParams('Stage {{n}} of {{total}}', { n: summary.n, total: summary.total })} · ${summary.stageName}`
			: tWithParams('{{count}} stages', { count: summary.count });

	return (
		<Link to={to} className={clsx('process-card', `process-card--${process.status}`, className)}>
			<span className="process-card__head">
				<bdi className="process-card__name">{process.name}</bdi>
				<Tag processStatus={process.status} glyph={STATUS_GLYPHS[process.status]}>
					{t(PROCESS_STATUS_KEYS[process.status])}
				</Tag>
			</span>
			{process.goal && (
				<span className="process-card__goal" dir="auto">
					{process.goal}
				</span>
			)}
			<span className="process-card__foot">
				{process.stages.length > 0 && (
					<span className="process-card__nodes" aria-hidden="true">
						{process.stages.map((stage) => (
							<span
								key={stage.stageId}
								className={clsx('process-card__node', `process-card__node--${stage.state}`)}
							/>
						))}
					</span>
				)}
				<bdi className="process-card__summary">{summaryText}</bdi>
				<span className="process-card__chevron" aria-hidden="true">
					›
				</span>
			</span>
		</Link>
	);
};

export default ProcessCard;
