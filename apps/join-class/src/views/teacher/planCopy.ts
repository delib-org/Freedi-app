import m from 'mithril';
import type { ClassGame } from '@freedi/shared-types';
import { getRandomUID } from '@freedi/shared-types';
import { loadGames, writeGame } from '@/lib/classPlans';
import { classSnapshotGame } from '@/lib/classroom/api';
import { cleaned, emptySnapshot } from '@/lib/classroom/gameSnapshotEdit';
import { getLang } from '@/lib/i18n';
import { gamePathOf } from '@/lib/lessonLinks';
import { buildPlanRows, copySources, type CopySource } from '@/lib/planTree';
import { captureException } from '@/lib/sentry';
import type { TeacherLibrary } from '@/lib/teacherLibrary';
import { getUserState } from '@/lib/user';
import type { SourcesLoad } from './PlanPickList';

/**
 * Making one more activity of a plan: blank, or with the questions of another activity (or of an
 * old game). Both resolve to the new activity's editor.
 */

let sources: CopySource[] = [];
let load: SourcesLoad = 'idle';
/** The id of the activity being made, kept until it succeeds so a retry reuses it. */
let pendingId: string | null = null;

export function resetPlanCopy(): void {
	sources = [];
	load = 'idle';
	pendingId = null;
}

export const copySourcesShown = (): { sources: readonly CopySource[]; load: SourcesLoad } => ({
	sources,
	load,
});

function uid(): string {
	return getUserState().user?.uid ?? '';
}

function nextOrder(games: readonly ClassGame[]): number {
	return games.reduce((max, g) => Math.max(max, g.order + 1), 0);
}

export async function createBlankActivity(
	planId: string,
	title: string,
	games: readonly ClassGame[],
): Promise<string> {
	const gameId = pendingId ?? getRandomUID();
	pendingId = gameId;
	await writeGame({
		planId,
		gameId,
		title,
		order: nextOrder(games),
		snapshot: emptySnapshot(getLang()),
		ownerUid: uid(),
	});
	pendingId = null;

	return gamePathOf(planId, gameId);
}

export async function createCopiedActivity(
	planId: string,
	copy: { sourceId: string; title: string; newId: string },
	games: readonly ClassGame[],
): Promise<string> {
	const { sourceId, title, newId } = copy;
	const source = sources.find((s) => s.id === sourceId);
	if (!source) throw new Error('the source is gone');
	if (source.kind === 'lesson' || !source.game) {
		const made = await classSnapshotGame({
			sourceMainId: source.id,
			planId,
			newGameId: newId,
			title,
		});

		return gamePathOf(made.planId, made.gameId);
	}
	await writeGame({
		planId,
		gameId: newId,
		title,
		order: nextOrder(games),
		snapshot: cleaned(source.game.snapshot),
		ownerUid: uid(),
	});

	return gamePathOf(planId, newId);
}

/** Reads the activities of every plan, once, when the list of sources opens. */
export async function loadCopySources(library: TeacherLibrary): Promise<void> {
	if (load === 'loading' || load === 'ready') return;
	load = 'loading';
	m.redraw();
	try {
		const rows = buildPlanRows(library.lessons, library.plans);
		const byPlan = new Map<string, ClassGame[]>();
		for (const row of rows) {
			if (row.doc) byPlan.set(row.planId, await loadGames(row.planId, uid()));
		}
		sources = copySources(rows, byPlan);
		load = 'ready';
	} catch (err) {
		captureException(err, { operation: 'planCopy.loadCopySources' });
		load = 'error';
	} finally {
		m.redraw();
	}
}
