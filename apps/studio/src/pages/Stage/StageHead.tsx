import type { FC } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import type { StageState } from '@freedi/shared-types';
import { useTranslation } from '@freedi/shared-i18n/react';
import { StageMark, STAGE_STATE_KEYS } from '@/components/atomic/atoms/StageMark';
import { Tag } from '@/components/atomic/atoms/Tag';
import { PopMenu, type PopMenuItem } from '@/components/atomic/molecules/PopMenu';
import styles from './StageHead.module.scss';

/**
 * The stage's own head: "Stage 3 of 4" with ‹ › to the neighbouring stages, the
 * state (a word that opens the four states, for managers), "Edit stage" and
 * `[⋯]` (move, skip, remove). The pager is hidden where the path is beside the
 * stage (`hidePager`), because the path already does that job.
 */

const STATES: readonly StageState[] = ['planned', 'open', 'closed', 'skipped'];

export interface StageHeadProps {
	state: StageState;
	number: number;
	total: number;
	previousHref?: string;
	nextHref?: string;
	hidePager?: boolean;
	canManage: boolean;
	editHref: string;
	menuItems: PopMenuItem[];
	onChangeState: (next: StageState) => void;
	className?: string;
}

const StageHead: FC<StageHeadProps> = ({
	state,
	number,
	total,
	previousHref,
	nextHref,
	hidePager = false,
	canManage,
	editHref,
	menuItems,
	onChangeState,
	className,
}) => {
	const { t, tWithParams } = useTranslation();
	const stateItems: PopMenuItem[] = STATES.map((id) => ({
		id,
		label: t(STAGE_STATE_KEYS[id]),
		current: id === state,
		onSelect: () => {
			if (id !== state) onChangeState(id);
		},
	}));

	return (
		<div className={clsx(styles.head, className)}>
			{!hidePager && (
				<nav className={styles.pager} aria-label={t('Stages')}>
					{previousHref ? (
						<Link to={previousHref} className={styles.step} aria-label={t('Previous stage')}>
							<span aria-hidden="true">‹</span>
						</Link>
					) : (
						<span className={styles.step} aria-hidden="true" />
					)}
					<span className={styles.count}>
						{tWithParams('Stage {{n}} of {{total}}', { n: number, total })}
					</span>
					{nextHref ? (
						<Link to={nextHref} className={styles.step} aria-label={t('Next stage')}>
							<span aria-hidden="true">›</span>
						</Link>
					) : (
						<span className={styles.step} aria-hidden="true" />
					)}
				</nav>
			)}

			<div className={styles.controls}>
				{canManage ? (
					<PopMenu
						variant="pill"
						ariaLabel={t('Stage state')}
						items={stateItems}
						trigger={
							<>
								<StageMark state={state} />
								<span>{t(STAGE_STATE_KEYS[state])}</span>
								<span aria-hidden="true">▾</span>
							</>
						}
					/>
				) : (
					<Tag stageState={state}>{t(STAGE_STATE_KEYS[state])}</Tag>
				)}

				{canManage && (
					<>
						<Link to={editHref} className={styles.flat}>
							<span aria-hidden="true">✎</span>
							<span>{t('Edit stage')}</span>
						</Link>
						<PopMenu items={menuItems} ariaLabel={t('More actions')} />
					</>
				)}
			</div>
		</div>
	);
};

export default StageHead;
