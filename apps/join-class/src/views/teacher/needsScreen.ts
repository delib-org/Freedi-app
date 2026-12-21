import m from 'mithril';
import type { Statement } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';
import type { GameScreenAttrs } from './needs/GameScreen';

/** The needs game's screen for the console route: a chunk of its own, with its words. */

let screen: m.ComponentTypes<GameScreenAttrs> | null = null;
let state: 'idle' | 'loading' | 'failed' = 'idle';

function load(): void {
	state = 'loading';
	Promise.all([import('./needs/GameScreen'), import('@/lib/needs/words')])
		.then(async ([chunk, words]) => {
			await words.loadNeedsWords();
			screen = chunk.GameScreen;
			state = 'idle';
		})
		.catch((error: unknown) => {
			state = 'failed';
			captureException(error, { operation: 'needs.loadGameScreen' });
		})
		.finally(() => m.redraw());
}

export function needsGameScreen(main: Statement, sheetN?: number): m.Children {
	if (screen) return m(screen, { main, sheetN });
	if (state === 'idle') load();
	if (state === 'failed') {
		return m('p.plan__load-error', { role: 'alert' }, [
			t('plan.error.load'),
			' ',
			m('button.btn.btn--secondary', { type: 'button', onclick: load }, t('console.retry')),
		]);
	}

	return m('.plan__skeleton', { 'aria-busy': 'true', 'aria-label': t('plan.loading') });
}
