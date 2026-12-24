import type { TableAssignmentRun } from '@freedi/shared-types';
import { FakeFirestore } from '../../classroom/__tests__/fakeFirestore';
import { computePreview } from '../fn_tablesComputePreview';
import { markLead } from '../fn_tablesMarkLead';
import { register } from '../fn_tablesRegister';
import { setStatus } from '../fn_tablesSetStatus';
import { computeInputHash } from '../inputHash';
import {
	HOST,
	NOW,
	SID,
	counterPath,
	expectRefusal,
	participantPath,
	rosterPath,
	seedCounter,
	seedRegistration,
	seedSession,
	seedTopics,
} from './tablesTestKit';

const NAME = 'Dana Levi';

describe('volunteering to lead a table: tablesRegister (Trello 7BELA59t)', () => {
	it('stores the mark on the private record and the name card of a new registration', async () => {
		const fake = new FakeFirestore();

		seedSession(fake);
		await register(
			fake.asFirestore(),
			'u1',
			{ sessionId: SID, fullName: NAME, canLeadTable: true },
			NOW,
		);

		expect(fake.read(participantPath('u1'))).toMatchObject({ canLeadTable: true });
		expect(fake.read(rosterPath('u1'))).toMatchObject({ canLeadTable: true });
	});

	it('does not write the field for someone who did not volunteer', async () => {
		const fake = new FakeFirestore();

		seedSession(fake);
		await register(fake.asFirestore(), 'u1', { sessionId: SID, fullName: NAME }, NOW);

		expect(fake.read(participantPath('u1'))).not.toHaveProperty('canLeadTable');
		expect(fake.read(rosterPath('u1'))).not.toHaveProperty('canLeadTable');
	});

	it('lets the person change it while registration is open, and keeps it when omitted', async () => {
		const fake = new FakeFirestore();
		const fs = fake.asFirestore();

		seedSession(fake);
		await register(fs, 'u1', { sessionId: SID, fullName: NAME, canLeadTable: true }, NOW);
		await register(fs, 'u1', { sessionId: SID, fullName: NAME }, NOW + 1);
		expect(fake.read(rosterPath('u1'))).toMatchObject({ canLeadTable: true });

		await register(fs, 'u1', { sessionId: SID, fullName: NAME, canLeadTable: false }, NOW + 2);
		expect(fake.read(participantPath('u1'))).not.toHaveProperty('canLeadTable');
		expect(fake.read(rosterPath('u1'))).not.toHaveProperty('canLeadTable');
	});

	it('refuses a mark that is not a boolean', async () => {
		const fake = new FakeFirestore();

		seedSession(fake);
		await expectRefusal(
			register(
				fake.asFirestore(),
				'u1',
				{ sessionId: SID, fullName: NAME, canLeadTable: 'yes' as unknown as boolean },
				NOW,
			),
			'invalid-argument',
		);
	});

	it('lets a latecomer register as a volunteer after publishing, but not change it later', async () => {
		const fake = new FakeFirestore();
		const fs = fake.asFirestore();

		seedSession(fake, { status: 'published' });
		await register(fs, 'late', { sessionId: SID, fullName: NAME, canLeadTable: true }, NOW);
		await register(fs, 'late', { sessionId: SID, fullName: NAME, canLeadTable: false }, NOW + 1);

		expect(fake.read(rosterPath('late'))).toMatchObject({ canLeadTable: true });
	});
});

describe('tablesMarkLead (host)', () => {
	function room(): FakeFirestore {
		const fake = new FakeFirestore();

		seedSession(fake);
		seedCounter(fake, 1);
		seedRegistration(fake, 'u1', { preferences: ['a'], position: 25 });

		return fake;
	}

	it('adds and removes the mark on both records and keeps the answers', async () => {
		const fake = room();
		const fs = fake.asFirestore();

		await markLead(fs, HOST, { sessionId: SID, uid: 'u1', canLead: true });
		expect(fake.read(participantPath('u1'))).toMatchObject({
			canLeadTable: true,
			preferences: ['a'],
			position: 25,
		});
		expect(fake.read(rosterPath('u1'))).toMatchObject({ canLeadTable: true });

		await markLead(fs, HOST, { sessionId: SID, uid: 'u1', canLead: false });
		expect(fake.read(rosterPath('u1'))).not.toHaveProperty('canLeadTable');
		expect(fake.read(participantPath('u1'))).toMatchObject({ preferences: ['a'], position: 25 });
	});

	it('is for the host only', async () => {
		await expectRefusal(
			markLead(room().asFirestore(), 'someone', { sessionId: SID, uid: 'u1', canLead: true }),
			'permission-denied',
		);
	});

	it('is refused once the session ended, and does nothing for a person who is not registered', async () => {
		const ended = room();

		ended.seed(`tableAssignments/${SID}`, {
			...(ended.read(`tableAssignments/${SID}`) as object),
			status: 'ended',
		});
		await expectRefusal(
			markLead(ended.asFirestore(), HOST, { sessionId: SID, uid: 'u1', canLead: true }),
			'failed-precondition',
		);
		const open = room();

		await expect(
			markLead(open.asFirestore(), HOST, { sessionId: SID, uid: 'nobody', canLead: true }),
		).resolves.toEqual({ canLeadTable: false });
		expect(open.read(counterPath)).toMatchObject({ registered: 1 });
	});
});

describe('volunteers in the seating', () => {
	it('count in the input hash only when someone volunteered', () => {
		const base = { sessionId: SID, fullName: 'x', preferences: [], registeredAt: 1 };
		const people = [
			{ ...base, uid: 'a' },
			{ ...base, uid: 'b' },
		];
		const settings = { tableSize: 3, balanceTolerance: 0.3 };

		const plain = computeInputHash(settings, [], people);
		const withLead = computeInputHash(
			settings,
			[],
			[people[0], { ...people[1], canLeadTable: true }],
		);

		expect(withLead).not.toBe(plain);
		expect(computeInputHash(settings, [], [people[0], { ...people[1], canLeadTable: false }])).toBe(
			plain,
		);
	});

	it('are spread one per table when a split session closes (nobody moves off their topic)', async () => {
		const fake = new FakeFirestore();

		seedSession(
			fake,
			{ mode: 'direct', splitByTopic: true, status: 'registrationOpen' },
			{ tableSize: 4, balanceTolerance: 0.3 },
		);
		seedTopics(fake, ['a']);
		for (let i = 0; i < 12; i++) {
			seedRegistration(fake, `u${String(i).padStart(2, '0')}`, {
				preferences: ['a'],
				registeredAt: NOW + i,
				...(i < 3 ? { canLeadTable: true } : {}),
			});
		}
		const result = await setStatus(
			fake.asFirestore(),
			HOST,
			{ sessionId: SID, status: 'registrationClosed' },
			NOW + 100,
		);
		const run = fake.read(
			`tableAssignmentRuns/${result.publishedRunId}`,
		) as unknown as TableAssignmentRun;

		expect(run.tables).toHaveLength(3);
		for (const table of run.tables) {
			expect(table.memberUids.filter((uid) => ['u00', 'u01', 'u02'].includes(uid))).toHaveLength(1);
		}
	});

	it('give a trial preview a layout that covers tables with the volunteers', async () => {
		const fake = new FakeFirestore();

		seedSession(fake, { status: 'registrationOpen' }, { tableSize: 3, balanceTolerance: 0.3 });
		seedTopics(fake, ['a']);
		for (let i = 0; i < 9; i++) {
			seedRegistration(fake, `u${i}`, {
				preferences: ['a'],
				registeredAt: NOW + i,
				...(i % 3 === 0 ? { canLeadTable: true } : {}),
			});
		}
		const { runId } = await computePreview(
			fake.asFirestore(),
			HOST,
			{ sessionId: SID },
			NOW,
			() => 5,
		);
		const run = fake.read(`tableAssignmentRuns/${runId}`) as unknown as TableAssignmentRun;
		const volunteers = new Set(['u0', 'u3', 'u6']);

		expect(run.tables.every((table) => table.memberUids.some((uid) => volunteers.has(uid)))).toBe(
			true,
		);
	});
});
