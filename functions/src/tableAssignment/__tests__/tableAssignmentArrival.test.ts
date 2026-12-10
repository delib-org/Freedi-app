import type { TableAssignment, TableAssignmentRun } from '@freedi/shared-types';
import { FakeFirestore } from '../../classroom/__tests__/fakeFirestore';
import { markRegistrationArrived } from '../arrival';
import { arrive } from '../fn_tablesArrive';
import { choicesByTopic } from '../fn_tablesChoices';
import { computePreview } from '../fn_tablesComputePreview';
import { markArrival } from '../fn_tablesMarkArrival';
import { openArrival } from '../fn_tablesOpenArrival';
import { publishRun } from '../fn_tablesPublishRun';
import { register } from '../fn_tablesRegister';
import { setStatus } from '../fn_tablesSetStatus';
import { savePreferences } from '../fn_tablesSavePreferences';
import {
	HOST,
	NOW,
	SID,
	expectRefusal,
	participantPath,
	rosterPath,
	seedPublishedRun,
	seedRegistration,
	seedSession,
	seedTopics,
} from './tablesTestKit';

const sessionOf = (fake: FakeFirestore): TableAssignment =>
	fake.read(`tableAssignments/${SID}`) as unknown as TableAssignment;
const runOf = (fake: FakeFirestore, runId: string): TableAssignmentRun =>
	fake.read(`tableAssignmentRuns/${runId}`) as unknown as TableAssignmentRun;

function ranked(arrival = true): FakeFirestore {
	const fake = new FakeFirestore();

	seedSession(
		fake,
		{ status: 'registrationOpen', ...(arrival ? { arrivalOpenedAt: NOW } : {}) },
		{ tableSize: 3, balanceTolerance: 0.3 },
	);
	seedTopics(fake, ['a', 'b']);

	return fake;
}

function split(arrival = true): FakeFirestore {
	const fake = new FakeFirestore();

	seedSession(
		fake,
		{
			mode: 'direct',
			splitByTopic: true,
			status: 'registrationOpen',
			...(arrival ? { arrivalOpenedAt: NOW } : {}),
		},
		{ tableSize: 4, balanceTolerance: 0.3 },
	);
	seedTopics(fake, ['a', 'b']);

	return fake;
}

describe('tablesOpenArrival (Trello AQD3VUxx)', () => {
	it('starts arrival for the host, once', async () => {
		const fake = ranked(false);

		await openArrival(fake.asFirestore(), HOST, { sessionId: SID }, NOW);
		await openArrival(fake.asFirestore(), HOST, { sessionId: SID }, NOW + 9);

		expect(sessionOf(fake).arrivalOpenedAt).toBe(NOW);
		expect(sessionOf(fake).status).toBe('registrationOpen');
	});

	it('is for the host only, and not for old choose-a-table sessions', async () => {
		await expectRefusal(
			openArrival(ranked(false).asFirestore(), 'other', { sessionId: SID }),
			'permission-denied',
		);
		const old = new FakeFirestore();

		seedSession(old, { mode: 'direct', status: 'registrationOpen' });
		await expectRefusal(
			openArrival(old.asFirestore(), HOST, { sessionId: SID }),
			'failed-precondition',
		);
	});

	it('is not possible once registration closed', async () => {
		const fake = ranked(false);

		fake.seed(`tableAssignments/${SID}`, { ...sessionOf(fake), status: 'registrationClosed' });
		await expectRefusal(
			openArrival(fake.asFirestore(), HOST, { sessionId: SID }),
			'failed-precondition',
			'registration-closed',
		);
	});
});

describe('tablesArrive ("I am here")', () => {
	it('records the arrival on the private record and the name card, idempotently', async () => {
		const fake = ranked();

		seedRegistration(fake, 'u1');
		await arrive(fake.asFirestore(), 'u1', { sessionId: SID }, NOW + 5);
		await arrive(fake.asFirestore(), 'u1', { sessionId: SID }, NOW + 50);

		expect(fake.read(participantPath('u1'))).toMatchObject({ arrivedAt: NOW + 5 });
		expect(fake.read(rosterPath('u1'))).toMatchObject({ arrivedAt: NOW + 5 });
	});

	it('is refused before the host started arrival, and for someone not registered', async () => {
		const early = ranked(false);

		seedRegistration(early, 'u1');
		await expectRefusal(
			arrive(early.asFirestore(), 'u1', { sessionId: SID }),
			'failed-precondition',
			'arrival-not-open',
		);
		await expectRefusal(
			arrive(ranked().asFirestore(), 'ghost', { sessionId: SID }),
			'failed-precondition',
			'not-registered',
		);
	});

	it('is refused in an old choose-a-table session', async () => {
		const old = new FakeFirestore();

		seedSession(old, { mode: 'direct', status: 'registrationOpen' });
		seedRegistration(old, 'u1');
		await expectRefusal(arrive(old.asFirestore(), 'u1', { sessionId: SID }), 'failed-precondition');
	});

	it('seats a split latecomer at once after publishing', async () => {
		const fake = split();

		fake.seed(`tableAssignments/${SID}`, {
			...sessionOf(fake),
			status: 'published',
			publishedRunId: 'run1',
		});
		fake.seed('tableAssignmentRuns/run1', {
			runId: 'run1',
			sessionId: SID,
			status: 'published',
			tables: [
				{
					index: 0,
					topicId: 'a',
					memberUids: ['x'],
					stats: { n: 0, mean: [], sd: [], deviation: 0 },
				},
			],
		});
		seedRegistration(fake, 'late', { preferences: ['a'] });

		const result = await arrive(fake.asFirestore(), 'late', { sessionId: SID }, NOW + 1);

		expect(result.tableIndex).toBe(0);
		expect(runOf(fake, 'run1').tables[0].memberUids).toEqual(['x', 'late']);
	});
});

describe('saving counts as arriving', () => {
	it('registering while arrival is open arrives; registering before does not', async () => {
		const open = ranked();
		const before = ranked(false);

		await register(open.asFirestore(), 'u1', { sessionId: SID, fullName: 'Dana Levi' }, NOW + 2);
		await register(before.asFirestore(), 'u1', { sessionId: SID, fullName: 'Dana Levi' }, NOW + 2);

		expect(open.read(rosterPath('u1'))).toMatchObject({ arrivedAt: NOW + 2 });
		expect(before.read(rosterPath('u1'))).not.toHaveProperty('arrivedAt');
	});

	it('saving choices while arrival is open arrives a pre-registered person', async () => {
		const fake = ranked();

		seedRegistration(fake, 'u1');
		await savePreferences(
			fake.asFirestore(),
			'u1',
			{ sessionId: SID, preferences: ['a'] },
			NOW + 3,
		);

		expect(fake.read(participantPath('u1'))).toMatchObject({
			arrivedAt: NOW + 3,
			preferences: ['a'],
		});
		expect(fake.read(rosterPath('u1'))).toMatchObject({ arrivedAt: NOW + 3 });
	});

	it('saving choices before arrival opened is not arriving', async () => {
		const fake = ranked(false);

		seedRegistration(fake, 'u1');
		await savePreferences(
			fake.asFirestore(),
			'u1',
			{ sessionId: SID, preferences: ['a'] },
			NOW + 3,
		);

		expect(fake.read(rosterPath('u1'))).not.toHaveProperty('arrivedAt');
	});

	it('registering after publishing is arriving', async () => {
		const fake = ranked();

		fake.seed(`tableAssignments/${SID}`, { ...sessionOf(fake), status: 'published' });
		await register(fake.asFirestore(), 'late', { sessionId: SID, fullName: 'Late One' }, NOW + 9);

		expect(fake.read(rosterPath('late'))).toMatchObject({ arrivedAt: NOW + 9 });
	});
});

describe('arrange tables seats only the people who arrived', () => {
	function crowd(fake: FakeFirestore, arrived: number, noShows: number): void {
		for (let i = 0; i < arrived; i++) {
			seedRegistration(fake, `here${i}`, { preferences: ['a'], arrivedAt: NOW + i });
		}
		for (let i = 0; i < noShows; i++) {
			seedRegistration(fake, `gone${i}`, { preferences: ['a'] });
		}
	}

	it('split by topic: closes and publishes the arrived, leaving no-shows out', async () => {
		const fake = split();

		crowd(fake, 6, 3);
		const result = await setStatus(
			fake.asFirestore(),
			HOST,
			{ sessionId: SID, status: 'registrationClosed' },
			NOW + 100,
		);
		const seated = runOf(fake, result.publishedRunId as string).tables.flatMap((t) => t.memberUids);

		expect(seated.sort()).toEqual(['here0', 'here1', 'here2', 'here3', 'here4', 'here5']);
		expect(sessionOf(fake)).toMatchObject({ status: 'published', arrangedAt: NOW + 100 });
	});

	it('is refused with a reason when nobody arrived', async () => {
		const fake = split();

		crowd(fake, 0, 4);
		await expectRefusal(
			setStatus(
				fake.asFirestore(),
				HOST,
				{ sessionId: SID, status: 'registrationClosed' },
				NOW + 100,
			),
			'failed-precondition',
			'nobody-arrived',
		);
		const rankedRoom = ranked();

		crowd(rankedRoom, 0, 4);
		await expectRefusal(
			setStatus(
				rankedRoom.asFirestore(),
				HOST,
				{ sessionId: SID, status: 'registrationClosed' },
				NOW + 100,
			),
			'failed-precondition',
			'nobody-arrived',
		);
	});

	it('a session that never opened arrival seats everyone registered (older sessions)', async () => {
		const fake = split(false);

		crowd(fake, 2, 4);
		const result = await setStatus(
			fake.asFirestore(),
			HOST,
			{ sessionId: SID, status: 'registrationClosed' },
			NOW + 100,
		);

		expect(
			runOf(fake, result.publishedRunId as string).tables.flatMap((t) => t.memberUids),
		).toHaveLength(6);
	});

	it('ranked: the preview is made of the arrived and keeps the press moment', async () => {
		const fake = ranked();
		const fs = fake.asFirestore();

		crowd(fake, 6, 4);
		await setStatus(fs, HOST, { sessionId: SID, status: 'registrationClosed' }, NOW + 100);
		const { runId } = await computePreview(fs, HOST, { sessionId: SID }, NOW + 101, () => 3);

		expect(runOf(fake, runId).tables.flatMap((t) => t.memberUids)).toHaveLength(6);
		expect(sessionOf(fake)).toMatchObject({ status: 'registrationClosed', arrangedAt: NOW + 100 });
	});

	it('ranked: someone arriving after the press does not make the preview stale; unmarking does', async () => {
		const fake = ranked();
		const fs = fake.asFirestore();

		crowd(fake, 6, 2);
		await setStatus(fs, HOST, { sessionId: SID, status: 'registrationClosed' }, NOW + 100);
		const first = await computePreview(fs, HOST, { sessionId: SID }, NOW + 101, () => 3);

		await arrive(fs, 'gone0', { sessionId: SID }, NOW + 500);
		await expect(
			publishRun(fs, HOST, { sessionId: SID, runId: first.runId }, NOW + 501),
		).resolves.toBeDefined();
		expect(runOf(fake, first.runId).tables.flatMap((t) => t.memberUids)).not.toContain('gone0');

		const second = ranked();

		crowd(second, 6, 0);
		await setStatus(
			second.asFirestore(),
			HOST,
			{ sessionId: SID, status: 'registrationClosed' },
			NOW + 100,
		);
		const preview = await computePreview(
			second.asFirestore(),
			HOST,
			{ sessionId: SID },
			NOW + 101,
			() => 3,
		);

		await markArrival(second.asFirestore(), HOST, { sessionId: SID, uid: 'here0', arrived: false });
		await expectRefusal(
			publishRun(second.asFirestore(), HOST, { sessionId: SID, runId: preview.runId }, NOW + 102),
			'failed-precondition',
			'stale-run',
		);
	});

	it('ranked trial while arrival is open seats the same people the arrange would', async () => {
		const fake = ranked();

		crowd(fake, 6, 4);
		const { runId } = await computePreview(
			fake.asFirestore(),
			HOST,
			{ sessionId: SID },
			NOW + 1,
			() => 3,
		);

		expect(runOf(fake, runId)).toMatchObject({ trial: true });
		expect(
			runOf(fake, runId)
				.tables.flatMap((t) => t.memberUids)
				.sort(),
		).toEqual(['here0', 'here1', 'here2', 'here3', 'here4', 'here5']);
	});

	it('counts the demand of the arrived only, once arrival opened', async () => {
		const fake = ranked();

		crowd(fake, 5, 5);
		const counts = await choicesByTopic(fake.asFirestore(), HOST, { sessionId: SID });

		expect(counts).toMatchObject({
			topics: [
				{ topicId: 'a', total: 5 },
				{ topicId: 'b', total: 0 },
			],
		});
	});
});

describe('tablesMarkArrival (host)', () => {
	it('marks someone here by hand and takes it back before arranging', async () => {
		const fake = ranked();

		seedRegistration(fake, 'u1');
		await markArrival(
			fake.asFirestore(),
			HOST,
			{ sessionId: SID, uid: 'u1', arrived: true },
			NOW + 4,
		);
		expect(fake.read(rosterPath('u1'))).toMatchObject({ arrivedAt: NOW + 4 });

		await markArrival(fake.asFirestore(), HOST, { sessionId: SID, uid: 'u1', arrived: false });
		expect(fake.read(rosterPath('u1'))).not.toHaveProperty('arrivedAt');
		expect(fake.read(participantPath('u1'))).not.toHaveProperty('arrivedAt');
	});

	it('is for the host, and refuses to unmark a seated person', async () => {
		const fake = ranked();

		seedRegistration(fake, 'u1', { arrivedAt: NOW });
		await expectRefusal(
			markArrival(fake.asFirestore(), 'other', { sessionId: SID, uid: 'u1', arrived: false }),
			'permission-denied',
		);
		fake.seed(`tableAssignments/${SID}`, {
			...sessionOf(fake),
			status: 'published',
			publishedRunId: 'run1',
		});
		seedPublishedRun(fake, 'run1', ['u1']);
		await expectRefusal(
			markArrival(fake.asFirestore(), HOST, { sessionId: SID, uid: 'u1', arrived: false }),
			'failed-precondition',
			'seated-in-published-run',
		);
	});

	it('does nothing for someone who is not registered', async () => {
		await expect(
			markArrival(ranked().asFirestore(), HOST, { sessionId: SID, uid: 'ghost', arrived: true }),
		).resolves.toEqual({ arrived: false });
	});
});

describe('markRegistrationArrived (entering Class)', () => {
	it('marks a registration that had not arrived, once', async () => {
		const fake = ranked();

		seedRegistration(fake, 'u1');
		expect(await markRegistrationArrived(fake.asFirestore(), SID, 'u1', NOW + 7)).toBe(true);
		expect(await markRegistrationArrived(fake.asFirestore(), SID, 'u1', NOW + 70)).toBe(false);
		expect(fake.read(rosterPath('u1'))).toMatchObject({ arrivedAt: NOW + 7 });
	});

	it('ignores a person who is not registered', async () => {
		expect(await markRegistrationArrived(ranked().asFirestore(), SID, 'ghost', NOW)).toBe(false);
	});
});
