import React, { FC, useMemo } from 'react';
import { useParams } from 'react-router';
import { OptionBar } from '../optionBar/OptionBar';
import styles from './VotingArea.module.scss';
import { getSortedVotingOptions, isVerticalOptionBar } from './VotingAreaCont';
import useWindowDimensions from '@/controllers/hooks/useWindowDimensions';

import { useSelector } from 'react-redux';
import { statementSelectorById } from '@/redux/statements/statementsSlice';
import { Statement } from '@freedi/shared-types';
import { guardScoreSort } from '../../../questionScreen/canSeeScore';

interface VotingAreaProps {
	setStatementInfo: React.Dispatch<React.SetStateAction<Statement | undefined>>;
	subStatements: Statement[];
	setShowInfo: React.Dispatch<React.SetStateAction<boolean>>;
	totalVotes: number;
	selectionsById: Record<string, number>;
	votedOptionId: string;
	castVote: (option: Statement) => Promise<void>;
	showTallies: boolean;
}

const VotingArea: FC<VotingAreaProps> = ({
	setStatementInfo,
	subStatements,
	setShowInfo,
	totalVotes,
	selectionsById,
	votedOptionId,
	castVote,
	showTallies,
}) => {
	const { statementId, sort } = useParams();
	const statement = useSelector(statementSelectorById(statementId));
	const { width } = useWindowDimensions();

	// Memoize sorted options to prevent expensive sort on every render
	const options = useMemo(() => {
		if (!statement) return [];

		return getSortedVotingOptions({
			statement,
			subStatements,
			sort: sort && guardScoreSort(sort, showTallies),
		});
	}, [statement, subStatements, sort, showTallies]);

	const optionsCount = options.length;
	const shouldShowVerticalBar = useMemo(
		() => isVerticalOptionBar(width, optionsCount),
		[width, optionsCount],
	);

	if (!statement) return null;

	return (
		<div
			className={`${styles.votingArea} ${shouldShowVerticalBar ? styles.vertical : styles.horizontal}`}
		>
			{options.map((option, i) => {
				return (
					<OptionBar
						isVertical={shouldShowVerticalBar}
						key={option.statementId}
						order={i}
						option={option}
						selections={selectionsById[option.statementId] ?? 0}
						isSelected={votedOptionId === option.statementId}
						castVote={castVote}
						totalVotes={totalVotes}
						showTallies={showTallies}
						setShowInfo={setShowInfo}
						setStatementInfo={setStatementInfo}
						optionsCount={optionsCount}
						screenWidth={width}
					/>
				);
			})}
		</div>
	);
};

export default VotingArea;
