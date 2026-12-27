import m from 'mithril';
import '@/styles/plan-library.scss';
import { getRandomUID } from '@freedi/shared-types';
import { cleaned } from '@/lib/classroom/gameSnapshotEdit';
import { ensurePlan, writeGame } from '@/lib/classPlans';
import { t } from '@/lib/i18n';
import type { ClassLessonEntry } from '@/lib/joinSubscriptions';
import { gamePathOf, planPathOf, startPathOf } from '@/lib/lessonLinks';
import { libraryFailed, libraryPlans, readLibrary, type LibraryPlan } from '@/lib/planLibrary';
import type { PlanRow } from '@/lib/planTree';
import { captureException } from '@/lib/sentry';
import { getUserState } from '@/lib/user';
import { coverOf } from './CoverControl';
import { renderCover } from './gameCover';
import { detailText, renderPlanChips } from './PlanCard';
import { isPlayable, planFactsOf } from './planRowFacts';
import { PLANNING_PATH } from './TeacherDoors';

/**
 * "ספריית המשחקים" (docs/ia/join-class-plan-library.md): the system admins' plans, under the
 * teacher's own on the home and in planning. A ready one starts a game as it is; "יוצרים עותק"
 * makes a plan of the teacher's own of it and opens its editor. The admin's plan never changes.
 */

/** At most this many on the home; the rest are in planning. */
export const LIBRARY_ON_HOME = 6;

/** The ids a copy is being made with, by the plan copied; kept until it succeeds, so a retry makes no second one. */
const copyIds = new Map<string, { planId: string; gameIds: string[] }>();
let copying: string | null = null;
let failedCopy: string | null = null;

export function openLibrary(): void {
	failedCopy = null;
	void readLibrary();
}

async function copy({ plan, games }: LibraryPlan): Promise<void> {
	const uid = getUserState().user?.uid;
	if (!uid || copying) return;
	copying = plan.planId;
	failedCopy = null;
	const ids = copyIds.get(plan.planId) ?? {
		planId: getRandomUID(),
		gameIds: games.map(() => getRandomUID()),
	};
	copyIds.set(plan.planId, ids);
	try {
		await ensurePlan(ids.planId, plan.title, uid);
		for (const [index, game] of games.entries()) {
			await writeGame({
				planId: ids.planId,
				gameId: ids.gameIds[index] ?? getRandomUID(),
				title: game.title,
				order: index,
				snapshot: cleaned(game.snapshot),
				ownerUid: uid,
			});
		}
		copyIds.delete(plan.planId);
		m.route.set(
			games.length === 1 ? gamePathOf(ids.planId, ids.gameIds[0]) : planPathOf(ids.planId),
		);
	} catch (err) {
		captureException(err, { operation: 'planLibrary.copy', planId: plan.planId });
		failedCopy = plan.planId;
	} finally {
		copying = null;
		m.redraw();
	}
}

export interface LibraryAttrs {
	/** The teacher's games: how often she played each plan. */
	lessons: readonly ClassLessonEntry[];
	/** On the home: only what can start now, the first few. Otherwise all, unfinished ones too. */
	onHome?: boolean;
	/** The class she came from, which goes on to the start page. */
	classId?: string;
}

function renderStart(row: PlanRow, { onHome = false, classId }: LibraryAttrs): m.Children {
	const action = t('teacher.lesson.new');

	return m(
		m.route.Link,
		{
			class: 'btn btn--gold',
			href: startPathOf(row.planId, { classId, fromPlanning: !onHome }),
			'data-action': 'play-plan',
			'aria-label': t('teacher.row.for', { action, name: row.title }),
		},
		action,
	);
}

function renderCopy(entry: LibraryPlan): m.Vnode {
	const busy = copying === entry.plan.planId;
	const action = t(busy ? 'classPlan.library.copying' : 'classPlan.library.copy');

	return m(
		'button.btn.btn--secondary',
		{
			type: 'button',
			'data-action': 'copy-plan',
			disabled: copying !== null,
			'aria-busy': busy ? 'true' : undefined,
			'aria-label': t('teacher.row.for', { action, name: entry.plan.title }),
			onclick: () => void copy(entry),
		},
		action,
	);
}

function renderCard(entry: LibraryPlan, attrs: LibraryAttrs): m.Vnode {
	const { plan, games } = entry;
	const row: PlanRow = {
		planId: plan.planId,
		title: plan.title,
		doc: plan,
		lessons: attrs.lessons.filter((lesson) => lesson.link.planId === plan.planId),
		lastActivity: plan.lastUpdate,
	};
	const facts = planFactsOf(plan.title, games);
	const ready = isPlayable(plan.title, games) === true;

	return m('li.plan-row', { key: plan.planId, 'data-library-plan': plan.planId }, [
		renderCover(facts?.kind ?? 'classic', 'medium', coverOf(plan)),
		m('.plan-row__body', [
			m('h3.plan-row__title.plan-row__title--alone', { dir: 'auto' }, plan.title),
			renderPlanChips(facts),
			m('p.plan-row__detail', detailText(row, facts, ready)),
			failedCopy === plan.planId
				? m('p.teacher-home__error', { role: 'alert' }, t('classPlan.library.copy_failed'))
				: null,
			m('.plan-row__actions', [ready ? renderStart(row, attrs) : null, renderCopy(entry)]),
		]),
	]);
}

function renderFailed(): m.Vnode {
	return m('.teacher-home__error', { role: 'alert', 'data-testid': 'library-failed' }, [
		m('span', t('classPlan.library.failed')),
		m(
			'button.btn.btn--tertiary.btn--small',
			{ type: 'button', onclick: () => void readLibrary() },
			t('plan.error.retry'),
		),
	]);
}

export const PlanLibrary: m.Component<LibraryAttrs> = {
	view({ attrs }) {
		if (libraryFailed()) return renderFailed();
		const canStart = ({ plan, games }: LibraryPlan): boolean =>
			isPlayable(plan.title, games) === true;
		const ready = libraryPlans().filter(canStart);
		const listed = attrs.onHome
			? ready
			: [...ready, ...libraryPlans().filter((entry) => !canStart(entry))];
		if (listed.length === 0) return null;
		const shown = attrs.onHome ? listed.slice(0, LIBRARY_ON_HOME) : listed;

		return m('section.plan-library', { 'aria-labelledby': 'library-title' }, [
			m('.teacher-home__section-head', [
				m('h2.teacher-home__section-title', { id: 'library-title' }, t('classPlan.library.title')),
				shown.length < listed.length
					? m(
							m.route.Link,
							{ class: 'btn btn--tertiary', href: PLANNING_PATH, 'data-action': 'all-library' },
							t('classPlan.library.all', { n: listed.length }),
						)
					: null,
			]),
			m('p.plan-library__sub', t('classPlan.library.sub')),
			m(
				'ul.plan-rows.start-plans',
				shown.map((entry) => renderCard(entry, attrs)),
			),
		]);
	},
};
