import m from 'mithril';
import { ensureUser, getUserState } from '@/lib/user';
import {
	getMainStatement,
	loadMainStatement,
	subscribeMainStatement,
	subscribeSubQuestions,
} from '@/lib/store';
import { checkAdminStatus, isAdmin } from '@/lib/admin';
import { ensureClassCode } from '@/lib/lesson';
import { markOpenedInClass } from '@/lib/joinSubscriptions';
import { watchClass } from '@/lib/classroom/classState';
import { watchLanguageFlags } from '@/lib/classroom/languageFlags';
import { watchSeatClaims } from '@/lib/classroom/seatClaims';
import type { Unsubscribe } from '@/lib/firebase';
import { t } from '@/lib/i18n';
import { act, consoleState, resetConsoleState, stopWatchingOptions } from './consoleState';
import { hasUnsavedClassSize, showUnsavedClassSize } from './classSizeActions';
import { storedClassSize } from '@/lib/classroom/classSize';
import { fillDefaultClassSize } from '@/lib/classroom/classSizeApi';
import { captureException } from '@/lib/sentry';
import { stopActFor } from './actFor/actForState';

/**
 * Opening and closing the console for one lesson (shared by the console and the
 * table sheet): sign in, load the workspace, confirm the viewer is its admin,
 * make sure it has a join code, and start the live listeners (workspace,
 * sub-questions, tables, roster) plus the one-second tick that moves the
 * lesson clock and the speaker timers.
 */

export type SessionStatus = 'loading' | 'ready' | 'failed' | 'denied';

const TICK_MS = 1000;
const CLOCK_KEY_PREFIX = 'joinClass.lessonStart.';

export const session: { status: SessionStatus; mainId: string; startedAt: number } = {
	status: 'loading',
	mainId: '',
	startedAt: Date.now(),
};

let stops: Unsubscribe[] = [];
let stopClass: (() => void) | null = null;
let tick: number | null = null;
let generation = 0;

/** When the teacher first opened this lesson (kept across reloads, per browser). */
function readStartedAt(mainId: string): number {
	const now = Date.now();
	try {
		const key = `${CLOCK_KEY_PREFIX}${mainId}`;
		const stored = Number(window.localStorage.getItem(key));
		if (Number.isFinite(stored) && stored > 0) return stored;
		window.localStorage.setItem(key, String(now));
	} catch (err) {
		console.error('[TeacherConsole] lesson clock storage unavailable:', err);
	}

	return now;
}

function closeConsole(): void {
	generation += 1;
	for (const stop of stops) stop();
	stops = [];
	stopClass?.();
	stopClass = null;
	stopWatchingOptions();
	stopActFor();
	if (tick !== null) {
		window.clearInterval(tick);
		tick = null;
	}
}

/** Delay before an unreferenced session is torn down (covers a route swap). */
const CLOSE_GRACE_MS = 400;

let refs = 0;
let closeTimer: number | null = null;
let openedFor = '';

/**
 * A console view mounts: keep the session for `mainId` alive. `/t/:mid` and
 * `/t/:mid/table/:n` are different route components, so a sheet toggle unmounts
 * one console and mounts another; the session survives that swap and is only
 * torn down once no view holds it (after a short grace period).
 */
export function retainConsole(mainId: string): void {
	refs += 1;
	if (closeTimer !== null) {
		window.clearTimeout(closeTimer);
		closeTimer = null;
	}
	if (openedFor === mainId && session.status !== 'failed') return;
	openedFor = mainId;
	void openConsole(mainId);
}

export function releaseConsole(): void {
	refs = Math.max(0, refs - 1);
	if (refs > 0 || closeTimer !== null) return;
	closeTimer = window.setTimeout(() => {
		closeTimer = null;
		if (refs === 0) {
			openedFor = '';
			closeConsole();
		}
	}, CLOSE_GRACE_MS);
}

async function openConsole(mainId: string): Promise<void> {
	closeConsole();
	const mine = generation;
	resetConsoleState(mainId);
	// a number the new-lesson form could not write is told plainly, with a retry
	// (read before showing it, which forgets it)
	const typedNumberPending = hasUnsavedClassSize(mainId);
	showUnsavedClassSize(mainId);
	session.status = 'loading';
	session.mainId = mainId;
	session.startedAt = readStartedAt(mainId);
	m.redraw();
	try {
		await ensureUser();
		if (mine !== generation) return;
		// Always read again: a lesson deleted a moment ago can still be the one in memory, and
		// every read and write on it would then be refused.
		await loadMainStatement(mainId);
		if (mine !== generation) return;
		const main = getMainStatement();
		if (!main || main.statementId !== mainId) {
			session.status = 'failed';

			return;
		}
		await checkAdminStatus(mainId, main.creatorId);
		if (mine !== generation) return;
		if (!isAdmin()) {
			// Not this lesson's teacher: the console shows "not your lesson", never the student view.
			session.status = 'denied';

			return;
		}
		// Opening the console lists the lesson again (and heals a marker the server's
		// subscription write may have replaced).
		const user = getUserState().user;
		if (user) {
			void markOpenedInClass(main, user.uid, user.displayName ?? '').catch((err: unknown) => {
				console.error('[TeacherConsole] markOpenedInClass failed:', err);
			});
		}
		// Admins get the join code on open (a no-op when it already exists).
		await ensureClassCode(mainId).catch((err: unknown) => {
			console.error('[TeacherConsole] ensureClassCode failed:', err);
			// Without a code the class cannot join: say so, with a retry.
			consoleState.failure = {
				label: t('console.act_class_code'),
				retry: () =>
					void act('classCode', t('console.act_class_code'), () => ensureClassCode(mainId)),
			};
		});
		if (mine !== generation) return;
		await loadMainStatement(mainId);
		if (mine !== generation) return;
		if (!getMainStatement()) {
			session.status = 'failed';

			return;
		}
		// A lesson without a class size counts as the default: store it once, so
		// the server scores with the number the console shows. Never over a number
		// the teacher typed that is still waiting for its retry.
		if (!typedNumberPending && storedClassSize(getMainStatement()) === undefined) {
			void fillDefaultClassSize(mainId).catch((err: unknown) => {
				captureException(err, { operation: 'teacherConsole.fillDefaultClassSize', mainId });
			});
		}
		stops = [
			subscribeMainStatement(mainId),
			subscribeSubQuestions(mainId),
			watchLanguageFlags(mainId),
			watchSeatClaims(mainId),
		];
		stopClass = watchClass(mainId, 'teacher');
		tick = window.setInterval(() => m.redraw(), TICK_MS);
		session.status = 'ready';
	} catch (err) {
		console.error('[TeacherConsole] load failed:', err);
		// a stale open (the teacher switched lessons meanwhile) must not mark the new one failed
		if (mine === generation) session.status = 'failed';
	} finally {
		m.redraw();
	}
}
