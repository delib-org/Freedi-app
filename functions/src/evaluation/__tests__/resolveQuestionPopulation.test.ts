import type { Firestore } from 'firebase-admin/firestore';
import {
	declaredPopulationOf,
	resolveLoadedQuestionPopulation,
	resolveQuestionPopulation,
} from '../resolveQuestionPopulation';

type Doc = Record<string, unknown>;

function firestoreWith(docs: Record<string, Doc>): { firestore: Firestore; reads: string[] } {
	const reads: string[] = [];
	const firestore = {
		collection: () => ({
			doc: (id: string) => ({
				get: async () => {
					reads.push(id);

					return { data: () => docs[id] };
				},
			}),
		}),
	} as unknown as Firestore;

	return { firestore, reads };
}

const declares = (targetPopulation: number): Doc => ({ evaluationSettings: { targetPopulation } });

describe('resolveQuestionPopulation', () => {
	it('reads the question and its top group, and prefers the question', async () => {
		const { firestore, reads } = firestoreWith({
			q: { ...declares(12), topParentId: 'top' },
			top: declares(400),
		});
		expect(await resolveQuestionPopulation(firestore, 'q')).toBe(12);
		expect(reads).toEqual(['q', 'top']);
	});

	it('falls back to the top group, and to undefined when nobody declared a size', async () => {
		const declared = firestoreWith({ q: { topParentId: 'top' }, top: declares(400) });
		expect(await resolveQuestionPopulation(declared.firestore, 'q')).toBe(400);
		const open = firestoreWith({ q: { topParentId: 'top' }, top: {} });
		expect(await resolveQuestionPopulation(open.firestore, 'q')).toBeUndefined();
	});
});

describe('resolveLoadedQuestionPopulation', () => {
	it('reads only the top group when the caller already holds the question', async () => {
		const { firestore, reads } = firestoreWith({ top: declares(400) });
		expect(await resolveLoadedQuestionPopulation(firestore, 'q', { topParentId: 'top' })).toBe(400);
		expect(reads).toEqual(['top']);
	});

	it('reads nothing when the question is its own top', async () => {
		const { firestore, reads } = firestoreWith({});
		const question = { ...declares(7), topParentId: 'q' };
		expect(await resolveLoadedQuestionPopulation(firestore, 'q', question)).toBe(7);
		expect(reads).toEqual([]);
	});
});

describe('declaredPopulationOf', () => {
	it('walks question then top, with no I/O', () => {
		expect(declaredPopulationOf(declares(5), declares(50))).toBe(5);
		expect(declaredPopulationOf({}, declares(50))).toBe(50);
		expect(declaredPopulationOf({}, undefined)).toBeUndefined();
	});
});
