import { CLASS_GAME_KIND, CLASS_NEEDS_GAMES_COLLECTION } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { db, doc } from '../firebase';
import type { Unsubscribe } from '../firebase';
import type { ClassLessonEntry } from '../joinSubscriptions';
import { CLASS_LISTENER_KINDS, resilientOnSnapshot } from '../resilientListeners';

/**
 * Where the class stands in each needs game that is still played. The lesson itself does not know
 * it: a needs game keeps its step in its own document, so without this the teacher's home would
 * say "not started" about a game in its fifth step.
 */
export interface GamePlaces {
	/** Watch the needs games among these lessons that have not ended, and no others. */
	follow: (lessons: readonly ClassLessonEntry[]) => void;
	/** The same lessons, each needs game with its real step. */
	placed: (lessons: ClassLessonEntry[]) => ClassLessonEntry[];
	stop: () => void;
}

interface Place {
	stepIndex: number;
	stepCount: number;
}

const isPlayed = (lesson: ClassLessonEntry): boolean =>
	lesson.gameKind === CLASS_GAME_KIND.needs &&
	lesson.status !== 'ended' &&
	lesson.removedAt === undefined;

export function createGamePlaces(onChange: () => void): GamePlaces {
	const places = new Map<string, Place>();
	const stops = new Map<string, Unsubscribe>();

	const watch = (mainId: string): Unsubscribe =>
		resilientOnSnapshot(
			CLASS_LISTENER_KINDS.needsGame,
			doc(db, CLASS_NEEDS_GAMES_COLLECTION, mainId),
			(snap) => {
				if (!snap.exists()) return;
				const { stepIndex, plan } = snap.data() as ClassNeedsGame;
				const known = places.get(mainId);
				const stepCount = plan.steps.length;
				// the document also changes with every clock and group: only a new step matters here
				if (known?.stepIndex === stepIndex && known.stepCount === stepCount) return;
				places.set(mainId, { stepIndex, stepCount });
				onChange();
			},
		);

	return {
		follow(lessons) {
			const wanted = new Set(lessons.filter(isPlayed).map((lesson) => lesson.id));
			for (const [id, stop] of stops) {
				if (wanted.has(id)) continue;
				stop();
				stops.delete(id);
			}
			for (const id of wanted) {
				if (!stops.has(id)) stops.set(id, watch(id));
			}
		},
		placed: (lessons) =>
			lessons.map((lesson) => {
				const place = places.get(lesson.id);

				return place ? { ...lesson, ...place } : lesson;
			}),
		stop() {
			for (const stop of stops.values()) stop();
			stops.clear();
		},
	};
}
