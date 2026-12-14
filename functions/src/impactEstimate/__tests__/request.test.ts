import { IMPACT_ESTIMATES_COLLECTION, impactTextKey } from '@freedi/shared-types';
import type { Firestore } from 'firebase-admin/firestore';
import { FakeFirestore } from '../../classroom/__tests__/fakeFirestore';
import { postWithPen } from '../../classroom/__tests__/penSeed';
import { editProposal } from '../../classroom/fn_classEditProposal';
import { postProposal } from '../../classroom/fn_classPostProposal';
import type { PostProposalDeps } from '../../classroom/fn_classPostProposal';

const MAIN = 'main1';
const TEACHER = 'teacher';
const STUDENT = 'dana';
const NOW = 2_000_000;
const TEXT = 'לקנות מוצרים לא ממותגים';
const ND = 'nd_yoni1';

function seedLesson(impactEstimate?: Record<string, unknown>): FakeFirestore {
	const fake = new FakeFirestore();
	fake.seed(`statements/${MAIN}`, {
		statementId: MAIN,
		statement: 'Lesson',
		parentId: 'top',
		statementType: 'question',
		creatorId: TEACHER,
		creator: { uid: TEACHER, displayName: 'Ms Teacher' },
		statementSettings: {
			lessonPlan: { steps: ['proposals'], stepIndex: 0 },
			proposalLimit: 'unlimited',
			...(impactEstimate ? { impactEstimate } : {}),
		},
	});
	for (const [uid, role] of [
		[TEACHER, 'admin'],
		[STUDENT, 'member'],
	]) {
		fake.seed(`statementsSubscribe/${uid}--${MAIN}`, {
			userId: uid,
			statementId: MAIN,
			role,
			user: { uid, displayName: uid, isAnonymous: true },
			...(uid === STUDENT ? { tableId: `${MAIN}--2` } : {}),
		});
	}
	fake.seed('statements/ch', {
		statementId: 'ch',
		parentId: MAIN,
		statementType: 'question',
		statementSettings: { classRole: 'challenge' },
	});

	return fake;
}

function deps(now = NOW): PostProposalDeps {
	return { detect: async () => 'clean', now: () => now };
}

function estimates(fake: FakeFirestore): Record<string, unknown>[] {
	return fake.list(IMPACT_ESTIMATES_COLLECTION);
}

const send = (fake: FakeFirestore, text = TEXT, now = NOW) =>
	postWithPen(fake, STUDENT, { mainId: MAIN, proposalId: 'p1', text }, deps(now));

/** A Firestore whose impactEstimates collection refuses every call. */
function withBrokenEstimates(fake: FakeFirestore): Firestore {
	const real = fake.asFirestore();

	return new Proxy(real, {
		get(target, key) {
			if (key !== 'collection') return Reflect.get(target, key);

			return (name: string) => {
				if (name === IMPACT_ESTIMATES_COLLECTION) throw new Error('estimates are down');

				return target.collection(name);
			};
		},
	});
}

describe('asking for an impact estimate when a proposal is sent', () => {
	it('asks for nothing when the lesson has the feature off', async () => {
		for (const settings of [undefined, { enabled: false, packId: 'cost-of-living' }]) {
			const fake = seedLesson(settings);
			expect(await send(fake)).toEqual({ ok: true, proposalId: 'p1' });
			expect(estimates(fake)).toHaveLength(0);
		}
	});

	it('writes a pending request keyed by the proposal, for its author', async () => {
		const fake = seedLesson({ enabled: true });
		await send(fake);
		expect(fake.read(`${IMPACT_ESTIMATES_COLLECTION}/p1`)).toEqual({
			proposalId: 'p1',
			mainId: MAIN,
			authorId: STUDENT,
			status: 'pending',
			textKey: impactTextKey(TEXT),
			createdAt: NOW,
			lastUpdate: NOW,
		});
	});

	it('does not ask again on a retry of the same send', async () => {
		const fake = seedLesson({ enabled: true });
		await send(fake);
		const answered = { ...fake.read(`${IMPACT_ESTIMATES_COLLECTION}/p1`), status: 'ready' };
		fake.seed(`${IMPACT_ESTIMATES_COLLECTION}/p1`, answered);

		expect(await send(fake, TEXT, NOW + 10)).toEqual({ ok: true, proposalId: 'p1' });
		expect(fake.read(`${IMPACT_ESTIMATES_COLLECTION}/p1`)).toEqual(answered);
	});

	it('gives the estimate to the student when the teacher enters a proposal for them', async () => {
		const fake = seedLesson({ enabled: true });
		fake.seed(`classTables/${MAIN}--2`, {
			tableId: `${MAIN}--2`,
			mainId: MAIN,
			n: 2,
			memberUids: [],
			noDeviceMembers: [{ id: ND, name: 'Yoni' }],
		});
		const res = await postProposal(
			fake.asFirestore(),
			TEACHER,
			{ mainId: MAIN, proposalId: 'p9', text: TEXT, forStudentId: ND },
			deps(),
		);
		expect(res).toEqual({ ok: true, proposalId: 'p9' });
		expect(fake.read(`${IMPACT_ESTIMATES_COLLECTION}/p9`)).toMatchObject({ authorId: ND });
	});

	it('still sends the proposal when the request cannot be written', async () => {
		const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
		const fake = seedLesson({ enabled: true });
		fake.seed(`classTables/${MAIN}--2`, {
			tableId: `${MAIN}--2`,
			mainId: MAIN,
			n: 1,
			memberUids: [STUDENT],
			noDeviceMembers: [],
			step: 'write',
			writingMode: 'each',
			spokenUids: [STUDENT],
			writerUid: STUDENT,
		});
		const res = await postProposal(
			withBrokenEstimates(fake),
			STUDENT,
			{ mainId: MAIN, proposalId: 'p1', text: TEXT },
			deps(),
		);
		expect(res).toEqual({ ok: true, proposalId: 'p1' });
		expect(fake.read('statements/p1')).toMatchObject({ statement: TEXT });
		expect(estimates(fake)).toHaveLength(0);
		expect(JSON.stringify(logged.mock.calls)).toContain('impactEstimate.requestImpactEstimate');
		expect(JSON.stringify(logged.mock.calls)).not.toContain(TEXT);
		logged.mockRestore();
	});
});

describe('asking for an impact estimate when a proposal is edited', () => {
	const edit = (fake: FakeFirestore, uid: string, text: string, now: number) =>
		editProposal(fake.asFirestore(), uid, { mainId: MAIN, proposalId: 'p1', text }, deps(now));

	it('replaces the estimate with a new request for the new text', async () => {
		const fake = seedLesson({ enabled: true });
		await send(fake);
		fake.seed(`${IMPACT_ESTIMATES_COLLECTION}/p1`, {
			...fake.read(`${IMPACT_ESTIMATES_COLLECTION}/p1`),
			status: 'ready',
			kind: 'model',
			linePersonal: 'old line',
		});
		expect(await edit(fake, STUDENT, 'טקסט אחר', NOW + 100)).toEqual({
			ok: true,
			proposalId: 'p1',
		});
		expect(fake.read(`${IMPACT_ESTIMATES_COLLECTION}/p1`)).toEqual({
			proposalId: 'p1',
			mainId: MAIN,
			authorId: STUDENT,
			status: 'pending',
			textKey: impactTextKey('טקסט אחר'),
			createdAt: NOW + 100,
			lastUpdate: NOW + 100,
		});
	});

	it('keeps the author when the teacher edits, and asks for nothing when the text is the same', async () => {
		const fake = seedLesson({ enabled: true });
		await send(fake);
		const before = fake.read(`${IMPACT_ESTIMATES_COLLECTION}/p1`);
		await edit(fake, TEACHER, `  ${TEXT} `, NOW + 100);
		expect(fake.read(`${IMPACT_ESTIMATES_COLLECTION}/p1`)).toEqual(before);
		await edit(fake, TEACHER, 'ניסוח של המורה', NOW + 200);
		expect(fake.read(`${IMPACT_ESTIMATES_COLLECTION}/p1`)).toMatchObject({
			authorId: STUDENT,
			status: 'pending',
			createdAt: NOW + 200,
		});
	});

	it('asks for nothing when the feature is off, and never fails the edit', async () => {
		const off = seedLesson();
		await send(off);
		await edit(off, STUDENT, 'טקסט אחר', NOW + 100);
		expect(estimates(off)).toHaveLength(0);

		const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
		const fake = seedLesson({ enabled: true });
		await send(fake);
		const res = await editProposal(
			withBrokenEstimates(fake),
			STUDENT,
			{ mainId: MAIN, proposalId: 'p1', text: 'טקסט אחר' },
			deps(NOW + 100),
		);
		expect(res).toEqual({ ok: true, proposalId: 'p1' });
		expect(fake.read('statements/p1')).toMatchObject({ statement: 'טקסט אחר' });
		logged.mockRestore();
	});
});
