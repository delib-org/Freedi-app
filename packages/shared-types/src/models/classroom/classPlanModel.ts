import { InferOutput, array, boolean, number, object, optional, string } from 'valibot';

/**
 * join-class: lesson plans, games and lessons (IA docs/ia/join-class-lesson-plan.md, v2).
 *
 * - A LESSON PLAN is a teacher's topic: doc `classPlans/{planId}` (not a statement).
 * - A GAME is a prepared game of a plan: doc `classPlans/{planId}/games/{gameId}`
 *   (not a statement), holding a snapshot of the questions and settings. No class code.
 * - A LESSON (a played game) is a question statement built from a game's snapshot by
 *   the server, under a HOME: parentId = topParentId = homeId, parents = [homeId].
 * - A HOME is a top-level group statement, secret, teachers only:
 *   `jcClass_{classId}` for an Agora/Studio class, `jcTeacher_{uid}` for "no class".
 *
 * All times are milliseconds.
 */

/** Collection holding one owner-scoped doc per lesson plan. */
export const CLASS_PLANS_COLLECTION = 'classPlans';
/** Subcollection of a plan holding its games. */
export const CLASS_GAMES_SUBCOLLECTION = 'games';

/** Id prefix of a class home statement: `jcClass_{classId}`. */
export const CLASS_HOME_PREFIX = 'jcClass_';
/** Id prefix of a teacher home statement: `jcTeacher_{uid}`. */
export const TEACHER_HOME_PREFIX = 'jcTeacher_';

/** `statementSettings.classHome.kind` values. Plain strings on the statement (no picklist). */
export const CLASS_HOME_KIND = { class: 'class', teacher: 'teacher' } as const;
export type ClassHomeKind = (typeof CLASS_HOME_KIND)[keyof typeof CLASS_HOME_KIND];

/** Longest plan / game title kept. */
export const CLASS_PLAN_TITLE_MAX_LENGTH = 200;
/** Longest class name kept on a lesson. */
export const CLASS_NAME_MAX_LENGTH = 60;
/** Longest name a teacher can give a lesson when starting it (classStartLesson `lessonName`). */
export const LESSON_NAME_MAX_LENGTH = 80;
/** Longest extra title a teacher can add to a lesson's name (classStartLesson `extraTitle`). */
export const LESSON_EXTRA_TITLE_MAX_LENGTH = 60;
/** Longest composed lesson name kept ("<plan> - <class> - <extra>"). */
export const COMPOSED_LESSON_NAME_MAX_LENGTH = 200;
/** Between the parts of a composed lesson name. */
export const LESSON_NAME_SEPARATOR = ' - ';
/** Caps on one game (the plan screen's own limits are lower). */
export const CLASS_GAME_MAX_QUESTIONS = 50;
export const CLASS_GAME_MAX_PARAGRAPHS = 30;
export const CLASS_GAME_MAX_VIDEOS = 5;
/** Longest single text (question, hint, paragraph, claim) a snapshot may carry. */
export const CLASS_GAME_MAX_TEXT_LENGTH = 2000;

/** AI cover pictures one plan may get in a calendar day (UTC); each costs a few cents. */
export const CLASS_PLAN_COVERS_PER_DAY = 10;

export const ClassPlanSchema = object({
	planId: string(),
	title: string(),
	ownerUid: string(),
	createdAt: number(),
	lastUpdate: number(),
	/** When the teacher removed the plan (ms). Present = removed; restore deletes it. */
	removedAt: optional(number()),
	/** The server began deleting the plan for good (ms); no lesson starts from it meanwhile. */
	deletingAt: optional(number()),
	/**
	 * The AI picture on the plan's card (a Storage download URL). Written only by the
	 * `classPlanCover` callable; the teacher's screens read it, students and the projector never do.
	 */
	coverUrl: optional(string()),
	/** Storage object path of `coverUrl`, so the server can delete the file. Server-only. */
	coverPath: optional(string()),
	/** The UTC day ("2026-12-22") `coversToday` counts, and the pictures made that day. Server-only. */
	coversDay: optional(string()),
	coversToday: optional(number()),
});
export type ClassPlan = InferOutput<typeof ClassPlanSchema>;

export const ClassGameQuestionSchema = object({
	/** Stable key inside the snapshot (the editor's row id). Not a statement id. */
	key: string(),
	text: string(),
	hint: optional(string()),
	/** 'guiding' | 'challenge'; absent = a plain guiding question. A string on purpose. */
	classRole: optional(string()),
	order: number(),
});
export type ClassGameQuestion = InferOutput<typeof ClassGameQuestionSchema>;

export const ClassGameParagraphSchema = object({
	key: string(),
	text: string(),
	order: number(),
	/** ParagraphType value (paragraph, h1..h6, li...). */
	blockType: optional(string()),
	/** ListType value for list items. */
	listType: optional(string()),
	contentHtml: optional(string()),
});
export type ClassGameParagraph = InferOutput<typeof ClassGameParagraphSchema>;

export const ClassGameVideoSchema = object({ id: string(), title: string(), url: string() });

/** The main-statement settings a game carries (the `mainSettings` whitelist of a lesson copy). */
export const ClassGameSettingsSchema = object({
	speakSeconds: optional(number()),
	proposalsTurns: optional(number()),
	/** Plain string, as on the lesson (strict-parse trap); read through `proposalLimitOf`. */
	proposalLimit: optional(string()),
	tableSize: optional(number()),
	/** Needs game: who divides the class into groups ('students'; absent = the computer). Plain string (strict-parse trap). */
	groupsBy: optional(string()),
	/** About how many students the teacher plans for. Only the start of what the form that opens a game asks. */
	classSize: optional(number()),
	allowOwnQuestions: optional(boolean()),
	/** Needs game: rounds of investigation questions (absent = 0, no such step); read through `questionRoundsOf`. */
	questionRounds: optional(number()),
	/** Needs game: where those rounds come. Plain string (strict-parse trap); read through `questionsPlaceOf`. */
	questionsPlace: optional(string()),
	sideQuestion: optional(string()),
	/** The lesson look ('game' | 'solid') new lessons start with. Plain string (strict-parse trap); read through `lessonLookOf`. */
	lessonLook: optional(string()),
	/** @deprecated single video of old lessons; `introVideos` supersedes it. */
	videoUrl: optional(string()),
	/** Which game this activity is: absent = today's game, 'needs' = kind A. Plain string (strict-parse trap); see needs/gamePlan.ts. */
	classGameKind: optional(string()),
	/** Needs game: words a group proposal may hold (45 when absent). Named apart from `proposalLimit` (proposals per student). */
	proposalMaxWords: optional(number()),
	/** Needs game: seconds one student holds the pen (90 when absent, 0 = no limit). */
	penSeconds: optional(number()),
	/** Needs game: "יעד הכיתה", 0..1 (0.8 when absent). */
	goalShare: optional(number()),
});

/** Caps on a snapshot's step rows (the needs game has nine or ten). */
export const CLASS_GAME_MAX_STEPS = 20;

/**
 * One row of the needs game's step list (planning IA K9). Plain strings and numbers on
 * purpose: never `LessonStepKeySchema`, and never copied into `lessonPlan.steps`.
 */
export const ClassGameStepSchema = object({
	key: string(),
	seconds: number(),
	/** Round steps: the writing time, apart from the speaking round. */
	writeSeconds: optional(number()),
	/** The rating step: its three timed parts. `seconds` of that row is their sum. */
	rateSeconds: optional(number()),
	improveSeconds: optional(number()),
	rateAgainSeconds: optional(number()),
	teacherNote: optional(string()),
});
export type ClassGameStep = InferOutput<typeof ClassGameStepSchema>;

/**
 * Exactly what a lesson copy takes from a source lesson, and no more: never class
 * work, progress, codes or ballots. Built by `snapshotFromLesson`, turned into a
 * lesson by `lessonFromSnapshot` (classGameSnapshot.ts).
 */
export const ClassGameSnapshotSchema = object({
	questions: array(ClassGameQuestionSchema),
	paragraphs: array(ClassGameParagraphSchema),
	introVideos: array(ClassGameVideoSchema),
	sideNames: optional(object({ a: string(), b: string() })),
	sideClaims: optional(object({ a: string(), b: string() })),
	settings: ClassGameSettingsSchema,
	/** Needs game: lengths and notes per step. Absent = the defaults of the plan. */
	steps: optional(array(ClassGameStepSchema)),
	description: optional(string()),
	defaultLanguage: optional(string()),
	forceLanguage: optional(boolean()),
});
export type ClassGameSnapshot = InferOutput<typeof ClassGameSnapshotSchema>;

/** `classPlans/{planId}/games/{gameId}`. */
export const ClassGameSchema = object({
	gameId: string(),
	planId: string(),
	ownerUid: string(),
	title: string(),
	order: number(),
	snapshot: ClassGameSnapshotSchema,
	/** The lesson this game was snapshotted from (classSnapshotGame / the migration). */
	sourceMainId: optional(string()),
	createdAt: number(),
	lastUpdate: number(),
	/** When the teacher removed the game (ms). Present = removed; restore deletes it. */
	removedAt: optional(number()),
	/** The server began deleting the game for good (ms); no lesson starts from it meanwhile. */
	deletingAt: optional(number()),
});
export type ClassGame = InferOutput<typeof ClassGameSchema>;

/** `statementSettings.classLesson` of a lesson. */
export interface ClassLessonLink {
	planId: string;
	gameId: string;
	classId?: string | null;
	className: string;
	/**
	 * The lesson's name. Composed by the server as "<plan> - <class> - <extra>"
	 * (composeLessonName) when `extraTitle` is present; a free text from an older client
	 * otherwise; absent on the oldest lessons.
	 */
	lessonName?: string;
	/**
	 * The extra title the teacher added to the composed name ('' = none). Present only on
	 * a lesson whose `lessonName` was composed, so a screen that already shows the class
	 * can show the game and this, without the class twice.
	 */
	extraTitle?: string;
}

/** `statementSettings.classHome` of a home. */
export interface ClassHomeLink {
	kind: string;
	classId?: string;
	uid?: string;
}

export function classHomeIdOf(classId: string): string {
	return `${CLASS_HOME_PREFIX}${classId}`;
}

export function teacherHomeIdOf(uid: string): string {
	return `${TEACHER_HOME_PREFIX}${uid}`;
}

/** True when the id is reserved for a home (clients may not create statements with it). */
export function isHomeId(statementId: string): boolean {
	return statementId.startsWith(CLASS_HOME_PREFIX) || statementId.startsWith(TEACHER_HOME_PREFIX);
}

interface SettingsHolder {
	statementSettings?: { classHome?: unknown; classLesson?: unknown; lessonPlan?: unknown } | null;
}

/** A class or teacher home (never a lesson; MainHub refuses it). */
export function isClassHome(statement: SettingsHolder | null | undefined): boolean {
	return !!statement?.statementSettings?.classHome;
}

/**
 * A join-class lesson, wherever it sits in the tree: a statement with a lesson
 * plan that is not a home. Old top-level lessons and lessons under a home both pass.
 */
export function isClassLesson(statement: SettingsHolder | null | undefined): boolean {
	return !!statement?.statementSettings?.lessonPlan && !isClassHome(statement);
}

/** What is stored as a lesson name: one line, trimmed, capped. '' = nothing usable. */
export function cleanLessonName(raw: unknown): string {
	if (typeof raw !== 'string') return '';

	return raw.replace(/\s+/g, ' ').trim().slice(0, LESSON_NAME_MAX_LENGTH).trim();
}

/** What is stored as a lesson's extra title: one line, trimmed, capped. '' = none. */
export function cleanExtraTitle(raw: unknown): string {
	if (typeof raw !== 'string') return '';

	return raw.replace(/\s+/g, ' ').trim().slice(0, LESSON_EXTRA_TITLE_MAX_LENGTH).trim();
}

/** The fixed start of a lesson's name: the plan's name, then the game's when it has another name. */
export function lessonNameBase(planTitle: string, gameTitle: string): string {
	const plan = planTitle.replace(/\s+/g, ' ').trim();
	const game = gameTitle.replace(/\s+/g, ' ').trim();
	if (!plan || plan === game) return game;

	return game ? `${plan}${LESSON_NAME_SEPARATOR}${game}` : plan;
}

/**
 * A lesson's name: "<base> - <class> - <extra>", empty parts left out. One line, capped.
 * The server stores the result; the form shows the same function's answer as a preview.
 */
export function composeLessonName(base: string, className: string, extraTitle: unknown): string {
	return [base.replace(/\s+/g, ' ').trim(), cleanClassName(className), cleanExtraTitle(extraTitle)]
		.filter((part) => part !== '')
		.join(LESSON_NAME_SEPARATOR)
		.slice(0, COMPOSED_LESSON_NAME_MAX_LENGTH)
		.trim();
}

/** What is stored as a class name: one line, trimmed, capped. */
export function cleanClassName(raw: string): string {
	return raw.replace(/\s+/g, ' ').trim().slice(0, CLASS_NAME_MAX_LENGTH);
}
