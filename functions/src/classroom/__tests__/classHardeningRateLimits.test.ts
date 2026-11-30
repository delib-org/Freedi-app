import { createHash } from 'crypto';
import { FakeFirestore } from './fakeFirestore';
import * as fx from './registrationFixture';

/**
 * Class pentest H-3: the join-class entry points must refuse the cheap cases
 * (anonymous, bad input, unknown lesson) BEFORE they charge the global daily
 * counter, and each carries a per-address budget sized for a school.
 */

const mockFake = new FakeFirestore();
jest.mock('../../db', () => ({
	db: {
		collection: (name: string) => mockFake.asFirestore().collection(name),
		runTransaction: (fn: never) => mockFake.asFirestore().runTransaction(fn),
	},
}));

import { classStartLesson } from '../fn_classStartLesson';
import { classArriveByName } from '../registration/fn_classArriveByName';

interface FakeCall {
	auth: { uid: string; token: { firebase: { sign_in_provider: string } } };
	data: unknown;
	rawRequest: { headers: Record<string, string> };
}

const call = (uid: string, data: unknown, provider = 'google.com', ip = '1.2.3.4'): FakeCall => ({
	auth: { uid, token: { firebase: { sign_in_provider: provider } } },
	data,
	rawRequest: { headers: { 'x-forwarded-for': ip } },
});

const run = (fn: unknown, request: FakeCall): Promise<unknown> =>
	(fn as { run: (r: FakeCall) => Promise<unknown> }).run(request);

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
	try {
		await promise;

		return 'ok';
	} catch (error) {
		return (error as { code?: string }).code ?? 'unknown';
	}
};

const limiterDocs = (): number => mockFake.list('apiRateLimits').length;
const ipDoc = (budget: string, ip: string): string =>
	`apiRateLimits/${budget}__ip__${createHash('sha256').update(ip).digest('hex').slice(0, 32)}`;

beforeEach(() => {
	// The shared jest.setup Timestamp mock returns an object the fake's JSON clone cannot
	// keep, which would make the limiter fail open; a plain number keeps the counters real.
	jest.requireMock('firebase-admin/firestore').Timestamp.fromMillis = (ms: number): number => ms;
	mockFake.docs.clear();
	for (const [path, data] of fx.connectedRoom().docs) mockFake.docs.set(path, data);
});

describe('classStartLesson (H-3)', () => {
	it('refuses an anonymous caller without touching any counter', async () => {
		const codes: string[] = [];
		for (let i = 0; i < 40; i++) {
			codes.push(
				await codeOf(
					run(
						classStartLesson,
						call(`anon${i % 2}`, { planId: 'p', gameId: 'g', newMainId: `n${i}` }, 'anonymous'),
					),
				),
			);
		}
		expect(new Set(codes)).toEqual(new Set(['permission-denied']));
		expect(limiterDocs()).toBe(0);
	});

	it('refuses malformed input without touching any counter', async () => {
		const code = await codeOf(run(classStartLesson, call('teacher1', { planId: 'a/b' })));
		expect(code).toBe('invalid-argument');
		expect(limiterDocs()).toBe(0);
	});

	it('charges a signed-in teacher with valid input, and stops one address at its ceiling', async () => {
		await codeOf(run(classStartLesson, call('t1', { planId: 'p', gameId: 'g', newMainId: 'n1' })));
		expect(limiterDocs()).toBeGreaterThan(0);
		mockFake.seed(ipDoc('classStartLesson', '9.9.9.9'), { windowStart: Date.now(), count: 10_000 });
		const code = await codeOf(
			run(
				classStartLesson,
				call('t2', { planId: 'p', gameId: 'g', newMainId: 'n2' }, 'google.com', '9.9.9.9'),
			),
		);
		expect(code).toBe('resource-exhausted');
	});
});

describe('classArriveByName (H-3)', () => {
	it('one uid with a made-up mainId per call spends no counter at all', async () => {
		for (let i = 0; i < 100; i++) {
			const code = await codeOf(
				run(
					classArriveByName,
					call('oneUid', { mainId: `nope${i}`, fullName: 'Aa Bb' }, 'anonymous'),
				),
			);
			expect(code).not.toBe('resource-exhausted');
		}
		expect(limiterDocs()).toBe(0);
	});

	it('a bad name is refused before any counter', async () => {
		const code = await codeOf(
			run(classArriveByName, call('u', { mainId: fx.MAIN, fullName: '' }, 'anonymous')),
		);
		expect(code).toBe('invalid-argument');
		expect(limiterDocs()).toBe(0);
	});

	it('a real lesson is charged, and one address has a ceiling', async () => {
		await codeOf(
			run(classArriveByName, call('u1', { mainId: fx.MAIN, fullName: 'Zed Zed' }, 'anonymous')),
		);
		expect(limiterDocs()).toBeGreaterThan(0);
		mockFake.seed(ipDoc('classArriveByName', '8.8.8.8'), {
			windowStart: Date.now(),
			count: 100_000,
		});
		const code = await codeOf(
			run(
				classArriveByName,
				call('u2', { mainId: fx.MAIN, fullName: 'Zed Zed' }, 'anonymous', '8.8.8.8'),
			),
		);
		expect(code).toBe('resource-exhausted');
	});

	it('a school of 40 students behind one address is not throttled', async () => {
		for (let i = 0; i < 40; i++) {
			const code = await codeOf(
				run(
					classArriveByName,
					call(`kid${i}`, { mainId: fx.MAIN, fullName: 'Zed Zed' }, 'anonymous', '5.5.5.5'),
				),
			);
			expect(code).toBe('ok');
		}
	});
});
