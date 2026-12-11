import { FC } from 'react';
import clsx from 'clsx';
import { useTranslation } from '@/controllers/hooks/useTranslation';
import { ResultsStripItem } from '@/view/components/atomic/molecules/ResultsStrip';

interface LikeChipsProps {
	likesCount: number;
	/** Share of the evaluators who liked, 0-100. */
	likePercentage: number;
	showPercentage: boolean;
	/** Flow into the host's footer row (see ResultsStrip `inline`). */
	inline?: boolean;
}

/** Single-like results in Join's chips row (the shared results-strip look). */
const LikeChips: FC<LikeChipsProps> = ({
	likesCount,
	likePercentage,
	showPercentage,
	inline = false,
}) => {
	const { t } = useTranslation();

	return (
		<div className={clsx('results-strip results-strip--chips', inline && 'results-strip--inline')}>
			<div className="results-strip__items" role="group" aria-label={t('Results')}>
				{showPercentage && (
					<ResultsStripItem
						value={`${likePercentage}%`}
						label={t('Liked by')}
						tip={t('scoreTip.liked')}
						isPrimary
					/>
				)}
				<ResultsStripItem value={String(likesCount)} label={t('Likes')} />
			</div>
		</div>
	);
};

export default LikeChips;
