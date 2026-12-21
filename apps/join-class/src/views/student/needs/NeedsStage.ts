import m from 'mithril';
import type { Statement } from '@freedi/shared-types';
import { finishEntry, markEntryStage } from '@/lib/entryTrace';
import { t } from '@/lib/i18n';
import { needsStore, watchNeedsGame } from '@/lib/needs/gameListeners';
import { stepAt } from '@/lib/needs/gameState';
import { markPhoneReady } from '@/lib/needs/readiness';
import { loadNeedsWords } from '@/lib/needs/words';
import { setStudentOffStage } from '@/lib/studentStage';
import { NeedsFrame } from './NeedsFrame';
import { fetchStepScreen, isGameLoaded, prefetchGame } from './prefetch';
import { screenOf } from './registry';

/**
 * A student's whole screen for a needs game: one chunk, opened by StudentStage in place of the
 * classic steps. It follows `classNeedsGames/{mainId}` and draws the step the class is at; a
 * reload or a late arrival lands on the same step with the same time left.
 */

export interface NeedsStageAttrs {
	main: Statement;
}

/** Asks for the words and the game doc at once; `onWords` says the screen can be drawn. Returns the stop. */
export function openNeedsGame(mainId: string, onWords: () => void): () => void {
	const stopGame = watchNeedsGame(mainId, 'student', () => markEntryStage('gameRead'));
	const onNetwork = (): void => m.redraw();
	window.addEventListener('online', onNetwork);
	window.addEventListener('offline', onNetwork);

	void loadNeedsWords().then(onWords);

	return () => {
		stopGame();
		window.removeEventListener('online', onNetwork);
		window.removeEventListener('offline', onNetwork);
	};
}

async function prepare(mainId: string): Promise<void> {
	if (await prefetchGame()) await markPhoneReady(mainId);
}

function endEntryWhenDrawn(): void {
	if (needsStore.game) finishEntry();
}

interface NeedsStageState {
	onOnline: () => void;
}

export const NeedsStage: m.Component<NeedsStageAttrs, NeedsStageState> = {
	oninit({ attrs, state }) {
		const { statementId } = attrs.main;
		void prepare(statementId);
		// A phone that gave up while it had no network goes on where it stopped.
		state.onOnline = () => {
			if (!isGameLoaded()) void prepare(statementId);
		};
		window.addEventListener('online', state.onOnline);
	},
	onremove({ state }) {
		window.removeEventListener('online', state.onOnline);
	},
	oncreate: endEntryWhenDrawn,
	onupdate: endEntryWhenDrawn,
	view({ attrs }) {
		const { game } = needsStore;
		const step = game ? stepAt(game) : null;
		setStudentOffStage(step ? `needs:${step.key}` : 'loading');
		const screen = step ? screenOf(step.type) : null;
		if (step && !screen) fetchStepScreen(step.type);
		if (!game || !step || !screen) {
			return m(NeedsFrame, { game }, m('p.needs-loading', { role: 'status' }, t('needs.loading')));
		}

		return m(screen, { key: step.key, main: attrs.main, game });
	},
};
