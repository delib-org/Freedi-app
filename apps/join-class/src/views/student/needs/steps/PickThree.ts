import m from 'mithril';
import type { ClassNeedChoice, ClassRawNeed } from '@freedi/shared-types';
import { t } from '@/lib/i18n';
import { isPickOpen, picksOf, saveMyPicks } from '@/lib/needs/choiceStore';
import { createLatestSaver } from '@/lib/needs/latestSaver';
import type { LatestSaver, SaveStatus } from '@/lib/needs/latestSaver';
import { myNeedId, myPicks, watchMyChoice, watchMyNeed } from '@/lib/needs/myDocs';
import type { Mine } from '@/lib/needs/myDocs';
import { createUnsentAnswer } from '@/lib/needs/unsentAnswer';
import { NeedsFrame } from '../NeedsFrame';
import { PickList, pickHint } from '../pickList';
import type { NeedsStepAttrs } from '../stepScreen';

/**
 * The pick of step 6 (S6b): the three needs that matter most to this student, in order. Every
 * change saves by itself; "OK" saves at once. Open to change until the time ends.
 */

const SAVE_PAUSE_MS = 400;

const unsent = createUnsentAnswer<string[]>('joinClass.unsentPicks');

interface PickState {
	/** What the student picked on this screen, or null while it shows what is saved. */
	ranked: string[] | null;
	status: SaveStatus;
	saver: LatestSaver<string[]>;
	choice: Mine<ClassNeedChoice>;
	need: Mine<ClassRawNeed>;
}

const doneLine = (key: string): m.Vnode =>
	m('p.needs-done', { role: 'status', 'data-testid': 'needs-pick-state' }, t(key));

function action(state: PickState, isFull: boolean): m.Children {
	if (state.status === 'retrying') return doneLine('needs.side.retrying');
	const saved = state.ranked === null || state.status === 'saved';
	if (isFull && saved) return doneLine('needs.pick.done');

	return m(
		'button.btn.btn--primary',
		{
			type: 'button',
			'data-testid': 'pick-confirm',
			disabled: !isFull || state.status === 'saving',
			onclick: () => state.saver.flush(),
		},
		t(state.status === 'saving' ? 'side.saving' : 'side.confirm'),
	);
}

export const PickThree: m.Component<NeedsStepAttrs, PickState> = {
	oninit({ attrs: { game }, state }) {
		Object.assign(state, {
			ranked: null,
			status: 'idle',
			choice: watchMyChoice(game.mainId),
			need: watchMyNeed(game.mainId),
			saver: createLatestSaver<string[]>({
				save: async (ranked) => {
					await saveMyPicks(game, ranked);
					unsent.drop(game.mainId, game.needsVersion, ranked);
				},
				pauseMs: SAVE_PAUSE_MS,
				onStatus: (status) => {
					state.status = status;
					m.redraw();
				},
			}),
		});
		const kept = unsent.read(game.mainId, game.needsVersion);
		if (kept && isPickOpen(game)) {
			state.ranked = kept;
			state.saver.change(kept);
		}
	},
	onremove({ state }) {
		state.saver.close();
		state.choice.stop();
		state.need.stop();
	},
	view({ attrs: { game }, state }) {
		const max = picksOf(game);
		const ranked = state.ranked ?? myPicks(state.choice.value, game);

		return m(NeedsFrame, { game, action: action(state, ranked.length === max) }, [
			m('p.needs-lead', t('needs.pick.lead', { n: max })),
			m(PickList, {
				needs: game.needs,
				ranked,
				max,
				mineId: myNeedId(state.need.value, game),
				// Before the saved picks are read, a tap would replace them.
				disabled: !isPickOpen(game) || state.choice.value === undefined,
				onChange: (next) => {
					state.ranked = next;
					unsent.keep(game.mainId, game.needsVersion, next);
					state.saver.change(next);
				},
			}),
			m('p.needs-pick__hint', { role: 'status' }, pickHint(ranked.length, max, game.needs.length)),
		]);
	},
};
