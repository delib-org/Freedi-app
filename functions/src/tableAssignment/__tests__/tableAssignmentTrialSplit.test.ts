import type { TableAssignmentRun } from '@freedi/shared-types';
import { FakeFirestore } from '../../classroom/__tests__/fakeFirestore';
import { MAX_PREVIEWS_PER_ANSWERS, MAX_TRIALS_PER_ANSWERS } from '../constants';
import { computePreview } from '../fn_tablesComputePreview';
import { publishRun } from '../fn_tablesPublishRun';
import { setStatus } from '../fn_tablesSetStatus';
import {
	HOST,
	NOW,
	SID,
	expectRefusal,
	seedRegistration,
	seedSession,
	seedTopics,
} from './tablesTestKit';

const POSITIONS = [0, 25, 50, 75, 100, 25];

function seedOpenRoom(fake: FakeFirestore): void {
	seedSession(fake, { status: 'registrationOpen' }, { tableSize: 3, balanceTolerance: 0.3 });
	seedTopics(fake, ['a', 'b']);
	POSITIONS.forEach((position, i) => {
		seedRegistration(fake, `u${i}`, { preferences: ['a', 'b'], position });
	});
}

function runOf(fake: FakeFirestore, runId: string): TableAssignmentRun {
	return fake.read(`tableAssignmentRuns/${runId}`) as unknown as TableAssignmentRun;
}

describe('trial split while registration is open (Trello XFDGwUK0)', () => {
	it('computes a trial run and keeps registration open', async () => {
		const fake = new FakeFirestore();

		seedOpenRoom(fake);
		const { runId } = await computePreview(
			fake.asFirestore(),
			HOST,
			{ sessionId: SID },
			NOW,
			() => 1,
		);

		expect(runOf(fake, runId)).toMatchObject({ status: 'ready', trial: true });
		expect(fake.read(`tableAssignments/${SID}`)).toMatchObject({ status: 'registrationOpen' });
	});

	it('never publishes a trial run, and leaves the session as it was', async () => {
		const fake = new FakeFirestore();

		seedOpenRoom(fake);
		const fs = fake.asFirestore();
		const { runId } = await computePreview(fs, HOST, { sessionId: SID }, NOW, () => 1);

		await expectRefusal(
			publishRun(fs, HOST, { sessionId: SID, runId }, NOW + 1),
			'failed-precondition',
			'trial-run',
		);
		expect(runOf(fake, runId).status).toBe('ready');
		expect(fake.read(`tableAssignments/${SID}`)).toMatchObject({ status: 'registrationOpen' });
	});

	it('still refuses the trial after registration closes; a new computation is real and publishes', async () => {
		const fake = new FakeFirestore();

		seedOpenRoom(fake);
		const fs = fake.asFirestore();
		const trial = await computePreview(fs, HOST, { sessionId: SID }, NOW, () => 1);

		await setStatus(fs, HOST, { sessionId: SID, status: 'registrationClosed' }, NOW + 1);
		await expectRefusal(
			publishRun(fs, HOST, { sessionId: SID, runId: trial.runId }, NOW + 2),
			'failed-precondition',
			'trial-run',
		);

		const real = await computePreview(fs, HOST, { sessionId: SID }, NOW + 3, () => 2);

		expect(runOf(fake, real.runId).trial).toBeUndefined();
		await publishRun(fs, HOST, { sessionId: SID, runId: real.runId }, NOW + 4);
		expect(fake.read(`tableAssignments/${SID}`)).toMatchObject({
			status: 'published',
			publishedRunId: real.runId,
		});
	});

	it('rations trials apart: used-up trials never block the real split after closing', async () => {
		const fake = new FakeFirestore();

		seedOpenRoom(fake);
		const fs = fake.asFirestore();
		const compute = (seed: number): ReturnType<typeof computePreview> =>
			computePreview(fs, HOST, { sessionId: SID }, NOW + seed, () => seed);

		for (let seed = 1; seed <= MAX_TRIALS_PER_ANSWERS; seed += 1) await compute(seed);
		await expectRefusal(compute(100), 'failed-precondition', 'preview-limit');

		await setStatus(fs, HOST, { sessionId: SID, status: 'registrationClosed' }, NOW + 200);
		const real: string[] = [];
		for (let seed = 1; seed <= MAX_PREVIEWS_PER_ANSWERS; seed += 1) {
			real.push((await compute(300 + seed)).runId);
		}
		expect(real.every((runId) => runOf(fake, runId).trial === undefined)).toBe(true);
	});

	it('refuses a trial for a split-by-topic session while it is open', async () => {
		const fake = new FakeFirestore();

		seedOpenRoom(fake);
		fake.seed(`tableAssignments/${SID}`, {
			...(fake.read(`tableAssignments/${SID}`) as object),
			mode: 'direct',
			splitByTopic: true,
		});
		await expectRefusal(
			computePreview(fake.asFirestore(), HOST, { sessionId: SID }, NOW, () => 1),
			'failed-precondition',
		);
	});
});
