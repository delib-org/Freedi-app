import m from 'mithril';
import '@/styles/teacher.scss';
import '@/styles/mulberry/index.scss';
import { getRandomUID } from '@freedi/shared-types';
import type { ClassGame, ClassPlan } from '@freedi/shared-types';
import { getUserState } from '@/lib/user';
import { getLang, t } from '@/lib/i18n';
import { setFollowLessonLanguage } from '@/lib/store';
import { WizColFooter } from '@/components/WizColFooter';
import type { Unsubscribe } from '@/lib/firebase';
import { activeGames, loadGames, subscribeToGames, writeGame } from '@/lib/classPlans';
import { classSnapshotGame } from '@/lib/classroom/api';
import { cleaned, emptySnapshot } from '@/lib/classroom/gameSnapshotEdit';
import { minutesText } from '@/lib/classroom/needsPlanTime';
import { gamePathOf } from '@/lib/lessonLinks';
import {
	FILTER_ALL,
	buildAllPlanRows,
	buildPlanRows,
	copySources,
	gameSections,
	lessonsOfClass,
	visibleLessons,
	type CopySource,
	type GameSection,
	type PlanRow,
} from '@/lib/planTree';
import { watchLibrary, type TeacherLibrary } from '@/lib/teacherLibrary';
import type { RemovalTarget } from '@/lib/removalTargets';
import { resetDeleteState, wasDeleted, withoutDeleted } from './DeleteControl';
import { renderPlanDelete } from './planRowArchive';
import { planIsRemovedOf, planRemovableOf, planTargetOf } from './planRemoval';
import { NotYourLesson } from './NotYourLesson';
import { renderPickList, type SourcesLoad } from './PlanPickList';
import {
	renderArchive,
	renderArchiveAnnouncer,
	renderArchivedStrip,
	resetArchiveState,
	isHeldHere,
	isRestoredHere,
	wasArchivedHere,
} from './ArchiveControl';
import { effectiveClassFilter, renderClassFilter } from './planClassFilter';
import { TeacherBackBar } from './TeacherBackBar';
import { closeClassForm, openClassForm } from './classFormState';
import { ConfirmDialog } from './ConfirmDialog';
import { iconLabel } from './ConsoleIcon';
import { renderCover } from './gameCover';
import { resetLessonActions } from './LessonActions';
import { renderPlanChips } from './PlanCard';
import { isRenaming, renderRenameButton, renderRenameForm, resetPlanRename } from './planRename';
import { planFactsOf } from './planRowFacts';
import {
	isFolded,
	renderGameCard,
	renderSoloLessons,
	renderSoloPrepare,
	renderSoloStart,
} from './planSections';
import {
	configureCreate,
	createIdle,
	onPageEscape,
	picking,
	renderCreate,
	resetCreate,
	startCreate,
} from './HomeCreate';
import { captureException } from '@/lib/sentry';
import { PLANNING_PATH } from './TeacherDoors';

/**
 * The lesson plan screen, `/t/:planId` under `/t/plans` (docs/ia/join-class-lesson-plan.md 5, 7):
 * the plan's cover and name (renamed in place). A plan with one game (teacher-home.md 14, board 5)
 * has "עם איזו כיתה משחקים?" open beside it and the games already played under it; a plan with
 * several shows a card per game, each with its start, its preparation and the lessons played from
 * it. A class filter shows at two or more classes; "+ משחק חדש" is at the end.
 * An old lesson shows here as a plan of its own.
 */

let planId = '';
let library: TeacherLibrary = { plans: [], lessons: [], ready: false };
let plan: ClassPlan | null = null;
let planLoaded = false;
let games: ClassGame[] = [];
let gamesLoaded = false;
let gamesDenied = false;
let stops: Unsubscribe[] = [];
let classFilter = FILTER_ALL;
/** Sources for "questions from another game", loaded when the pick step opens. */
let sources: CopySource[] = [];
let sourcesLoad: SourcesLoad = 'idle';
/** The id of the game being made, kept until it succeeds so a retry reuses it. */
let pendingGameId: string | null = null;
/** The start form was opened with the page (once): her closing it is respected. */
let startOpened = false;

function uid(): string {
	return getUserState().user?.uid ?? '';
}

/** The plan as stored, removed lessons and a removed plan included (a removed plan opens from "הוסרו"). */
function row(): PlanRow | undefined {
	const kept = withoutDeleted(library.plans, library.lessons);

	return buildAllPlanRows(kept.lessons, kept.plans).find((r) => r.planId === planId);
}

const targetOf = (): RemovalTarget | null => planTargetOf(plan, row(), planId);
/** Deleted for good from this screen: the plan, or the old lesson that stood for it. */
const planWasDeleted = (): boolean =>
	wasDeleted({ kind: 'plan', planId }) || wasDeleted({ kind: 'lesson', mainId: planId });
const planIsRemoved = (): boolean => planIsRemovedOf(plan, row(), planId);

/** The plan exists as a doc of this teacher. An old lesson that is only a plan so far has none. */
const hasPlanDoc = (): boolean => plan !== null;

// ---- creating a game --------------------------------------------------------------

function nextOrder(): number {
	return games.reduce((max, g) => Math.max(max, g.order + 1), 0);
}

async function createBlankGame(title: string): Promise<string> {
	const gameId = pendingGameId ?? getRandomUID();
	pendingGameId = gameId;
	await writeGame({
		planId,
		gameId,
		title,
		order: nextOrder(),
		snapshot: emptySnapshot(getLang()),
		ownerUid: uid(),
	});
	pendingGameId = null;

	return gamePathOf(planId, gameId);
}

async function copyGame(sourceId: string, title: string, newId: string): Promise<string> {
	const source = sources.find((s) => s.id === sourceId);
	if (!source) throw new Error('the source is gone');
	if (source.kind === 'lesson' || !source.game) {
		const res = await classSnapshotGame({
			sourceMainId: source.id,
			planId,
			newGameId: newId,
			title,
		});

		return gamePathOf(res.planId, res.gameId);
	}
	await writeGame({
		planId,
		gameId: newId,
		title,
		order: nextOrder(),
		snapshot: cleaned(source.game.snapshot),
		ownerUid: uid(),
	});

	return gamePathOf(planId, newId);
}

function retrySources(): void {
	sourcesLoad = 'idle';
	void loadSources();
}

/** Loads every plan's games once the pick step opens (the list groups them by plan). */
async function loadSources(): Promise<void> {
	if (sourcesLoad === 'loading' || sourcesLoad === 'ready') return;
	sourcesLoad = 'loading';
	m.redraw();
	try {
		const rows = buildPlanRows(library.lessons, library.plans);
		// a plan with no doc of its own yet (an old lesson) can only add that lesson's questions
		const eligible = hasPlanDoc() ? rows : rows.filter((r) => r.planId === planId);
		const byPlan = new Map<string, ClassGame[]>();
		for (const r of eligible) {
			if (r.doc) byPlan.set(r.planId, await loadGames(r.planId, uid()));
		}
		const all = copySources(eligible, byPlan);
		sources = hasPlanDoc() ? all : all.filter((s) => s.kind === 'lesson' && s.id === planId);
		sourcesLoad = 'ready';
	} catch (err) {
		captureException(err, { operation: 'planOverview.loadSources', planId });
		sourcesLoad = 'error';
	} finally {
		m.redraw();
	}
}

// ---- the head ----------------------------------------------------------------------

function renderTools(title: string): m.Children {
	const target = targetOf();

	return m('.plan-overview__tools', [
		plan ? renderRenameButton(plan) : null,
		target && !planIsRemoved()
			? renderArchive(target, title, { allowed: planRemovableOf(plan, row(), planId) })
			: null,
		target && !wasArchivedHere(target) ? renderPlanDelete(target, title, library.lessons) : null,
	]);
}

/** The top of the page: the plan's cover, its name with what can be done to it, and its facts. */
function renderHead(title: string, sections: readonly GameSection[]): m.Vnode {
	const facts = planFactsOf(title, activeGames(games));

	return m('header.plan-head', [
		renderCover(facts?.kind ?? 'classic', 'large'),
		m('.plan-head__body', [
			plan && isRenaming()
				? renderRenameForm(plan)
				: m('.plan-overview__head', [
						m('h1.plan-overview__title', { dir: 'auto' }, title),
						renderTools(title),
					]),
			renderPlanChips(
				facts,
				facts?.totalSeconds ? t('plan.steps.minutes', { n: minutesText(facts.totalSeconds) }) : '',
			),
			sections.length === 1 ? renderSoloPrepare(planId, title, sections[0]) : null,
		]),
	]);
}

// ---- sections ---------------------------------------------------------------------

/** A game removed on this screen: its done line stays (with "Restore") until the teacher leaves. */
function removedHereGames(): ClassGame[] {
	return games.filter(
		(g) =>
			typeof g.removedAt === 'number' &&
			wasArchivedHere({ kind: 'game', planId, gameId: g.gameId }),
	);
}

function renderRemovedGames(): m.Children {
	return removedHereGames().map((g) =>
		m(
			'section.plan-overview__game',
			{ key: `removed-${g.gameId}`, 'data-game-removed': g.gameId },
			[renderArchive({ kind: 'game', planId, gameId: g.gameId }, g.title)],
		),
	);
}

function sourceCount(): number {
	const own = row();

	return activeGames(games).length + (own?.lessons.filter((l) => l.link.legacy).length ?? 0);
}

/**
 * The page of a plan with one game opens on "which class?"; a plan with several opens the form of
 * the game named in `?start=` (the plan's card on "תכנון משחק").
 */
function openStartOnce(sections: readonly GameSection[], folded: boolean): void {
	if (startOpened) return;
	startOpened = true;
	const wanted = m.route.param('start');
	const section = folded ? sections[0] : sections.find((s) => s.gameId === wanted);
	if (section?.game) openClassForm(section.gameId, section.title, planId);
}

export const PlanOverview: m.Component = {
	oninit() {
		setFollowLessonLanguage(false);
		planId = m.route.param('planId') ?? '';
		library = { plans: [], lessons: [], ready: false };
		plan = null;
		planLoaded = false;
		games = [];
		gamesLoaded = false;
		gamesDenied = false;
		classFilter = FILTER_ALL;
		resetPlanRename();
		startOpened = false;
		resetArchiveState();
		resetLessonActions();
		resetDeleteState();
		sources = [];
		sourcesLoad = 'idle';
		pendingGameId = null;
		resetCreate();
		closeClassForm();
		configureCreate({
			mode: 'game',
			sourceCount,
			blankAllowed: hasPlanDoc,
			createNew: createBlankGame,
			createCopy: copyGame,
		});
		const user = uid();
		if (!planId || !user) return;
		stops = [
			watchLibrary(user, (next) => {
				library = next;
				// the plan doc comes from the teacher's own list: a plan that is not theirs (or only an
				// old lesson) is simply not in it, with no denied read to retry
				plan = next.plans.find((p) => p.planId === planId) ?? null;
				planLoaded = next.ready;
				m.redraw();
			}),
			subscribeToGames(
				planId,
				user,
				(list) => {
					games = list;
					gamesLoaded = true;
					m.redraw();
				},
				() => {
					gamesDenied = true;
					gamesLoaded = true;
					m.redraw();
				},
			),
		];
	},

	onremove() {
		for (const stop of stops) stop();
		stops = [];
		closeClassForm();
	},

	view() {
		const loaded = library.ready && planLoaded && gamesLoaded;
		const own = row();
		if (planWasDeleted()) {
			m.route.set('/t');

			return null;
		}
		// not ours: no plan doc and no old lesson standing for it
		if (loaded && ((!plan && !own) || (gamesDenied && !plan))) return m(NotYourLesson);
		const title = plan?.title ?? own?.title ?? '';
		const hereIds = new Set(
			(own?.lessons ?? [])
				.filter((l) => isHeldHere({ kind: 'lesson', mainId: l.id }))
				.map((l) => l.id),
		);
		const lessons = visibleLessons(own?.lessons ?? [], hereIds);
		const removedTarget = planIsRemoved() ? targetOf() : null;
		classFilter = effectiveClassFilter(lessons, classFilter);
		const filtered = lessonsOfClass(lessons, classFilter);
		// a game restored here is listed before its snapshot says so
		const shownGames = games.map((g) => {
			if (!isRestoredHere({ kind: 'game', planId, gameId: g.gameId })) return g;
			const held = { ...g };
			delete held.removedAt;

			return held;
		});
		const sections = gameSections(shownGames, lessons);
		const emptyState = loaded && sections.length === 0 && removedHereGames().length === 0;
		const isPicking = picking();
		const folded = isFolded(sections, removedHereGames().length);
		const filter = (): m.Children =>
			renderClassFilter(lessons, classFilter, (next) => {
				classFilter = next;
			});
		if (isPicking && sourcesLoad === 'idle') void loadSources();
		if (loaded) openStartOnce(sections, folded);

		return m('.teacher-home.plan-overview', { onkeydown: (e: KeyboardEvent) => onPageEscape(e) }, [
			m(TeacherBackBar, { href: PLANNING_PATH, label: t('teacher.nav.planning') }),
			m('main.teacher-home__body', [
				loaded && removedTarget
					? renderArchivedStrip('classPlan.archived', removedTarget, title)
					: null,
				loaded
					? null
					: m('.teacher-home__skeleton', { 'aria-busy': 'true', 'aria-label': t('plan.loading') }),
				loaded && folded
					? m('.plan-overview__solo', { 'data-game': sections[0].gameId }, [
							renderHead(title, sections),
							isPicking ? null : renderSoloStart(planId, title, sections[0]),
							isPicking ? null : renderSoloLessons(sections[0], filtered, filter()),
						])
					: null,
				loaded && !folded ? [renderHead(title, sections), filter()] : null,
				loaded && !isPicking ? renderRemovedGames() : null,
				loaded && !isPicking && !folded
					? sections.map((s) => renderGameCard(planId, title, s, filtered))
					: null,
				loaded && isPicking
					? renderPickList({ sources, load: sourcesLoad, onRetry: retrySources })
					: null,
				loaded && !createIdle(emptyState)
					? renderCreate(emptyState)
					: loaded
						? m(
								'button.btn.btn--tertiary.btn--icon.teacher-home__new',
								{ type: 'button', 'data-action': 'new-game', onclick: () => startCreate() },
								iconLabel('plus', t('game.new')),
							)
						: null,
			]),
			renderArchiveAnnouncer(),
			m(ConfirmDialog),
			m(WizColFooter),
		]);
	},
};
