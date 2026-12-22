import { FakeFirestore } from './fakeFirestore';

/**
 * Class pentest M-3: a code of an ended or removed lesson answers like an unknown
 * code, a miss costs double, and this budget fails closed when the limiter errors.
 */

const mockFake = new FakeFirestore();
const mockState = { failTransactions: false };
jest.mock('../../db', () => ({
	db: {
		collection: (name: string) => mockFake.asFirestore().collection(name),
		runTransaction: (fn: never) => {
			if (mockState.failTransactions) return Promise.reject(new Error('contention'));

			return mockFake.asFirestore().runTransaction(fn);
		},
	},
}));

import { classResolveCode, resolveCode } from '../fn_classResolveCode';
import { RATE_BUDGETS } from '../../config/rateBudgets';

const CODE = '123456';

function seedLesson(settings: Record<string, unknown>): void {
	mockFake.seed(`classCodes/${CODE}`, { mainId: 'lesson1', createdAt: 1 });
	mockFake.seed('statements/lesson1', { statementId: 'lesson1', statementSettings: settings });
}

interface FakeCall {
	auth: { uid: string; token: { firebase: { sign_in_provider: string } } };
	data: unknown;
	rawRequest: { headers: Record<string, string> };
}

const call = (uid: string, code: string): FakeCall => ({
	auth: { uid, token: { firebase: { sign_in_provider: 'anonymous' } } },
	data: { code },
	rawRequest: { headers: { 'x-forwarded-for': '1.2.3.4' } },
});

const answer = async (request: FakeCall): Promise<{ mainId?: string | null; code?: string }> => {
	try {
		return await (
			classResolveCode as unknown as { run: (r: FakeCall) => Promise<{ mainId: string | null }> }
		).run(request);
	} catch (error) {
		return { code: (error as { code?: string }).code };
	}
};

const uidCount = (uid: string): number =>
	(mockFake.read(`apiRateLimits/classResolveCode__uid__${uid}`)?.count as number | undefined) ?? 0;

beforeEach(() => {
	// The shared jest.setup Timestamp mock returns an object the fake's JSON clone cannot
	// keep, which would make the limiter fail open; a plain number keeps the counters real.
	jest.requireMock('firebase-admin/firestore').Timestamp.fromMillis = (ms: number): number => ms;
	mockFake.docs.clear();
	mockState.failTransactions = false;
});

describe('classResolveCode (M-3)', () => {
	it('answers an open lesson', async () => {
		seedLesson({ lessonPlan: { steps: ['waiting'], stepIndex: 0 } });
		await expect(resolveCode(mockFake.asFirestore(), { code: CODE })).resolves.toEqual({
			mainId: 'lesson1',
		});
	});

	it('answers an ended lesson exactly as an unknown code', async () => {
		seedLesson({ lessonPlan: { steps: ['waiting'], stepIndex: 0, status: 'ended' } });
		const unknown = await resolveCode(mockFake.asFirestore(), { code: '654321' });
		await expect(resolveCode(mockFake.asFirestore(), { code: CODE })).resolves.toEqual(unknown);
		expect(unknown).toEqual({ mainId: null });
	});

	it('answers a removed lesson exactly as an unknown code', async () => {
		seedLesson({ lessonPlan: { steps: ['waiting'], stepIndex: 0 }, lessonRemovedAt: 5 });
		await expect(resolveCode(mockFake.asFirestore(), { code: CODE })).resolves.toEqual({
			mainId: null,
		});
	});

	it('answers null when the lesson statement is gone', async () => {
		mockFake.seed(`classCodes/${CODE}`, { mainId: 'gone', createdAt: 1 });
		await expect(resolveCode(mockFake.asFirestore(), { code: CODE })).resolves.toEqual({
			mainId: null,
		});
	});

	it('charges a miss double and a hit once', async () => {
		seedLesson({ lessonPlan: { steps: ['waiting'], stepIndex: 0 } });
		expect(await answer(call('hit', CODE))).toEqual({ mainId: 'lesson1' });
		expect(uidCount('hit')).toBe(1);
		expect(await answer(call('miss', '654321'))).toEqual({ mainId: null });
		expect(uidCount('miss')).toBe(2);
	});

	it('a guesser is cut off after 15 misses, not 30', async () => {
		let refused = 0;
		for (let i = 0; i < 20; i++) {
			if ((await answer(call('guesser', '654321'))).code === 'resource-exhausted') refused++;
		}
		expect(uidCount('guesser')).toBe(30);
		expect(refused).toBe(5);
	});

	it('a whole class behind one address is not counted as one person (T3)', async () => {
		seedLesson({ lessonPlan: { steps: ['waiting'], stepIndex: 0 } });
		const students = Array.from({ length: 40 }, (_, i) => `student${i}`);
		const answers = await Promise.all(students.map((uid) => answer(call(uid, CODE))));

		expect(answers.every((a) => a.mainId === 'lesson1')).toBe(true);
		const ipDocs = [...mockFake.docs.keys()].filter((path) =>
			path.startsWith('apiRateLimits/classResolveCode__ip__'),
		);
		expect(ipDocs).toEqual([]);
	});

	it('still counts per uid and globally, and still fails closed (T3)', () => {
		expect(RATE_BUDGETS.classResolveCode).toMatchObject({
			perUidPerHour: 30,
			globalPerDay: 100000,
			failClosed: true,
		});
		expect(RATE_BUDGETS.classResolveCode.perIpPerHour).toBeUndefined();
	});

	it('is kept warm with one instance (T2)', () => {
		const options = (classResolveCode as unknown as { __endpoint: { minInstances?: number } })
			.__endpoint;

		expect(options.minInstances).toBe(1);
	});

	it('fails closed when the limiter itself errors', async () => {
		seedLesson({ lessonPlan: { steps: ['waiting'], stepIndex: 0 } });
		mockState.failTransactions = true;
		expect((await answer(call('u', CODE))).code).toBe('resource-exhausted');
	});
});
