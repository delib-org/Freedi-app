import m from 'mithril';
import { cleanExtraTitle, getRandomUID } from '@freedi/shared-types';
import type { ClassGameSnapshot } from '@freedi/shared-types';
import { startLesson } from '@/lib/lesson';
import { DEFAULT_CLASS_SIZE, parseClassSize, plannedClassSize } from '@/lib/classroom/classSize';
import { writeClassSizeOnNewLesson } from '@/lib/classroom/classSizeApi';
import { loadGameWithTitle } from '@/lib/classPlans';
import type { Unsubscribe } from '@/lib/firebase';
import { libraryPlan } from '@/lib/planLibrary';
import { captureException } from '@/lib/sentry';
import { loadTeacherClasses, type TeacherClass } from '@/lib/teacherClasses';
import { watchLibrary, type TeacherLibrary } from '@/lib/teacherLibrary';
import { getUserState } from '@/lib/user';
import {
	chosenOptionId,
	classOptions,
	defaultClassName,
	resolveClass,
	type ClassOption,
} from './classChoice';
import { rememberUnsavedClassSize } from './classSizeActions';
import type { PlanState } from './planReadinessView';
import { startFailureOf, type StartFailure } from './startFailure';

/**
 * What the form that starts a game with a class holds, and its one action (ClassForm.ts draws it).
 *
 * One form is open at a time, keyed by the game it plays. `newMainId` is made when the form opens
 * and kept until it succeeds or closes, so a retry after a failure returns the lesson the server
 * already made instead of a second one.
 */

/** The game the form is about to start, as far as the form needs it. */
export interface GameToStart {
	title: string;
	snapshot: ClassGameSnapshot;
}

interface FormState {
	openGameId: string | null;
	gameTitle: string;
	classes: TeacherClass[];
	classesLoad: 'loading' | 'ready' | 'error';
	library: TeacherLibrary;
	classText: string;
	/** True once the class got its opening value, or she chose: it is not filled again. */
	classSettled: boolean;
	/** She pressed "כיתה אחרת": the name is typed, not picked. */
	otherClass: boolean;
	/** She pressed start with no class name. */
	classMissing: boolean;
	extraText: string;
	/** What she typed for "how many students"; empty counts as the default. */
	studentsText: string;
	/** She changed the number herself: the one of the plan does not replace it. */
	studentsSettled: boolean;
	newMainId: string;
	busy: boolean;
	failure: StartFailure | null;
	/** The game as it was read when the form opened; null until read, or when it cannot be read. */
	game: GameToStart | null;
}

const closed = (): FormState => ({
	openGameId: null,
	gameTitle: '',
	classes: [],
	classesLoad: 'loading',
	library: { plans: [], lessons: [], ready: false },
	classText: '',
	classSettled: false,
	otherClass: false,
	classMissing: false,
	extraText: '',
	studentsText: '',
	studentsSettled: false,
	newMainId: '',
	busy: false,
	failure: null,
	game: null,
});

let form: FormState = closed();
let stopLibrary: Unsubscribe | null = null;
/**
 * The class she came from ("משחק עם כיתה" on a class screen): chosen already when the form
 * opens. undefined = none; null = "בלי כיתה". Kept while the start page is open.
 */
let preferredClass: string | null | undefined;

export const formState = (): Readonly<FormState> => form;

export function preferClass(classId: string | null | undefined): void {
	preferredClass = classId;
}

export function isClassFormOpen(gameId: string): boolean {
	return form.openGameId === gameId;
}

export const isFormReady = (): boolean => form.classesLoad === 'ready' && form.library.ready;

export function formOptions(): ClassOption[] {
	return classOptions(form.classes, form.library.lessons);
}

/** The name is typed when she asked to, and when the class is none of the ones offered. */
export function isTypingClass(): boolean {
	const options = formOptions();
	if (form.otherClass || options.length === 0) return true;

	return form.classText.trim() !== '' && chosenOptionId(form.classText, options) === null;
}

/** Once her classes and her lessons are both read, a class is chosen for her (once). */
function settleClass(): void {
	if (form.classSettled || !isFormReady()) return;
	form.classText = defaultClassName(formOptions(), preferredClass);
	form.classSettled = true;
}

export async function loadFormClasses(): Promise<void> {
	const uid = getUserState().user?.uid;
	form.classesLoad = 'loading';
	if (!uid) {
		form.classesLoad = 'error';

		return;
	}
	const opened = form;
	try {
		opened.classes = await loadTeacherClasses(uid);
		opened.classesLoad = 'ready';
		settleClass();
	} catch (err) {
		captureException(err, { operation: 'classForm.loadClasses' });
		// a typed name cannot be checked against her school classes: the form waits for a retry
		opened.classesLoad = 'error';
	} finally {
		m.redraw();
	}
}

function watchLessons(): void {
	stopLibrary?.();
	stopLibrary = null;
	const uid = getUserState().user?.uid;
	if (!uid) return;
	stopLibrary = watchLibrary(uid, (next) => {
		form.library = next;
		settleClass();
		m.redraw();
	});
}

/** Whether the form must refuse: a needs game that is not ready cannot start (planning IA 6). */
export function refusesStart(state: PlanState | null): boolean {
	return state !== null && state.applies && !state.ready;
}

/** A plan of the games library is not hers to read: what the library gave is the game. */
async function gameToStart(planId: string, gameId: string): Promise<GameToStart | null> {
	const shared = libraryPlan(planId);
	if (!shared) return loadGameWithTitle(planId, gameId);
	const game = shared.games.find((g) => g.gameId === gameId);

	return game ? { title: shared.plan.title, snapshot: game.snapshot } : null;
}

/** Nobody waits for this: the form is there at once, and a refusal takes its place. The server refuses too. */
async function readGame(planId: string, gameId: string): Promise<void> {
	const opened = form;
	try {
		const game = await gameToStart(planId, gameId);
		// another activity was chosen while this one was read
		if (opened.openGameId !== gameId) return;
		opened.game = game;
		if (game && !opened.studentsSettled) {
			opened.studentsText = String(plannedClassSize(game.snapshot.settings));
		}
	} catch (err) {
		captureException(err, { operation: 'classForm.readGame', planId, gameId });
	} finally {
		m.redraw();
	}
}

export function openClassForm(gameId: string, gameTitle: string, planId?: string): void {
	if (form.openGameId === gameId) return;
	form = {
		...closed(),
		openGameId: gameId,
		gameTitle,
		newMainId: getRandomUID(),
		studentsText: String(DEFAULT_CLASS_SIZE),
	};
	if (planId) void readGame(planId, gameId);
	watchLessons();
	void loadFormClasses();
	m.redraw();
}

/** Another activity of the same plan: the class and the numbers she chose stay. */
export function switchActivity(gameId: string, gameTitle: string, planId: string): void {
	if (form.busy || form.openGameId === null || form.openGameId === gameId) return;
	form.openGameId = gameId;
	form.gameTitle = gameTitle;
	form.game = null;
	form.failure = null;
	form.newMainId = getRandomUID();
	void readGame(planId, gameId);
	m.redraw();
}

export function closeClassForm(): void {
	form = closed();
	stopLibrary?.();
	stopLibrary = null;
}

function setClassText(text: string): void {
	form.classText = text;
	form.classSettled = true;
	form.classMissing = false;
}

export function pickClass(name: string): void {
	form.otherClass = false;
	setClassText(name);
}

export function typeClass(text: string): void {
	form.otherClass = true;
	setClassText(text);
}

export function setExtraText(text: string): void {
	form.extraText = text;
}

export function setStudentsText(text: string): void {
	form.studentsText = text;
	form.studentsSettled = true;
}

export const studentsCount = (): number => parseClassSize(form.studentsText);

export function changeStudents(by: number): void {
	setStudentsText(String(Math.max(1, studentsCount() + by)));
}

export function focusClassField(): void {
	m.redraw.sync();
	document.querySelector<HTMLInputElement>('#class-form-class')?.focus();
}

export async function submitClassForm(planId: string, gameId: string): Promise<void> {
	if (form.busy || form.classesLoad !== 'ready') return;
	const opened = form;
	const choice = resolveClass(opened.classText, opened.classes);
	if (!choice) {
		opened.classMissing = true;
		opened.otherClass = true;
		focusClassField();

		return;
	}
	opened.busy = true;
	opened.failure = null;
	m.redraw();
	try {
		const id = await startLesson({
			planId,
			gameId,
			classId: choice.classId,
			className: choice.className,
			extraTitle: cleanExtraTitle(opened.extraText),
			newMainId: opened.newMainId,
		});
		// The lesson is open and has no ratings yet; if N cannot be written the
		// lesson still opens and the console says so, with a retry.
		try {
			await writeClassSizeOnNewLesson(id, opened.studentsText);
		} catch (err) {
			captureException(err, { operation: 'classForm.writeClassSize', planId, gameId });
			rememberUnsavedClassSize(id, opened.studentsText);
		}
		closeClassForm();
		m.route.set(`/t/${id}`);
	} catch (err) {
		captureException(err, { operation: 'classForm.startLesson', planId, gameId });
		opened.failure = startFailureOf(err);
	} finally {
		opened.busy = false;
		m.redraw();
	}
}
