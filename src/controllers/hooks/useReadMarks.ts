import { useEffect } from 'react';
import { fetchReadMarks } from '@/controllers/db/readMarks/readMarks';

/** Loads what this person has read in each space, once per space per session. */
export function useReadMarks(
	userId: string | undefined,
	spaceIds: ReadonlyArray<string | undefined>,
): void {
	const signature = [...new Set(spaceIds.filter(Boolean))].sort().join('|');

	useEffect(() => {
		if (!userId || !signature) return;
		signature.split('|').forEach((spaceId) => void fetchReadMarks(userId, spaceId));
	}, [userId, signature]);
}
