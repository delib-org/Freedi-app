/**
 * The routes of the impact estimate pages (docs/ia/join-class-impact-estimate.md 7.1).
 * Each page has two routes, one per surface: `/m/...` for a student (night look),
 * `/t/...` for the teacher (Mulberry). A link drawn on a surface stays on it.
 */

/** The first segment of the route: `m` is the student's lesson, `t` the teacher's. */
export type EstimateSurface = 'm' | 't';

/** A page opened over the student's lesson (`/m/:mid/...`). */
export type StudentPage =
	| { kind: 'estimate'; proposalId: string }
	| { kind: 'model'; packId: string; cardId: string; from?: string };

const STUDENT_ROOT = '/m/';
const TEACHER_ROOT = '/t/';

function segment(value: string): string {
	return encodeURIComponent(value);
}

/** The student's lesson. */
export function lessonPath(mid: string): string {
	return `${STUDENT_ROOT}${segment(mid)}`;
}

/** The console's "what they wrote" view, where the teacher's line lives. */
export function consoleTextsPath(mid: string): string {
	return `${TEACHER_ROOT}${segment(mid)}?view=texts`;
}

/** The explanation page of one proposal's estimate. */
export function estimatePath(surface: EstimateSurface, mid: string, proposalId: string): string {
	return `/${surface}/${segment(mid)}/estimate/${segment(proposalId)}`;
}

/** The model page of one mechanism card; `from` is the proposal whose explanation led here. */
export function modelPath(
	surface: EstimateSurface,
	mid: string,
	packId: string,
	cardId: string,
	from?: string,
): string {
	const base = `/${surface}/${segment(mid)}/model/${segment(packId)}/${segment(cardId)}`;

	return from ? `${base}?from=${segment(from)}` : base;
}

/** The teacher's route for a student path: the lesson's teacher never reads in the students' look. */
export function teacherTwinOf(path: string): string {
	return path.startsWith(STUDENT_ROOT) ? `${TEACHER_ROOT}${path.slice(STUDENT_ROOT.length)}` : path;
}

/** A unique key for a page, so two different pages never share one mounted component. */
export function studentPageKey(page: StudentPage): string {
	return page.kind === 'estimate'
		? `estimate:${page.proposalId}`
		: `model:${page.packId}:${page.cardId}`;
}
