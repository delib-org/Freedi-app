import { createHash } from 'crypto';
import { FakeFirestore } from './fakeFirestore';

/**
 * Class pentest M-2: classCloneLesson refuses anonymous callers and is rate
 * limited, so a script cannot clone until the million class codes run out.
 */

const mockFake = new FakeFirestore();
jest.mock('../../db', () => ({
	db: {
		collection: (name: string) => mockFake.asFirestore().collection(name),
		runTransaction: (fn: never) => mockFake.asFirestore().runTransaction(fn),
	},
}));

import { cloneLesson, classCloneLesson } from '../fn_classCloneLesson';

const SOURCE = 'mine';

function seedSource(fake: FakeFirestore, uid: string, anonymous: boolean): void {
	fake.seed(`statements/${SOURCE}`, {
		statementId: SOURCE,
		statement: 'x',
		parentId: 'top',
		topParentId: SOURCE,
		statementType: 'question',
		creatorId: uid,
		creator: { uid, displayName: '', isAnonymous: anonymous },
		statementSettings: { lessonPlan: { steps: ['waiting'], stepIndex: 0 } },
	});
}

interface FakeCall {
	auth: { uid: string; token: { firebase: { sign_in_provider: string } } };
	data: unknown;
	rawRequest: { headers: Record<string, string> };
}

const call = (uid: string, data: unknown, provider: string, ip = '1.2.3.4'): FakeCall => ({
	auth: { uid, token: { firebase: { sign_in_provider: provider } } },
	data,
	rawRequest: { headers: { 'x-forwarded-for': ip } },
});

const codeOf = async (request: FakeCall): Promise<string> => {
	try {
		await (classCloneLesson as unknown as { run: (r: FakeCall) => Promise<unknown> }).run(request);

		return 'ok';
	} catch (error) {
		return (error as { code?: string }).code ?? 'unknown';
	}
};

beforeEach(() => {
	// The shared jest.setup Timestamp mock returns an object the fake's JSON clone cannot
	// keep, which would make the limiter fail open; a plain number keeps the counters real.
	jest.requireMock('firebase-admin/firestore').Timestamp.fromMillis = (ms: number): number => ms;
	mockFake.docs.clear();
});

describe('classCloneLesson (M-2)', () => {
	it('an anonymous account cannot clone its own lessonPlan statement into class codes', async () => {
		const fake = new FakeFirestore();
		seedSource(fake, 'anon1', true);
		for (let i = 0; i < 5; i++) {
			await expect(
				cloneLesson(
					fake.asFirestore(),
					{ uid: 'anon1', displayName: '', isAnonymous: true },
					{ sourceMainId: SOURCE, newMainId: `squat${i}` },
				),
			).rejects.toMatchObject({ code: 'permission-denied' });
		}
		expect(fake.list('classCodes')).toHaveLength(0);
	});

	it('the callable refuses anonymous callers before any counter', async () => {
		seedSource(mockFake, 'anon1', true);
		const code = await codeOf(
			call('anon1', { sourceMainId: SOURCE, newMainId: 'n1' }, 'anonymous'),
		);
		expect(code).toBe('permission-denied');
		expect(mockFake.list('apiRateLimits')).toHaveLength(0);
		expect(mockFake.list('classCodes')).toHaveLength(0);
	});

	it('refuses malformed ids before any counter', async () => {
		const code = await codeOf(call('t1', { sourceMainId: 'a/b', newMainId: 'n1' }, 'google.com'));
		expect(code).toBe('invalid-argument');
		expect(mockFake.list('apiRateLimits')).toHaveLength(0);
	});

	it('a teacher clones, and is stopped at the per-uid budget', async () => {
		seedSource(mockFake, 't1', false);
		expect(await codeOf(call('t1', { sourceMainId: SOURCE, newMainId: 'c0' }, 'google.com'))).toBe(
			'ok',
		);
		expect(mockFake.list('apiRateLimits').length).toBeGreaterThan(0);
		mockFake.seed('apiRateLimits/classCloneLesson__uid__t1', {
			windowStart: Date.now(),
			count: 20,
		});
		expect(await codeOf(call('t1', { sourceMainId: SOURCE, newMainId: 'c1' }, 'google.com'))).toBe(
			'resource-exhausted',
		);
	});

	it('one address has a ceiling too', async () => {
		seedSource(mockFake, 't2', false);
		const hash = createHash('sha256').update('7.7.7.7').digest('hex').slice(0, 32);
		mockFake.seed(`apiRateLimits/classCloneLesson__ip__${hash}`, {
			windowStart: Date.now(),
			count: 10_000,
		});
		const code = await codeOf(
			call('t2', { sourceMainId: SOURCE, newMainId: 'c2' }, 'google.com', '7.7.7.7'),
		);
		expect(code).toBe('resource-exhausted');
	});
});
