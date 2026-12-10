import React from 'react';
import clsx from 'clsx';
import { Link } from 'react-router-dom';
import { stageTools, type StudioProcessStage } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { FactIcon } from '@/components/atomic/atoms/FactIcon';
import { StageMark, STAGE_STATE_KEYS } from '@/components/atomic/atoms/StageMark';
import { firstLine, formatDateRange } from '@/process/stageDraft';
import { PROCESS_TOOL_GLYPHS } from '@/process/toolGlyphs';
import { toolFullLabel } from '@/process/toolLabel';
import StageRowMenu, { type StageRowMenuItem } from './StageRowMenu';

/**
 * StageRow molecule — one row of the process path, over `.stage-row`
 * (styles/molecules/_stage-row.scss). In reading order: node · number · name ·
 * ("Now" / "Next") · [↑n] · {ⓘ} · tool ×n · the row's menu. Second line:
 * purpose · audience · dates. Third line, closed stages only: one line of
 * "What we learned".
 *
 * A path, not a table: no card, no border; the rail beside the node carries
 * the story. The whole row opens the stage (the name's link is stretched over
 * it); the small facts and the menu stay above that link. State is never
 * colour alone: the node's shape, and its accessible name.
 */

export type RailStyle = 'solid' | 'dashed' | 'none';

export interface StageRowSource {
	number: number;
	name: string;
}

export interface StageRowProps {
	stage: StudioProcessStage;
	/** 1-based position in the process. */
	number: number;
	/** Where the row leads (the stage screen). */
	href: string;
	/** An open stage: "Now". */
	now?: boolean;
	/** The first planned stage after the live ones: "Next". */
	next?: boolean;
	/** Sources that are not the stage right before: the `[↑n]` mark. */
	farSources?: StageRowSource[];
	/** Already-translated sentence of a mismatch between the stage and its activities; shows `{ⓘ}`. */
	mismatchLabel?: string;
	/** The rail into the node and out of it (decoration; the node and the number carry the order). */
	railIn?: RailStyle;
	railOut?: RailStyle;
	/** The darker stretch up to the last closed stage. */
	railInDone?: boolean;
	railOutDone?: boolean;
	/** Node, number, name and the now/next word only (beside a stage). */
	compact?: boolean;
	/** The stage shown beside the path. */
	selected?: boolean;
	/** The row's own menu; absent or empty = none (viewers). */
	menuItems?: StageRowMenuItem[];
	className?: string;
}

const StageRow: React.FC<StageRowProps> = ({
	stage,
	number,
	href,
	now = false,
	next = false,
	farSources = [],
	mismatchLabel,
	railIn = 'none',
	railOut = 'none',
	railInDone = false,
	railOutDone = false,
	compact = false,
	selected = false,
	menuItems,
	className,
}) => {
	const { t, tWithParams, currentLanguage } = useTranslation();
	const dates = formatDateRange(stage.startsAt, stage.endsAt, currentLanguage);
	const meta = [
		stage.purpose ? t(`process.purpose.${stage.purpose}`) : '',
		stage.audience ?? '',
		dates,
	].filter(Boolean);
	const skipped = stage.state === 'skipped';
	const learned = stage.state === 'closed' ? firstLine(stage.learned) : '';
	const word = now ? t('Now') : next ? t('Next') : '';
	const count = stage.activities.length;
	const tools = stageTools(stage);
	const accessibleName = [
		`${t('Stage')} ${number}`,
		stage.name,
		t(STAGE_STATE_KEYS[stage.state]),
		word,
		stage.purpose ? t(`process.purpose.${stage.purpose}`) : '',
		count > 0 ? tWithParams('{{count}} activities', { count }) : '',
	]
		.filter(Boolean)
		.join(', ');

	return (
		<li
			className={clsx(
				'stage-row',
				`stage-row--${stage.state}`,
				`stage-row--rail-in-${railIn}`,
				`stage-row--rail-out-${railOut}`,
				railInDone && 'stage-row--rail-in-done',
				railOutDone && 'stage-row--rail-out-done',
				compact && 'stage-row--compact',
				selected && 'stage-row--selected',
				className,
			)}
		>
			<div className="stage-row__node">
				<StageMark state={stage.state} current={now} className="stage-row__mark" />
			</div>

			<div className="stage-row__body">
				<div className="stage-row__main">
					<span className="stage-row__number" aria-hidden="true">
						{number}
					</span>
					<Link
						to={href}
						className="stage-row__link"
						aria-label={accessibleName}
						aria-current={now ? 'step' : undefined}
					>
						<bdi className="stage-row__name">{stage.name}</bdi>
					</Link>
					{word && <span className="stage-row__word">{word}</span>}
				</div>

				{!compact && (
					<div className="stage-row__facts">
						{farSources.length > 0 && (
							<FactIcon
								className="stage-row__source"
								glyph={`↑${farSources.map((source) => source.number).join(',')}`}
								label={`${t('Based on')}: ${farSources.map((s) => `${s.number} ${s.name}`).join(', ')}`}
								strong
							/>
						)}
						{mismatchLabel && <FactIcon glyph="ⓘ" label={mismatchLabel} strong />}
						{tools.map((tool, index) => (
							<FactIcon
								key={tool}
								glyph={PROCESS_TOOL_GLYPHS[tool]}
								label={toolFullLabel(t, tool)}
								count={index === tools.length - 1 ? count : undefined}
								strong
							/>
						))}
						{menuItems && menuItems.length > 0 && (
							<StageRowMenu items={menuItems} label={stage.name} />
						)}
					</div>
				)}

				{!compact && (meta.length > 0 || skipped) && (
					<p className="stage-row__meta">
						{skipped && <span className="stage-row__skipped">{t(STAGE_STATE_KEYS.skipped)}</span>}
						{skipped && stage.skipReason ? ` · ${stage.skipReason}` : ''}
						{skipped && meta.length > 0 ? ' · ' : ''}
						{meta.join(' · ')}
					</p>
				)}

				{!compact && learned && (
					<p className="stage-row__learned" dir="auto">
						{learned}
					</p>
				)}
			</div>
		</li>
	);
};

export default StageRow;
