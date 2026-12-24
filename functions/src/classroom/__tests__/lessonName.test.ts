import type {
	ClassGameSnapshot,
	ClassStartLessonRequest,
	Statement,
	User,
} from '@freedi/shared-types';
import { LESSON_NAME_MAX_LENGTH } from '@freedi/shared-types';
import { lessonClassName, namedLesson, startLesson } from '../fn_classStartLesson';
import type { StartLessonCallDeps } from '../fn_classStartLesson';
import { FakeFirestore } from './fakeFirestore';

const TEACHER: User = { uid: 'teacher', displayName: 'Tal' };
const NOW = 1_800_000_000_000;
const PLAN = 'plan1';
const GAME = 'game1';
const CLASS = 'class92';
const GAME_TITLE = 'בריונות';
const PLAN_TITLE = 'בריונות';

const SNAPSHOT: ClassGameSnapshot = {
	questions: [{ key: 'a', text: 'Why?', order: 0, classRole: 'guiding' }],
	paragraphs: [],
	introVideos: [],
	settings: { tableSize: 4 },
};

function deps(): StartLessonCallDeps {
	let i = 0;

	return {
		now: () => NOW,
		random: () => 0.25,
		newId: () => `id${++i}`,
		resolveUsers: async (uids) => uids.map((uid) => ({ uid, displayName: uid })),
		assertApprovedTeacher: async () => undefined,
	};
}

function seed(fake: FakeFirestore): void {
	fake.seed(`classPlans/${PLAN}`, {
		planId: PLAN,
		title: PLAN_TITLE,
		ownerUid: TEACHER.uid,
		createdAt: 1,
		lastUpdate: 1,
	});
	fake.seed(`classPlans/${PLAN}/games/${GAME}`, {
		gameId: GAME,
		planId: PLAN,
		ownerUid: TEACHER.uid,
		title: GAME_TITLE,
		order: 0,
		snapshot: SNAPSHOT,
		createdAt: 1,
		lastUpdate: 1,
	});
	fake.seed(`agoraClasses/${CLASS}`, {
		classId: CLASS,
		schoolId: 's1',
		name: 'ט׳3',
		teacherIds: [TEACHER.uid],
		teacherMap: { [TEACHER.uid]: true },
		classCode: 'ABCDEF',
		memberCount: 0,
		status: 'active',
		createdBy: 'admin',
		createdAt: 1,
		lastUpdate: 1,
	});
}

const req = (overrides: Partial<ClassStartLessonRequest> = {}): ClassStartLessonRequest => ({
	planId: PLAN,
	gameId: GAME,
	classId: CLASS,
	newMainId: 'lesson1',
	...overrides,
});

async function started(request: ClassStartLessonRequest): Promise<Statement> {
	const fake = new FakeFirestore();
	seed(fake);
	await startLesson(fake.asFirestore(), TEACHER, request, deps());

	return fake.read(`statements/${request.newMainId}`) as unknown as Statement;
}

describe('classStartLesson lessonName', () => {
	it('stores the name the teacher gave, trimmed', async () => {
		const lesson = await started(req({ lessonName: '  בריונות עם ט 3  ' }));
		expect(lesson.statementSettings?.classLesson?.lessonName).toBe('בריונות עם ט 3');
		// students still see the game title
		expect(lesson.statement).toBe(GAME_TITLE);
	});

	it('caps the name', async () => {
		const lesson = await started(req({ lessonName: 'x'.repeat(LESSON_NAME_MAX_LENGTH + 50) }));
		expect(lesson.statementSettings?.classLesson?.lessonName).toHaveLength(LESSON_NAME_MAX_LENGTH);
	});

	it('composes "<plan> - <class>" when no whole name is sent', async () => {
		const link = (await started(req())).statementSettings?.classLesson;
		expect(link?.lessonName).toBe('בריונות - ט׳3');
		expect(link?.extraTitle).toBe('');
	});

	it('adds the extra title, and keeps it beside the name', async () => {
		const link = (await started(req({ extraTitle: '  שיעור  2 ' }))).statementSettings?.classLesson;
		expect(link?.lessonName).toBe('בריונות - ט׳3 - שיעור 2');
		expect(link?.extraTitle).toBe('שיעור 2');
	});

	it('treats a blank whole name as missing; with no class the name is the plan alone', async () => {
		const link = (await started(req({ classId: null, lessonName: '   ' }))).statementSettings
			?.classLesson;
		expect(link?.lessonName).toBe(GAME_TITLE);
		expect(link?.className).toBe('');
	});

	it('a whole name from an older client carries no extra title', async () => {
		const link = (await started(req({ lessonName: 'שלי' }))).statementSettings?.classLesson;
		expect(link?.extraTitle).toBeUndefined();
	});
});

describe("classStartLesson with a class of the teacher's own", () => {
	it('keeps the typed name on a lesson under her teacher home, with no class id', async () => {
		const fake = new FakeFirestore();
		seed(fake);
		const request = req({ classId: null, className: '  ט3 ', extraTitle: 'שיעור 2' });
		// no approval is needed without a school class
		const res = await startLesson(fake.asFirestore(), TEACHER, request, {
			...deps(),
			assertApprovedTeacher: undefined,
		});
		const lesson = fake.read(`statements/${request.newMainId}`) as unknown as Statement;
		const link = lesson.statementSettings?.classLesson;

		expect(res.homeId).toBe(`jcTeacher_${TEACHER.uid}`);
		expect(lesson.parentId).toBe(`jcTeacher_${TEACHER.uid}`);
		expect(link?.classId).toBeNull();
		expect(link?.className).toBe('ט3');
		expect(link?.lessonName).toBe('בריונות - ט3 - שיעור 2');
	});

	it("a typed name never replaces a school class's name", async () => {
		const link = (await started(req({ className: 'אחרת' }))).statementSettings?.classLesson;
		expect(link?.classId).toBe(CLASS);
		expect(link?.className).toBe('ט׳3');
	});
});

describe('namedLesson', () => {
	it('ignores a non-string whole name and composes', () => {
		const bad = { lessonName: 42 as unknown as string };
		expect(namedLesson(bad, 'Game', '')).toEqual({ lessonName: 'Game', extraTitle: '' });
	});

	it('collapses inner whitespace of a whole name to one line', () => {
		expect(namedLesson({ lessonName: 'a\n  b' }, 'Game', '')).toEqual({ lessonName: 'a b' });
	});
});

describe('lessonClassName', () => {
	it('takes the typed name only with no class id, cleaned; a non-string is no name', () => {
		expect(lessonClassName(null, '', ' ט  3 ')).toBe('ט 3');
		expect(lessonClassName(null, '', 7)).toBe('');
		expect(lessonClassName('c1', 'ט׳3', 'x')).toBe('ט׳3');
	});
});
