import { useEffect, useState } from 'react';
import { StatementSubscription } from '@freedi/shared-types';
import { listenToOwnSubscription } from '@/controllers/db/subscriptions/ownSubscription';
import { useAppSelector } from '@/controllers/hooks/reduxHooks';
import { creatorSelector } from '@/redux/creator/creatorSlice';

/**
 * The signed-in person's own record on a statement, live: `undefined` until it
 * is known, `null` when there is none.
 */
export function useOwnSubscription(
	statementId: string | undefined,
): StatementSubscription | null | undefined {
	const userId = useAppSelector(creatorSelector)?.uid;
	const [known, setKnown] = useState<{ id: string; record: StatementSubscription | null }>();

	useEffect(() => {
		if (!statementId || !userId) return;

		return listenToOwnSubscription(statementId, userId, (record) =>
			setKnown({ id: statementId, record }),
		);
	}, [statementId, userId]);

	return known && known.id === statementId ? known.record : undefined;
}
