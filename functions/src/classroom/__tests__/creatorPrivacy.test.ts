import type { ClassGameSnapshot, Statement, User } from '@freedi/shared-types';
import { startLesson } from '../fn_classStartLesson';
import type { StartLessonCallDeps } from '../fn_classStartLesson';
import { cloneLesson } from '../fn_classCloneLesson';
import { publicUser } from '../creatorPublic';
import { FakeFirestore } from './fakeFirestore';

/**
 * Class pentest H-1 (server part): a teacher's email and profile photo never land
 * on a statement or a subscription the Class functions write.
 */

const TEACHER: User = {
	uid: 'teacher',
	displayName: 'Tal',
	email: 'teacher@school.example',
	photoURL: 'https://lh3.example/photo.jpg',
	isAnonymous: false,
	defaultLanguage: 'he',
	role: 'admin',
};
const CO = 'co-teacher';
const PLAN = 'plan1';
const GAME = 'game1';
const CLASS = 'class92';
const NOW = 1_800_000_000_000;

const SNAPSHOT: ClassGameSnapshot = {
	questions: [
		{ key: 'a', text: 'Why?', order: 0, classRole: 'guiding' },
		{ key: 'b', text: 'Report or keep quiet?', order: 1, classRole: 'challenge' },
	],
	paragraphs: [{ key: 'p', text: 'Intro', order: 0 }],
	introVideos: [],
	settings: { tableSize: 4 },
	sideNames: { a: 'Dana', b: 'Omer' },
};

function deps(): StartLessonCallDeps {
	let i = 0;

	return {
		now: () => NOW,
		random: () => 0.25,
		newId: () => `id${++i}`,
		// An account lookup that leaks everything it knows about the co-teacher.
		resolveUsers: async (uids) =>
			uids.map((uid) => ({
				uid,
				displayName: `name-${uid}`,
				email: `${uid}@school.example`,
				photoURL: 'https://lh3.example/co.jpg',
			})),
		assertApprovedTeacher: async () => undefined,
	};
}

function seedPlan(fake: FakeFirestore): void {
	fake.seed(`classPlans/${PLAN}`, {
		planId: PLAN,
		title: 'Bullying',
		ownerUid: TEACHER.uid,
		createdAt: 1,
		lastUpdate: 1,
	});
	fake.seed(`classPlans/${PLAN}/games/${GAME}`, {
		gameId: GAME,
		planId: PLAN,
		ownerUid: TEACHER.uid,
		title: 'Report or keep quiet?',
		order: 0,
		snapshot: SNAPSHOT,
		createdAt: 1,
		lastUpdate: 1,
	});
	fake.seed(`agoraClasses/${CLASS}`, {
		classId: CLASS,
		schoolId: 's1',
		name: 'ט׳2',
		teacherIds: [TEACHER.uid, CO],
		teacherMap: { [TEACHER.uid]: true, [CO]: true },
		classCode: 'ABCDEF',
		memberCount: 0,
		status: 'active',
		createdBy: 'admin',
		createdAt: 1,
		lastUpdate: 1,
	});
}

/** Every Class statement and subscription written, as one string to search. */
function everythingWritten(fake: FakeFirestore): string {
	return JSON.stringify([...fake.list('statements'), ...fake.list('statementsSubscribe')]);
}

describe('publicUser', () => {
	it('keeps uid, display name and anonymity, and nothing personal', () => {
		expect(publicUser(TEACHER)).toEqual({
			uid: 'teacher',
			displayName: 'Tal',
			photoURL: null,
			isAnonymous: false,
		});
	});
});

describe('creator privacy (H-1)', () => {
	it('classStartLesson writes no email or photo on the home, the lesson, its questions or any subscription', async () => {
		const fake = new FakeFirestore();
		seedPlan(fake);
		await startLesson(
			fake.asFirestore(),
			TEACHER,
			{ planId: PLAN, gameId: GAME, classId: CLASS, newMainId: 'lesson1' },
			deps(),
		);

		const written = everythingWritten(fake);
		expect(fake.list('statements').length).toBeGreaterThan(3);
		expect(written).not.toContain('@school.example');
		expect(written).not.toContain('lh3.example');
		expect(written).not.toContain('"email"');
		const main = fake.read('statements/lesson1') as unknown as Statement;
		expect(main.creator).toEqual({
			uid: 'teacher',
			displayName: 'Tal',
			photoURL: null,
			isAnonymous: false,
		});
	});

	it('classCloneLesson writes no email or photo either', async () => {
		const fake = new FakeFirestore();
		fake.seed('statements/src1', {
			statementId: 'src1',
			statement: 'Phones at school',
			parentId: 'top',
			topParentId: 'src1',
			statementType: 'question',
			creatorId: TEACHER.uid,
			creator: { uid: TEACHER.uid, displayName: 'Tal' },
			statementSettings: { lessonPlan: { steps: ['waiting'], stepIndex: 0 } },
		});
		await cloneLesson(fake.asFirestore(), TEACHER, { sourceMainId: 'src1', newMainId: 'new1' });

		const copy = JSON.stringify(fake.list('statements').filter((s) => s.statementId !== 'src1'));
		expect(copy).not.toContain('@school.example');
		expect(copy).not.toContain('lh3.example');
		expect(copy).not.toContain('"email"');
	});
});
