import m from 'mithril';
import '@/styles/student-state.scss';
import '@/styles/night/state.scss';
import { Collections } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import { StudentFrame } from '@/components/StudentFrame';
import { t } from '@/lib/i18n';
import { liveResultsOn } from '@/lib/classroom/voteResults';
import { getChallengeQuestion, lessonStepOf, stepLabel } from '@/lib/lesson';
import { getSubQuestions } from '@/lib/store';
import { db, doc, getDoc } from '@/lib/firebase';
import { isNeedsGame } from '@/lib/needs/kind';
import { DecisionCard } from './c3/DecisionCard';
import { WinningChoice } from './needs/WinningChoice';

/**
 * A student's whole screen while the lesson is paused or ended (IA 13.6, UX
 * 13.F). Calm and without controls: the same paper and centred composition as
 * "waiting for the teacher", an ink-soft mark, words about the teacher and not
 * about a problem. An unsent draft is kept by the write boxes on the device, so
 * it is back when the step returns. The screen changes by itself on "resume" or
 * "reopen". An ended lesson shows the decision when there is one; an ended needs game, its choice.
 */

export type StateStatus = 'paused' | 'ended';

export interface LessonStateAttrs {
	status: StateStatus;
	main: Statement;
}

interface DecisionCache {
	id: string;
	text: string | null;
	loading: boolean;
	/** When the last read failed (ms); a failed read is tried again after DECISION_RETRY_MS. */
	failedAt: number | null;
}

/** A failed read of the decision waits this long before the next try (not on every redraw). */
export const DECISION_RETRY_MS = 5000;

let decision: DecisionCache | null = null;

/** The decided proposal's text, fetched once per decision (a get, not a listener); a failure is retried. */
function decisionText(): string | null {
	const id = getChallengeQuestion(getSubQuestions())?.statementSettings?.ballot?.decisionId;
	if (!id) return null;
	if (decision?.id === id) {
		const failed = decision.failedAt;
		const retryDue = failed !== null && Date.now() - failed >= DECISION_RETRY_MS;
		if (!retryDue) return decision.text;
	}
	const cache: DecisionCache = { id, text: null, loading: true, failedAt: null };
	decision = cache;
	getDoc(doc(db, Collections.statements, id))
		.then((snap) => {
			cache.text = snap.exists() ? ((snap.data() as Statement).statement ?? null) : null;
		})
		.catch((err: unknown) => {
			cache.failedAt = Date.now();
			console.error('[LessonState] reading the decision failed:', err);
			// Nothing redraws by itself after the wait: ask for one so the next view tries again.
			setTimeout(() => m.redraw(), DECISION_RETRY_MS);
		})
		.finally(() => {
			cache.loading = false;
			m.redraw();
		});

	return null;
}

function focusTitle(vnode: m.VnodeDOM): void {
	(vnode.dom as HTMLElement).focus();
}

export const LessonStateScreen: m.Component<LessonStateAttrs> = {
	view({ attrs }) {
		const { status, main } = attrs;
		const ended = status === 'ended';
		// The decided proposal is the vote's winner: only when the teacher opened the results.
		const shown = liveResultsOn(getChallengeQuestion(getSubQuestions()));
		const text = ended && shown ? decisionText() : null;
		const headerLine = ended
			? main.statement
			: stepLabel(lessonStepOf(main.statementSettings?.lessonPlan).key);

		return m(StudentFrame, { headerLine }, [
			m('.lesson-state', { class: `lesson-state--${status}`, role: 'status' }, [
				m('span.lesson-state__mark', [
					m('span.status-mark', { class: `status-mark--${status}`, 'aria-hidden': 'true' }),
				]),
				m(
					'h1.lesson-state__title',
					{ tabindex: '-1', oncreate: focusTitle },
					t(ended ? 'lesson.ended.title' : 'lesson.paused.title'),
				),
				m('p.lesson-state__body', t(ended ? 'lesson.ended.body' : 'lesson.paused.body')),
			]),
			text ? m(DecisionCard, { text }) : null,
			ended && isNeedsGame(main) ? m(WinningChoice, { mainId: main.statementId }) : null,
		]);
	},
};
