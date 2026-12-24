/**
 * Which screen a feedback is about: a stable key, a path that is safe to send,
 * and the open lesson. The server names the keys (functions/src/appFeedback/screenNames.ts).
 * Table: docs/ia/join-class-feedback.md, section 7.
 */

export interface FeedbackScreen {
	screen: string;
	path: string;
	statementId?: string;
}

/** First match wins, so the fixed segments come before `/t/:mid`. `mid` marks the lesson id. */
const SCREENS: readonly { pattern: RegExp; screen: string }[] = [
	{ pattern: /^\/login$/, screen: 'login' },
	{ pattern: /^\/t$/, screen: 'teacher.home' },
	{ pattern: /^\/teach\/request$/, screen: 'teacher.accessRequest' },
	{ pattern: /^\/t\/plans\/[^/]+$/, screen: 'teacher.plan' },
	{ pattern: /^\/t\/plans\/[^/]+\/games\/[^/]+$/, screen: 'teacher.planGame' },
	{ pattern: /^\/t\/classes\/[^/]+$/, screen: 'teacher.class' },
	{ pattern: /^\/t\/(?<mid>[^/]+)$/, screen: 'teacher.console' },
	{ pattern: /^\/t\/(?<mid>[^/]+)\/plan$/, screen: 'teacher.gamePlan' },
	{ pattern: /^\/t\/(?<mid>[^/]+)\/registration$/, screen: 'teacher.registration' },
	{ pattern: /^\/t\/(?<mid>[^/]+)\/table\/[^/]+$/, screen: 'teacher.table' },
];
const STUDENT_PATTERN = /^\/m\/(?<mid>[^/]+)$/;

/** These paths carry a code that lets its holder in (a seat, a class): only the pattern is sent. */
const SECRET_PATHS: readonly { pattern: RegExp; path: string; screen: string }[] = [
	{ pattern: /^\/seat\//, path: '/seat/:seatCode', screen: 'seat' },
	{ pattern: /^\/c\//, path: '/c/:code', screen: 'code' },
];

function withLesson(screen: string, path: string, mid: string | undefined): FeedbackScreen {
	return { screen, path, ...(mid ? { statementId: decodeURIComponent(mid) } : {}) };
}

/** `studentScreen` is what the student stage shows now (lib/studentStage.ts). */
export function feedbackScreenOf(pathname: string, studentScreen: string): FeedbackScreen {
	const path = pathname.replace(/\/+$/, '') || '/';
	const secret = SECRET_PATHS.find(({ pattern }) => pattern.test(path));
	if (secret) return { screen: secret.screen, path: secret.path };

	const student = STUDENT_PATTERN.exec(path);
	if (student) return withLesson(`student.${studentScreen}`, path, student.groups?.mid);

	for (const { pattern, screen } of SCREENS) {
		const match = pattern.exec(path);
		if (match) return withLesson(screen, path, match.groups?.mid);
	}

	return { screen: 'door', path };
}
