import type { Request, Response } from 'firebase-functions/v1';
import { FakeFirestore } from '../classroom/__tests__/fakeFirestore';
import {
	highestRoomNumber,
	isValidRoomSize,
	parseScrambleQuestions,
	uniqueJoinedMembers,
} from '../rooms/splitInput';

const fake = new FakeFirestore();
const batchSizes: number[] = [];

jest.mock('../index', () => ({
	get db() {
		const real = fake.asFirestore();
		const batch = real.batch.bind(real);
		real.batch = (() => {
			const b = batch() as unknown as { size: number; commit: () => Promise<void> };
			const commit = b.commit.bind(b);
			b.commit = async () => {
				batchSizes.push(b.size);
				await commit();
			};

			return b;
		}) as unknown as typeof real.batch;

		return real;
	},
}));

jest.mock('firebase-functions', () => ({
	logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

jest.mock('../utils/httpAuth', () => ({
	requireStatementAdmin: jest.fn(async () => ({ statementId: 'q1' })),
}));

jest.mock('../utils/errorHandling', () => ({
	logError: jest.fn((e: unknown) => console.info('logError', e)),
}));

import { splitJoinedOption } from '../fn_splitJoinedOption';

const OPTION = 'opt1';
const PARENT = 'q1';

interface Reply {
	status: number;
	body: Record<string, unknown>;
}

async function press(body: Record<string, unknown>): Promise<Reply> {
	const reply: Reply = { status: 200, body: {} };
	const res = {
		status: (code: number) => {
			reply.status = code;

			return res;
		},
		json: (b: Record<string, unknown>) => {
			reply.body = b;

			return res;
		},
	} as unknown as Response;
	await splitJoinedOption(
		{
			body: { optionStatementId: OPTION, parentStatementId: PARENT, roomSize: 5, ...body },
		} as Request,
		res,
		'admin',
	);

	return reply;
}

function seedOption(n: number, extra: Array<Record<string, unknown>> = []): void {
	const joined = Array.from({ length: n }, (_, i) => ({ uid: `u${i}`, displayName: `U${i}` }));
	fake.seed(`statements/${OPTION}`, {
		statementId: OPTION,
		parentId: PARENT,
		statement: 'Option',
		joined: [...joined, ...extra],
	});
}

function activeSettings(statementId: string): Array<Record<string, unknown>> {
	return fake
		.list('roomsSettings')
		.filter((d) => d.statementId === statementId && d.status === 'active');
}

beforeEach(() => {
	fake.docs.clear();
	batchSizes.length = 0;
});

describe('splitJoinedOption', () => {
	it('splits 480 members into rooms without any batch over 500 writes', async () => {
		seedOption(480);
		const r = await press({ roomSize: 6 });

		expect(r.status).toBe(200);
		expect(r.body.totalParticipants).toBe(480);
		expect(Math.max(...batchSizes)).toBeLessThanOrEqual(500);
		expect(fake.list('roomParticipants')).toHaveLength(480);
		expect(activeSettings(OPTION)).toHaveLength(1);
	});

	it('dedupes uids and skips entries without a uid', async () => {
		seedOption(6, [{ displayName: 'ghost' }, { uid: 'u1', displayName: 'again' }]);
		const r = await press({ roomSize: 3 });

		expect(r.status).toBe(200);
		expect(r.body.totalParticipants).toBe(6);
	});

	it('numbers rooms from 1 again on a re-split of the same option', async () => {
		seedOption(6);
		await press({ roomSize: 3 });
		const second = await press({ roomSize: 3 });

		const numbers = (second.body.rooms as Array<{ roomNumber: number }>).map((x) => x.roomNumber);
		expect(numbers.sort()).toEqual([1, 2]);
		expect(activeSettings(OPTION)).toHaveLength(1);
	});

	it('continues numbering after rooms of other options, past 30 active settings', async () => {
		seedOption(4);
		for (let i = 0; i < 35; i++) {
			fake.seed(`roomsSettings/s${i}`, {
				settingsId: `s${i}`,
				statementId: `other${i}`,
				topParentId: PARENT,
				status: 'active',
			});
			fake.seed(`rooms/r${i}`, { roomId: `r${i}`, settingsId: `s${i}`, roomNumber: i + 1 });
		}
		const r = await press({ roomSize: 2 });

		expect(r.status).toBe(200);
		const numbers = (r.body.rooms as Array<{ roomNumber: number }>).map((x) => x.roomNumber);
		expect(Math.min(...numbers)).toBe(36);
	});

	it('refuses a second press while the first is still running', async () => {
		seedOption(6);
		fake.seed(`roomsSettings/splitLock--${OPTION}`, { lockedAt: Date.now() });
		const r = await press({});

		expect(r.status).toBe(409);
		expect(activeSettings(OPTION)).toHaveLength(0);
	});

	it('rejects a room size that is not a sane whole number', async () => {
		seedOption(6);

		expect((await press({ roomSize: 2.5 })).status).toBe(400);
		expect((await press({ roomSize: 1000 })).status).toBe(400);
		expect((await press({ roomSize: '5' })).status).toBe(400);
		expect((await press({ scrambleByQuestions: 'x' })).status).toBe(400);
	});

	it('releases the lock so the next press works', async () => {
		seedOption(6);
		expect((await press({ roomSize: 3 })).status).toBe(200);
		expect((await press({ roomSize: 3 })).status).toBe(200);
	});
});

describe('splitInput helpers', () => {
	it('validates room size and question lists', () => {
		expect(isValidRoomSize(2)).toBe(true);
		expect(isValidRoomSize(1)).toBe(false);
		expect(isValidRoomSize(NaN)).toBe(false);
		expect(parseScrambleQuestions(undefined)).toEqual([]);
		expect(parseScrambleQuestions(['a', 'a', 'b'])).toEqual(['a', 'b']);
		expect(parseScrambleQuestions([1])).toBeNull();
		expect(parseScrambleQuestions(Array(11).fill('a'))).toBeNull();
	});

	it('finds the highest room number outside the excluded settings', () => {
		const rooms = [
			{ settingsId: 'old', roomNumber: 9 },
			{ settingsId: 'x', roomNumber: 4 },
		];
		expect(highestRoomNumber(rooms, new Set(['old']))).toBe(4);
		expect(highestRoomNumber([], new Set())).toBe(0);
	});

	it('keeps the first of each uid', () => {
		const out = uniqueJoinedMembers([
			{ uid: 'a', displayName: '1' },
			{ uid: 'a', displayName: '2' },
			{ displayName: 'no uid' } as never,
		]);
		expect(out).toHaveLength(1);
		expect(out[0].displayName).toBe('1');
	});
});
