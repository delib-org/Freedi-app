import React from 'react';
import clsx from 'clsx';
import { Link } from 'react-router-dom';
import { useTranslation } from '@freedi/shared-i18n/react';
import { StageMark } from '@/components/atomic/atoms/StageMark';
import { StageNote } from '@/components/atomic/molecules/StageNote';

/**
 * StageSources molecule — "Based on", the processing note and "Used in", over
 * `.stage-sources` (styles/molecules/_stage-sources.scss). Names the earlier
 * stages this one is based on (each a link), what was done with the material,
 * and the later stages that took this one as a source (the trace read forward).
 *
 * Nothing here moves material between stages (IA §2 rule 1): it is the trace.
 */

export interface StageSourceLink {
	stageId: string;
	/** 1-based number in the process. */
	number: number;
	name: string;
	state: 'planned' | 'open' | 'closed' | 'skipped';
	to: string;
}

export interface StageSourcesProps {
	/** Earlier stages this one is based on, in the stage's own order. */
	sources: StageSourceLink[];
	/** Later stages that name this one as a source. */
	usedIn: StageSourceLink[];
	/** Sources that no longer count (skipped, missing, or not earlier). */
	invalidCount: number;
	/** This is the first stage: there is nothing it could be based on. */
	isFirst: boolean;
	/** The processing note: a content block the screen renders (editable for managers). */
	note?: React.ReactNode;
	/** Opens the edit step (the link inside the "no longer valid" line). */
	onEditStage?: () => void;
	readOnly?: boolean;
	className?: string;
}

const StageSources: React.FC<StageSourcesProps> = ({
	sources,
	usedIn,
	invalidCount,
	isFirst,
	note,
	onEditStage,
	readOnly = false,
	className,
}) => {
	const { t } = useTranslation();
	const empty = sources.length === 0 && invalidCount === 0;

	const list = (items: StageSourceLink[]) => (
		<ul className="stage-sources__list">
			{items.map((item) => (
				<li key={item.stageId} className="stage-sources__item">
					<Link to={item.to} className="stage-sources__link">
						<StageMark state={item.state} />
						<span className="stage-sources__number">{item.number}</span>
						<bdi className="stage-sources__name">{item.name}</bdi>
					</Link>
				</li>
			))}
		</ul>
	);

	return (
		<div className={clsx('stage-sources', className)}>
			<section className="stage-sources__block" aria-labelledby="stage-sources-based">
				<h2 id="stage-sources-based" className="stage-sources__heading">
					{t('Based on')}
				</h2>
				{empty && isFirst && <p className="stage-sources__empty">{t('This is the first stage')}</p>}
				{sources.length > 0 && list(sources)}
				{invalidCount > 0 && (
					<StageNote
						kind="source"
						actionLabel={t('Edit stage')}
						onAction={onEditStage}
						readOnly={readOnly}
					>
						{t('A source of this stage is no longer valid')}
					</StageNote>
				)}
				{note}
			</section>

			{usedIn.length > 0 && (
				<section className="stage-sources__block" aria-labelledby="stage-sources-used">
					<h2 id="stage-sources-used" className="stage-sources__heading">
						{t('Used in')}
					</h2>
					{list(usedIn)}
				</section>
			)}
		</div>
	);
};

export default StageSources;
