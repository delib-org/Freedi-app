import type { Statement } from '@freedi/shared-types';
import { isCreatorOf, isWorkspaceAdmin } from '../classroomAccess';
import { ClassroomError } from '../classroomErrors';
import { cloneLesson } from '../fn_classCloneLesson';
import { snapshotGame } from '../fn_classSnapshotGame';
import { writeGameFromLesson } from '../gameWrites';
import { startLessonUnderHome } from '../startLesson';
import { FakeFirestore } from './fakeFirestore';

/** Trello nByIxR1y: who made a lesson, and no copy of a lesson or plan that is being deleted. */

const LESSON = 'lesson1';
const TEACHER = 'teacher';
const FORGER = 'coTeacher';
const NOW = 1_800_000_000_000;
const SNAPSHOT = {
	questions: [{ key: 'a', text: 'Why?', order: 0, classRole: 'guiding' as const }],
	paragraphs: [],
	introVideos: [],
	settings: { tableSize: 4 },
};
const actor = { uid: TEACHER, displayName: 'T', isAnonymous: false };

function seedLesson(settings: Record<string, unknown> = {}): FakeFirestore {
	const fake = new FakeFirestore();
	fake.seed(`statements/${LESSON}`, {
		statementId: LESSON,
		statement: 'Phones at school',
		parentId: 'top',
		topParentId: LESSON,
		statementType: 'question',
		creatorId: TEACHER,
		creator: { uid: TEACHER, displayName: 'T' },
		statementSettings: {
			lessonPlan: { steps: ['waiting'], stepIndex: 0, status: 'ended' },
			...settings,
		},
	});

	return fake;
}

function seedPlan(fake: FakeFirestore, extra: Record<string, unknown> = {}): void {
	fake.seed('classPlans/p1', {
		planId: 'p1',
		title: 'P',
		ownerUid: TEACHER,
		createdAt: 1,
		lastUpdate: 1,
		...extra,
	});
}

async function refused(work: Promise<unknown>, code: string, reason?: string): Promise<void> {
	const error = await work.then(
		() => undefined,
		(caught: unknown) => caught,
	);
	expect(error).toBeInstanceOf(ClassroomError);
	expect(error).toMatchObject(reason ? { code, reason } : { code });
}

describe('who made a lesson', () => {
	it('is creatorId alone: a rewritten creator map gives nothing', async () => {
		const forged = { creatorId: TEACHER, creator: { uid: FORGER } } as Statement;
		expect(isCreatorOf(forged, TEACHER)).toBe(true);
		expect(isCreatorOf(forged, FORGER)).toBe(false);
		const fake = new FakeFirestore();
		expect(await isWorkspaceAdmin(fake.asFirestore(), LESSON, FORGER, forged)).toBe(false);
	});
});

describe('classSnapshotGame while something is being deleted', () => {
	const request = { sourceMainId: LESSON, planId: 'p1', newGameId: 'g2' };

	it('refuses a lesson that is being deleted', async () => {
		const fake = seedLesson({ lessonDeletingAt: 5 });
		seedPlan(fake);
		await refused(
			snapshotGame(fake.asFirestore(), TEACHER, request),
			'failed-precondition',
			'being-deleted',
		);
		expect(fake.read('classPlans/p1/games/g2')).toBeUndefined();
	});

	it('refuses a plan that is being deleted, and leaves no game behind', async () => {
		const fake = seedLesson();
		seedPlan(fake, { deletingAt: 5 });
		await refused(
			snapshotGame(fake.asFirestore(), TEACHER, request),
			'failed-precondition',
			'being-deleted',
		);
		expect(fake.read('classPlans/p1/games/g2')).toBeUndefined();
	});

	it('sees a delete that began after the first check, inside the transaction', async () => {
		const fake = seedLesson({ lessonDeletingAt: 5 });
		seedPlan(fake);
		await refused(
			writeGameFromLesson(fake.asFirestore(), {
				planId: 'p1',
				gameId: 'g2',
				ownerUid: TEACHER,
				title: 'G',
				snapshot: SNAPSHOT,
				sourceMainId: LESSON,
				planIfMissing: null,
				now: NOW,
			}),
			'failed-precondition',
			'being-deleted',
		);
		expect(fake.read('classPlans/p1/games/g2')).toBeUndefined();
	});
});

describe('copying a lesson while it is being deleted', () => {
	const startFrom = (fake: FakeFirestore, sourceId = LESSON) => {
		const firestore = fake.asFirestore();

		return startLessonUnderHome(
			firestore,
			{
				actor,
				target: null,
				newMainId: 'copy1',
				title: 'Copy',
				snapshot: SNAPSHOT,
				sourceRef: firestore.collection('statements').doc(sourceId),
				isRetryOf: () => false,
			},
			{ now: () => NOW },
		);
	};

	it('refuses when the mark or the end of the delete lands after the first check', async () => {
		const marked = seedLesson({ lessonDeletingAt: 5 });
		await refused(startFrom(marked), 'failed-precondition', 'being-deleted');
		expect(marked.read('statements/copy1')).toBeUndefined();
		const gone = seedLesson();
		await refused(startFrom(gone, 'no-such-lesson'), 'not-found');
		expect(gone.read('statements/copy1')).toBeUndefined();
	});

	it('classCloneLesson passes the source to that check', async () => {
		const fake = seedLesson();
		const firestore = fake.asFirestore();
		// The delete begins once the clone has read the lesson, before its transaction.
		const runTransaction = firestore.runTransaction.bind(firestore);
		firestore.runTransaction = ((work: Parameters<typeof runTransaction>[0]) => {
			const main = fake.read(`statements/${LESSON}`) as { statementSettings: object };
			fake.seed(`statements/${LESSON}`, {
				...main,
				statementSettings: { ...main.statementSettings, lessonDeletingAt: 5 },
			});

			return runTransaction(work);
		}) as typeof firestore.runTransaction;
		await refused(
			cloneLesson(
				firestore,
				actor,
				{ sourceMainId: LESSON, newMainId: 'copy1' },
				{ now: () => NOW, underHome: false },
			),
			'failed-precondition',
			'being-deleted',
		);
		expect(fake.read('statements/copy1')).toBeUndefined();
	});
});
