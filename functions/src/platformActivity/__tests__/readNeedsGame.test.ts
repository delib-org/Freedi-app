import type { Firestore } from 'firebase-admin/firestore';
import { readNeedsGame } from '../readNeedsGame';

type Rows = Record<string, Record<string, unknown>[]>;

function dbWith(rows: Rows): Firestore {
	const query = (name: string) => {
		const self = {
			where: () => self,
			orderBy: () => self,
			select: () => self,
			limit: () => self,
			get: async () => {
				const docs = (rows[name] ?? []).map((row) => ({ data: () => row }));

				return { docs, size: docs.length };
			},
		};

		return self;
	};

	return { collection: query } as unknown as Firestore;
}

describe('readNeedsGame', () => {
	it('counts needs and proposals as written, picks and ratings one by one', async () => {
		const { entries } = await readNeedsGame(
			dbWith({
				classRawNeeds: [{ mainId: 'l', uid: 'a', sentAt: 1 }],
				classGroupProposals: [{ mainId: 'l', sent: { sentBy: 'b', sentAt: 2 } }],
				classNeedChoices: [{ mainId: 'l', uid: 'a', ranked: ['x', 'y'], updatedAt: 3 }],
				classProposalRatings: [
					{ mainId: 'l', uid: 'a', ratings: { k: 1, j: 0, i: -1 }, updatedAt: 4 },
				],
			}),
			0,
		);

		expect(entries).toEqual([
			{ lessonId: 'l', personId: 'a', at: 1, count: 1, isWritten: true },
			{ lessonId: 'l', personId: 'b', at: 2, count: 1, isWritten: true },
			{ lessonId: 'l', personId: 'a', at: 3, count: 2, isWritten: false },
			{ lessonId: 'l', personId: 'a', at: 4, count: 3, isWritten: false },
		]);
	});

	it('ignores proposals that were handed out and not judged', async () => {
		const { entries } = await readNeedsGame(
			dbWith({
				classProposalRatings: [{ mainId: 'l', uid: 'a', ratings: {}, updatedAt: 4 }],
				classComparisons: [{ mainId: 'l', uid: 'a', dealtAt: 4 }],
			}),
			0,
		);

		expect(entries).toEqual([]);
	});
});
