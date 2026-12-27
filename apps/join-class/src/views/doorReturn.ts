import m from 'mithril';
import { isClassHome } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import { db, doc, getDoc } from '@/lib/firebase';
import { t } from '@/lib/i18n';
import { forgetGame, lastGame } from '@/lib/lastGame';
import type { LastGame } from '@/lib/lastGame';
import { lessonStatusOfMain } from '@/lib/lessonCore';
import { captureException } from '@/lib/sentry';
import { getUserState, waitForAuthReady } from '@/lib/user';

/** "Back to your game" on the front door, while the last game of this phone is still on. */

/** `unknown`: the game could not be read (no network); it is not called over. */
type GameNow = 'live' | 'over' | 'unknown';

interface ReturnState {
	game: LastGame | null;
	/** The student pressed and the game had ended meanwhile. */
	over: boolean;
	checking: boolean;
}

function isOver(main: Statement | null): boolean {
	return (
		!main?.statementSettings?.lessonPlan ||
		isClassHome(main) ||
		typeof main.statementSettings.lessonRemovedAt === 'number' ||
		lessonStatusOfMain(main) === 'ended'
	);
}

async function readGame(mainId: string): Promise<GameNow> {
	try {
		const snap = await getDoc(doc(db, 'statements', mainId));

		return isOver(snap.exists() ? (snap.data() as Statement) : null) ? 'over' : 'live';
	} catch (error) {
		// A game this student may no longer read is gone for them.
		if ((error as { code?: unknown } | null)?.code === 'permission-denied') return 'over';
		captureException(error, { operation: 'doorReturn.readGame', mainId });

		return 'unknown';
	}
}

/** Offers the remembered game once it is seen to be on. A phone with no sign-in has none. */
async function offer(state: ReturnState): Promise<void> {
	const last = lastGame();
	if (!last) return;
	await waitForAuthReady();
	if (!getUserState().user) return;
	if ((await readGame(last.mainId)) === 'over') forgetGame();
	else state.game = last;
	m.redraw();
}

async function goBack(state: ReturnState, game: LastGame): Promise<void> {
	if (state.checking) return;
	state.checking = true;
	const now = await readGame(game.mainId);
	state.checking = false;
	if (now === 'over') {
		forgetGame();
		state.game = null;
		state.over = true;
		m.redraw();

		return;
	}
	m.route.set(`/m/${game.mainId}`);
}

export const ReturnToGame: m.Component<Record<string, never>, ReturnState> = {
	oninit({ state }) {
		Object.assign(state, { game: null, over: false, checking: false });
		void offer(state);
	},

	view({ state }) {
		const { game, over } = state;
		if (over) return m('p.front-door__over', { role: 'status' }, t('front.back.over'));
		if (!game) return null;

		return m(
			'button.btn.btn--primary.front-door__return',
			{
				type: 'button',
				'data-testid': 'back-to-game',
				disabled: state.checking,
				onclick: () => void goBack(state, game),
			},
			[
				m('span.front-door__return-label', t('front.back')),
				game.title ? m('span.front-door__return-title', { dir: 'auto' }, game.title) : null,
			],
		);
	},
};
