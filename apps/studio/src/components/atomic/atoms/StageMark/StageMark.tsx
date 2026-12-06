import React from 'react';
import clsx from 'clsx';
import type { StageState } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';

/**
 * StageMark atom — the node of one stage on the path, over `.stage-mark`
 * (styles/atoms/_stage-mark.scss). Its shape is the state: hollow ring
 * (planned), filled dot (open), ticked (closed), dashed with a skip mark
 * (skipped). It always has an accessible name, so state is never colour-only.
 */

export type StageMarkSize = 'small' | 'large';

export interface StageMarkProps {
	state: StageState;
	size?: StageMarkSize;
	/** The stage that is "now" on the path: a soft ring around the node. */
	current?: boolean;
	className?: string;
}

const GLYPHS: Record<StageState, string> = {
	planned: '',
	open: '',
	closed: '✓',
	skipped: '⤼',
};

/** i18n key of the state word (also the accessible name of the node). */
export const STAGE_STATE_KEYS: Record<StageState, string> = {
	planned: 'process.stageState.planned',
	open: 'process.stageState.open',
	closed: 'process.stageState.closed',
	skipped: 'process.stageState.skipped',
};

const StageMark: React.FC<StageMarkProps> = ({
	state,
	size = 'small',
	current = false,
	className,
}) => {
	const { t } = useTranslation();
	const glyph = GLYPHS[state];

	return (
		<span
			role="img"
			aria-label={t(STAGE_STATE_KEYS[state])}
			className={clsx(
				'stage-mark',
				`stage-mark--${state}`,
				size === 'large' && 'stage-mark--large',
				current && 'stage-mark--current',
				className,
			)}
		>
			{glyph && (
				<span className="stage-mark__glyph" aria-hidden="true">
					{glyph}
				</span>
			)}
		</span>
	);
};

export default StageMark;
