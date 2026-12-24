import m from 'mithril';
import { CLASS_PLAN_COVERS_PER_DAY, type ClassPlan } from '@freedi/shared-types';
import { classPlanCover } from '@/lib/classroom/api';
import { refusalReason } from '@/lib/classroom/turnMoment';
import { t } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';
import type { CoverImage } from './gameCover';

/**
 * The AI picture on a plan's cover (Trello uN2nIiDM): "תמונה ב-AI" in the card's menu paints one
 * from the plan's question (the server does it, and it takes up to a minute), "תמונה חדשה" paints
 * another over it, "הסרת התמונה" brings the drawn cover back. Only the teacher's cards show it.
 * While it paints the card says so; when it fails, or the day's pictures are used up, a line on the
 * card says why. The new URL arrives through the plan doc's snapshot, like any other change.
 */

type CoverFailure = 'failed' | 'limit' | 'refused' | 'remove-failed';

const busy = new Set<string>();
const failed = new Map<string, CoverFailure>();

export function resetCoverState(): void {
	busy.clear();
	failed.clear();
}

export function isCoverBusy(planId: string): boolean {
	return busy.has(planId);
}

/** What the plan's cover draws instead of its shapes: its picture and whether one is being made. */
export function coverOf(plan: ClassPlan | null): CoverImage | undefined {
	if (!plan) return undefined;
	const painting = busy.has(plan.planId);
	if (!plan.coverUrl && !painting) return undefined;

	return { url: plan.coverUrl, busy: painting };
}

function failureOf(error: unknown): CoverFailure {
	const reason = refusalReason(error);
	if (reason === 'cover-limit') return 'limit';
	if (reason === 'cover-refused') return 'refused';

	return 'failed';
}

async function run(plan: ClassPlan, action: 'paint' | 'remove'): Promise<void> {
	const { planId } = plan;
	if (busy.has(planId)) return;
	busy.add(planId);
	failed.delete(planId);
	m.redraw();
	try {
		await classPlanCover({ planId, action });
	} catch (error) {
		failed.set(planId, action === 'remove' ? 'remove-failed' : failureOf(error));
		if (failureOf(error) === 'failed') {
			captureException(error, { operation: `coverControl.${action}`, planId });
		}
	} finally {
		busy.delete(planId);
		m.redraw();
	}
}

export function paintCover(plan: ClassPlan): Promise<void> {
	return run(plan, 'paint');
}

export function removeCover(plan: ClassPlan): Promise<void> {
	return run(plan, 'remove');
}

/** The line under a plan's title while it paints, or after a picture could not be made. */
export function renderCoverStatus(plan: ClassPlan): m.Children {
	if (busy.has(plan.planId)) {
		return m('p.plan-row__cover-status', { role: 'status' }, t('classPlan.cover.busy'));
	}
	const problem = failed.get(plan.planId);
	if (problem === undefined) return null;
	const key = {
		failed: 'classPlan.cover.failed',
		limit: 'classPlan.cover.limit',
		refused: 'classPlan.cover.refused',
		'remove-failed': 'classPlan.cover.remove_failed',
	}[problem];

	return m('.teacher-home__error', { role: 'alert', 'data-cover-problem': problem }, [
		m('span', t(key, { n: CLASS_PLAN_COVERS_PER_DAY })),
		problem === 'failed' || problem === 'remove-failed'
			? m(
					'button.btn.btn--tertiary.btn--small',
					{
						type: 'button',
						onclick: () => void run(plan, problem === 'failed' ? 'paint' : 'remove'),
					},
					t('console.retry'),
				)
			: null,
	]);
}
