/**
 * The names the email prints for the keys the app sends (docs/ia/join-class-feedback.md,
 * section 7). An unknown key prints as it is, so a new screen still says something.
 */

const STEP_NAMES: Readonly<Record<string, string>> = {
	waiting: 'ממתינים למורה',
	opening: 'פתיחה',
	side: 'בחירת צד',
	tables: 'חלוקה לשולחנות',
	tableTalk: 'שאלות חקירה',
	proposals: 'הצעות',
	allProposals: 'כל ההצעות',
	vote: 'הצבעה',
	summary: 'סיכום',
};

const STUDENT_PREFIX = 'student.';

const SCREEN_NAMES: Readonly<Record<string, string>> = {
	door: 'דף הכניסה',
	login: 'כניסת מורים',
	code: 'כניסה עם קוד',
	seat: 'קישור אישי לשולחן',
	'student.loading': 'תלמיד: טעינה, או קישור שלא מוביל למשחק',
	'student.nameGate': 'תלמיד: כתיבת שם',
	'student.registeredGate': 'תלמיד: שם לפי הרישום',
	'student.seatMoved': 'תלמיד: הדיון ממשיך במכשיר אחר',
	'student.paused': 'תלמיד: המשחק בהפסקה',
	'student.ended': 'תלמיד: המשחק הסתיים',
	'teacher.home': 'מורה: המשחקים שלי',
	'teacher.accessRequest': 'מורה: בקשת גישה כמורה',
	'teacher.plan': 'מורה: תוכנית המשחק',
	'teacher.planGame': 'מורה: תכנון משחק בתוכנית',
	'teacher.class': 'מורה: המשחקים של הכיתה',
	'teacher.console': 'מורה: המשחק (לוח המורה)',
	'teacher.gamePlan': 'מורה: תכנון המשחק',
	'teacher.registration': 'מורה: רישום',
	'teacher.table': 'מורה: דף שולחן',
};

/** Own keys only: `constructor` from a hostile client must not resolve to a function. */
function lookUp(names: Readonly<Record<string, string>>, key: string): string | undefined {
	return Object.prototype.hasOwnProperty.call(names, key) ? names[key] : undefined;
}

export function stepNameOf(step: string): string {
	return lookUp(STEP_NAMES, step) ?? step;
}

export function screenNameOf(screen: string): string {
	const named = lookUp(SCREEN_NAMES, screen);
	if (named) return named;
	if (!screen.startsWith(STUDENT_PREFIX)) return screen;

	return `תלמיד: ${stepNameOf(screen.slice(STUDENT_PREFIX.length))}`;
}
