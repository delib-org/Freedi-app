import { FC, ReactNode } from 'react';
import clsx from 'clsx';
import styles from './CardEvaluationLayout.module.scss';

interface CardEvaluationLayoutProps {
	/** The row of evaluation circles. */
	faces: ReactNode;
	/** The result chips (they may render nothing). */
	results?: ReactNode;
	/** "The result will be revealed after you rate". */
	hint?: ReactNode;
	/** Footer layout: the wrapper dissolves so the circles, the chips and the
	 *  hint become flex items of the host's footer (faces, then `footerSlot`,
	 *  then chips, then hint). */
	compact?: boolean;
	/** With `compact`: the host's action row, between the circles and the chips. */
	footerSlot?: ReactNode;
	/** With `compact`: a long row of circles keeps its own line on a phone, at
	 *  full tap size. A short row (one or two circles) stays at the start. */
	wrapOnPhone?: boolean;
}

/**
 * One layout for the answer card's evaluation, whatever the evaluation type:
 * stacked (circles, chips, hint) on its own, or flowing into the card's footer
 * so the circles, the card's buttons and the chips share a row.
 */
const CardEvaluationLayout: FC<CardEvaluationLayoutProps> = ({
	faces,
	results,
	hint,
	compact = false,
	footerSlot,
	wrapOnPhone = false,
}) => (
	<div className={clsx(styles.card, compact && styles['card--compact'])}>
		<div
			className={clsx(
				compact && styles.faces,
				compact && wrapOnPhone && styles['faces--wrap-on-phone'],
			)}
		>
			{faces}
		</div>
		{compact && footerSlot}
		{results}
		{hint && <div className={clsx(compact && styles.hint)}>{hint}</div>}
	</div>
);

export default CardEvaluationLayout;
