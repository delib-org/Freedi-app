import { useEffect } from 'react';
import { isContainer, type Creator } from '@freedi/shared-types';
import { useAppSelector } from '@/controllers/hooks/reduxHooks';
import {
	listenToStatement,
	listenToStatementSubscription,
} from '@/controllers/db/statements/listenToStatements';
import { statementSelector } from '@/redux/statements/statementsSlice';

/** Opens one level and the person's own record on it; nothing for an absent id. */
function useLevelListener(levelId: string | undefined, creator: Creator | null | undefined): void {
	const uid = creator?.uid;

	useEffect(() => {
		if (!levelId || !creator || !uid) return;
		const stopStatement = listenToStatement(levelId);
		const stopSubscription = listenToStatementSubscription(levelId, creator);

		return () => {
			stopStatement();
			stopSubscription();
		};
	}, [levelId, uid]);
}

/** The level above an item; undefined for a container, which answers for itself. */
function useLevelAbove(statementId: string | undefined): string | undefined {
	return useAppSelector((state) => {
		const statement = statementSelector(statementId)(state);

		return statement && !isContainer(statement) ? statement.parentId : undefined;
	});
}

/**
 * An answer or a message opened on its own page shows host tools to the hosts of
 * the question above it, so that question (two levels up at most, as in the
 * database rules) and the top bring the person's record along.
 */
export function useHostLevelListeners(
	statementId: string | undefined,
	creator: Creator | null | undefined,
): void {
	const parentId = useLevelAbove(statementId);
	const aboveParentId = useLevelAbove(parentId);
	const topParentId = useAppSelector((state) =>
		parentId ? statementSelector(statementId)(state)?.topParentId : undefined,
	);
	const isTopAnotherLevel = topParentId !== parentId && topParentId !== aboveParentId;

	useLevelListener(parentId, creator);
	useLevelListener(aboveParentId, creator);
	useLevelListener(isTopAnotherLevel ? topParentId : undefined, creator);
}
