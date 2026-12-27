import m from 'mithril';
import { textToModerate } from '@freedi/shared-types';
import type {
	ClassComparison,
	ClassNeed,
	ClassNeedsGame,
	DealtProposal,
} from '@freedi/shared-types';
import '@/styles/needs/compare.scss';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { clockView } from '@/lib/needs/clockView';
import {
	isAllPlaced,
	isCompareOpen,
	letterOf,
	placedOf,
	savePlacements,
} from '@/lib/needs/comparison';
import type { Placements } from '@/lib/needs/comparison';
import { hasFailedWork } from '@/lib/needs/gameState';
import { createLatestSaver } from '@/lib/needs/latestSaver';
import type { LatestSaver, SaveStatus } from '@/lib/needs/latestSaver';
import { watchMyComparison } from '@/lib/needs/myDocs';
import type { Mine } from '@/lib/needs/myDocs';
import { createUnsentAnswer } from '@/lib/needs/unsentAnswer';
import { startPlaceDrag } from '@/lib/needs/placeDrag';
import { NeedsFrame } from '../NeedsFrame';
import { needNumber } from '../pickList';
import type { NeedsStepAttrs } from '../stepScreen';

/**
 * Step 8 (S8): the student puts under each of their needs the proposal that answers it best.
 * By dragging a proposal's letter, or by a tap on the proposal and then on the need. Nobody
 * is told which group wrote what.
 */

const SAVE_PAUSE_MS = 300;
/** The class places and this phone has no set: it listens again after each of these, then stops. */
export const ASK_AGAIN_MS: readonly number[] = [4_000, 8_000, 16_000];

const unsent = createUnsentAnswer<Placements>('joinClass.unsentPlacements');

interface CompareState {
	/** What the student placed on this screen, or null while it shows what is saved. */
	placements: Placements | null;
	/** The proposal they tapped, waiting for a need. */
	heldKey: string | null;
	/** The need under a dragging finger. */
	overNeed: string | null;
	status: SaveStatus;
	mine: Mine<ClassComparison>;
	saver: LatestSaver<Placements>;
	stopDrag: () => void;
	/** How often this phone asked again for its set, and the wait that runs now. */
	asks: number;
	askTimer: ReturnType<typeof setTimeout> | null;
	/** What this phone had not managed to save before has been taken up. */
	restored: boolean;
}

/** Sends again what did not reach the server before this screen was reloaded. */
function restore(state: CompareState, set: ClassComparison): void {
	if (state.restored) return;
	state.restored = true;
	const kept = unsent.read(set.mainId, set.needsVersion);
	if (!kept) return;
	state.placements = kept;
	state.saver.change(kept);
}

/** This student's set, once it is dealt for the needs the class has now. */
function setOf({ mine }: CompareState, game: ClassNeedsGame): ClassComparison | null {
	return isCompareOpen(game) && mine.value?.needsVersion === game.needsVersion ? mine.value : null;
}

function stopAsking(state: CompareState): void {
	if (state.askTimer !== null) clearTimeout(state.askTimer);
	state.askTimer = null;
}

/**
 * The safety net of a listener that went quiet: a phone that still shows "handing out" some
 * seconds after the placing began opens a new one.
 */
function askForSet(state: CompareState, game: ClassNeedsGame): void {
	const isPlacing = isCompareOpen(game);
	if (!isPlacing || setOf(state, game) || hasFailedWork(game)) {
		stopAsking(state);
		if (!isPlacing) state.asks = 0;

		return;
	}
	if (state.askTimer !== null || state.asks >= ASK_AGAIN_MS.length) return;
	state.askTimer = setTimeout(() => {
		state.askTimer = null;
		state.asks += 1;
		state.mine.stop();
		state.mine = watchMyComparison(game.mainId);
		m.redraw();
	}, ASK_AGAIN_MS[state.asks]);
}

function placedNow(state: CompareState, set: ClassComparison): Placements {
	return placedOf(set, state.placements ?? set.placements);
}

function place(state: CompareState, set: ClassComparison, needId: string, key: string): void {
	state.placements = { ...placedNow(state, set), [needId]: key };
	unsent.keep(set.mainId, set.needsVersion, state.placements);
	state.saver.change(state.placements);
}

function offer(
	state: CompareState,
	set: ClassComparison,
	{ key, body }: DealtProposal,
	index: number,
	open: boolean,
): m.Vnode {
	const letter = letterOf(index);
	const held = state.heldKey === key;
	const hold = (): void => void (state.heldKey = held ? null : key);
	const drag = (event: PointerEvent): void => {
		state.stopDrag();
		state.stopDrag = startPlaceDrag(event, event.currentTarget as HTMLElement, {
			letter,
			onOver: (needId) => {
				state.overNeed = needId;
				m.redraw();
			},
			onDrop: (needId) => {
				state.heldKey = null;
				place(state, set, needId, key);
				m.redraw();
			},
			onTap: () => {
				hold();
				m.redraw();
			},
		});
	};

	return m('li.needs-offer', { key, class: held ? 'needs-offer--held' : '' }, [
		// For fingers and mice; the button beside it does the same by a tap or a key.
		m(
			'span.needs-offer__grip',
			{
				'aria-hidden': 'true',
				'data-testid': 'offer-grip',
				onpointerdown: open ? drag : undefined,
			},
			m('span.needs-offer__letter', letter),
		),
		m(
			'button.needs-offer__text',
			{
				type: 'button',
				'aria-pressed': String(held),
				'aria-label': `${t('needs.compare.offer', { letter })}: ${textToModerate(body)}`,
				'data-testid': 'offer',
				disabled: !open,
				onclick: hold,
			},
			m('span', { dir: 'auto' }, textToModerate(body)),
		),
	]);
}

function slot(
	state: CompareState,
	set: ClassComparison,
	need: ClassNeed,
	placed: Placements,
	open: boolean,
): m.Vnode {
	const letterFor = (key: string | null): string | null => {
		const index = set.dealt.findIndex((one) => one.key === key);

		return index < 0 ? null : letterOf(index);
	};
	const inside = letterFor(placed[need.needId] ?? null);
	const held = letterFor(state.heldKey);
	const words = inside
		? t('needs.compare.placed', { letter: inside })
		: t(held ? 'needs.compare.put' : 'needs.compare.empty', { letter: held ?? '' });

	return m(
		'li',
		{ key: need.needId },
		m(
			'button.needs-slot',
			{
				type: 'button',
				class: [
					inside ? 'needs-slot--full' : '',
					state.overNeed === need.needId ? 'needs-slot--over' : '',
					held ? 'needs-slot--waits' : '',
				].join(' '),
				'data-need': need.needId,
				'data-testid': 'need-slot',
				disabled: !open,
				onclick: () => {
					// A held proposal may have been hidden by the teacher meanwhile.
					if (state.heldKey && held) place(state, set, need.needId, state.heldKey);
				},
			},
			[
				m('span.needs-slot__number', { 'aria-hidden': 'true' }, needNumber(need.needId)),
				m('span.needs-slot__need', { dir: 'auto' }, need.text),
				m('span.needs-slot__inside', words),
			],
		),
	);
}

function footer(
	state: CompareState,
	set: ClassComparison,
	placed: Placements,
	over: boolean,
): m.Vnode {
	const left = set.rows.filter((needId) => !(needId in placed)).length;
	const line = (): string => {
		if (state.status === 'retrying') return t('needs.side.retrying');
		if (isAllPlaced(set, placed)) return t(over ? 'needs.compare.done' : 'needs.compare.done_open');

		return over ? t('needs.clock.over') : t('needs.compare.left', { n: left });
	};

	return m('p.needs-done', { role: 'status', 'data-testid': 'compare-state' }, line());
}

/** Nothing to place: the server deals, or there are too few proposals in the class. */
function waiting(game: ClassNeedsGame): m.Children {
	return m(
		NeedsFrame,
		{ game },
		m(
			'.needs-card',
			{ role: 'status', 'data-testid': 'compare-wait' },
			m(
				'p.needs-card__title',
				t(hasFailedWork(game) ? 'needs.compare.too_few' : 'needs.compare.dealing'),
			),
		),
	);
}

export const Compare: m.Component<NeedsStepAttrs, CompareState> = {
	oninit({ attrs: { game }, state }) {
		Object.assign(state, {
			placements: null,
			heldKey: null,
			overNeed: null,
			restored: false,
			status: 'idle',
			mine: watchMyComparison(game.mainId),
			stopDrag: () => undefined,
			asks: 0,
			askTimer: null,
			saver: createLatestSaver<Placements>({
				save: async (placements) => {
					if (!state.mine.value) throw new Error('The dealt set is not here yet');
					await savePlacements(state.mine.value, placements);
					unsent.drop(state.mine.value.mainId, state.mine.value.needsVersion, placements);
				},
				pauseMs: SAVE_PAUSE_MS,
				onStatus: (status) => {
					state.status = status;
					m.redraw();
				},
			}),
		});
	},
	onremove({ state }) {
		stopAsking(state);
		state.stopDrag();
		state.saver.close();
		state.mine.stop();
	},
	view({ attrs: { game }, state }) {
		askForSet(state, game);
		const set = setOf(state, game);
		if (!set) return waiting(game);
		const over = clockView(game.clock, serverNow()).mode === 'over';
		if (!over) restore(state, set);
		const placed = placedNow(state, set);
		const rows = set.rows.flatMap((id) => game.needs.find(({ needId }) => needId === id) ?? []);

		return m(NeedsFrame, { game, action: footer(state, set, placed, over) }, [
			m('p.needs-lead', t('needs.compare.lead')),
			m(
				'ul.needs-offers',
				set.dealt.map((one, index) => offer(state, set, one, index, !over)),
			),
			m(
				'ul.needs-slots',
				rows.map((need) => slot(state, set, need, placed, !over)),
			),
		]);
	},
};
