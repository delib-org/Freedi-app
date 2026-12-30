import m from 'mithril';
import { DEFAULT_READ_SECONDS, rateBatchOf, ratingRoundOf } from '@freedi/shared-types';
import type {
	ClassGroupProposal,
	ClassNeedChoice,
	ClassNeedsGame,
	ClassProposalRatings,
	RatingCard,
} from '@freedi/shared-types';
import '@/styles/needs/rate.scss';
import { everyChange } from '@/components/needs/tick';
import { classState } from '@/lib/classroom/classState';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { classNeedsRateSet, classNeedsStudent } from '@/lib/needs/api';
import { clockView } from '@/lib/needs/clockView';
import { needsStore } from '@/lib/needs/gameListeners';
import { partAt } from '@/lib/needs/gameState';
import { myPicks, watchGroupProposal, watchMyChoice, watchMyRatings } from '@/lib/needs/myDocs';
import type { Mine } from '@/lib/needs/myDocs';
import { isOutOfRating } from '@/lib/needs/proposalNotes';
import { newVersionWaits, teacherChecks } from '@/lib/needs/teacherCheck';
import { createCommentSaver } from '@/lib/needs/commentSaver';
import type { CommentSaver } from '@/lib/needs/commentSaver';
import { createRatingSaver } from '@/lib/needs/ratingSaver';
import type { RatingSaver } from '@/lib/needs/ratingSaver';
import {
	marksMissing,
	missingChoices,
	ratedKeys,
	ratingHand,
	ratingLine,
	readyAt,
} from '@/lib/needs/ratingView';
import type { RatingHand } from '@/lib/needs/ratingView';
import { captureException } from '@/lib/sentry';
import { NeedsFrame } from '../NeedsFrame';
import { RATE_IMPROVE_RATE, partMarker } from '../partMarker';
import { rateCard } from '../rateCard';
import type { NeedsStepAttrs } from '../stepScreen';

/**
 * The rating parts of step 8 (S8): one growing list of proposals, without names. A face on
 * each; in the first part also which need the proposal misses. What has a face folds away when
 * more proposals come, and can be opened to change it. The server hands out every set.
 */

const MS_PER_SECOND = 1_000;
const ASK_AGAIN_MS = 3_000;
/** After the server said "too soon" the faces of that card rest this long. */
const HOLD_MS = 1_500;

interface RateState {
	mine: Mine<ClassProposalRatings>;
	choice: Mine<ClassNeedChoice>;
	/** The proposal of this student's own group, to say when it is not in the rating. */
	ours: Mine<ClassGroupProposal> | null;
	saver: RatingSaver;
	comments: CommentSaver;
	/** The cards that had a face when the list last changed: a card never jumps under a finger. */
	folded: Set<string>;
	listKey: string;
	/** The card whose missing-need picker is open. */
	pickerKey: string | null;
	/** A set was asked for and is on its way. */
	asking: boolean;
	/** The part this phone already asked a first set for. */
	askedFor: string;
	askTimer: ReturnType<typeof setTimeout> | undefined;
	closed: boolean;
	stopTicking: () => void;
}

const facesOf = (state: RateState): Record<string, number> => ({
	...(state.mine.value?.ratings ?? {}),
	...state.saver.faces,
});

const missingOf = (state: RateState): Record<string, string> => ({
	...(state.mine.value?.missing ?? {}),
	...state.saver.missing,
});

const isOver = (game: ClassNeedsGame): boolean =>
	clockView(game.clock, serverNow()).mode === 'over';

const readMsOf = (game: ClassNeedsGame): number =>
	(game.plan.rules.readSeconds ?? DEFAULT_READ_SECONDS) * MS_PER_SECOND;

/** How long the faces of this card still wait, in ms; 0 when they answer. */
function waitOf(state: RateState, game: ClassNeedsGame, card: RatingCard): number {
	const cards = state.mine.value?.cards ?? [];
	const read = readyAt(card, cards, facesOf(state), game) - serverNow();
	const held = (state.saver.held[card.key] ?? 0) - Date.now();

	return Math.max(0, read, held);
}

/** Asks the server for a set, again and again while the network is gone. */
async function askSet(state: RateState, mainId: string): Promise<void> {
	clearTimeout(state.askTimer);
	if (state.closed) return;
	const retried = state.asking;
	state.asking = true;
	try {
		await classNeedsRateSet(mainId);
		state.asking = false;
	} catch (error) {
		if (!retried) captureException(error, { operation: 'needs.rateSet', mainId });
		state.askTimer = setTimeout(() => void askSet(state, mainId), ASK_AGAIN_MS);
	}
	m.redraw();
}

/** A phone that holds nothing of this round asks once: it came late, or the hand-out missed it. */
function askFirstSet(state: RateState, game: ClassNeedsGame, hand: RatingHand): void {
	const part = `${game.stepIndex}:${game.partIndex}:${game.enteredAt ?? 0}`;
	if (state.askedFor === part || isOver(game)) return;
	state.askedFor = part;
	const holdsRound = (state.mine.value?.cards ?? []).some(
		({ round }) => round === ratingRoundOf(game),
	);
	if (hand.allRated && !holdsRound) void askSet(state, game.mainId);
}

function refold(state: RateState, cards: readonly RatingCard[]): void {
	const listKey = cards.map(({ key }) => key).join(',');
	if (listKey === state.listKey) return;
	state.listKey = listKey;
	state.folded = ratedKeys(cards, facesOf(state));
}

function cardOf(state: RateState, game: ClassNeedsGame, card: RatingCard, first: boolean): m.Vnode {
	const faces = facesOf(state);
	const face = faces[card.key];
	const over = isOver(game);
	const wait = waitOf(state, game, card);
	const picks = myPicks(state.choice.value, game);
	const open = state.pickerKey === card.key;

	return rateCard({
		card,
		face,
		over,
		reading: wait > 0,
		readShare: first ? 1 - Math.min(1, wait / readMsOf(game)) : null,
		improved: card.improved === true && face === undefined,
		onRate: (value) => state.saver.rate(card.key, value),
		missing:
			marksMissing(game) && !over
				? {
						picked: missingOf(state)[card.key],
						open,
						choices: missingChoices(game.needs, picks),
						onToggle: () => void (state.pickerKey = open ? null : card.key),
						onPick: (needId) => {
							state.saver.mark(card.key, needId);
							state.pickerKey = null;
						},
					}
				: undefined,
		comment:
			marksMissing(game) && teacherChecks(game) && !over
				? {
						saved: state.mine.value?.comments?.[card.key],
						draft: state.comments.drafts[card.key],
						onType: (text) => state.comments.type(card.key, text),
						onSend: () => void state.comments.send(card.key),
					}
				: undefined,
	});
}

/** "What matters to me": my three needs, in my order, to rate by. */
function myNeeds(state: RateState, game: ClassNeedsGame): m.Children {
	const picks = myPicks(state.choice.value, game);
	const needs = picks.flatMap((id) => game.needs.find(({ needId }) => needId === id) ?? []);
	if (needs.length === 0) return null;

	return m('details.needs-mine', { open: true, 'data-testid': 'rate-my-needs' }, [
		m('summary.needs-mine__title', t('needs.rate.my_needs')),
		m(
			'ol.needs-mine__needs',
			needs.map(({ needId, text }) => m('li', { key: needId, dir: 'auto' }, text)),
		),
	]);
}

function moreButton(state: RateState, game: ClassNeedsGame, left: number): m.Vnode {
	const n = Math.min(left, rateBatchOf(game.plan.rules));

	return m(
		'button.btn.btn--primary',
		{
			type: 'button',
			'data-testid': 'rate-more',
			disabled: state.asking,
			onclick: () => void askSet(state, game.mainId),
		},
		n === 1 ? t('needs.rate.more_one') : t('needs.rate.more', { n }),
	);
}

function footer(state: RateState, game: ClassNeedsGame, hand: RatingHand): m.Children {
	const over = isOver(game);
	const line = ratingLine(hand, {
		round: ratingRoundOf(game),
		over,
		retrying: state.saver.retrying,
	});

	return [
		line.more && !over ? moreButton(state, game, line.more) : null,
		m('p.needs-done', { role: 'status', 'data-testid': 'rate-state' }, t(line.key, line.params)),
	];
}

function dealing(game: ClassNeedsGame): m.Children {
	return m(NeedsFrame, { game }, [
		partMarker(partAt(game)?.key, RATE_IMPROVE_RATE),
		m(
			'.needs-card',
			{ role: 'status', 'data-testid': 'rate-wait' },
			m('p.needs-card__title', t('needs.compare.dealing')),
		),
	]);
}

function oursOut(state: RateState, game: ClassNeedsGame): m.Children {
	const ours = state.ours?.value;
	if (ours === undefined) return null;
	if (newVersionWaits(ours, game)) {
		return m('p.needs-panel', { 'data-testid': 'rate-new-waits' }, t('needs.check.old_stays'));
	}
	if (!isOutOfRating(ours, teacherChecks(game))) return null;

	return m('p.needs-panel', { 'data-testid': 'rate-ours-out' }, t('needs.rate.ours_out'));
}

function foldedList(state: RateState, game: ClassNeedsGame, hand: RatingHand): m.Children {
	if (hand.folded.length === 0) return null;

	return m('details.needs-rated', { 'data-testid': 'rate-folded' }, [
		m('summary.needs-rated__title', t('rate.rated_group', { n: hand.folded.length })),
		m(
			'ul.needs-rate-list',
			hand.folded.map((card) => cardOf(state, game, card, false)),
		),
	]);
}

export const RateList: m.Component<NeedsStepAttrs, RateState> = {
	oninit({ attrs: { game }, state }) {
		const tableId = classState.table?.tableId;
		Object.assign(state, {
			mine: watchMyRatings(game.mainId),
			choice: watchMyChoice(game.mainId),
			ours: tableId ? watchGroupProposal(tableId) : null,
			folded: new Set<string>(),
			listKey: '',
			pickerKey: null,
			asking: false,
			askedFor: '',
			closed: false,
			comments: createCommentSaver({
				mainId: game.mainId,
				call: classNeedsStudent,
				onChange: m.redraw,
				onError: (error) =>
					captureException(error, { operation: 'needs.comment', mainId: game.mainId }),
			}),
			saver: createRatingSaver({
				mainId: game.mainId,
				call: classNeedsStudent,
				holdMs: HOLD_MS,
				onChange: m.redraw,
				onError: (error) =>
					captureException(error, { operation: 'needs.rate', mainId: game.mainId }),
			}),
		});
	},
	oncreate({ state }) {
		// The faces wake up, and the list closes, with time alone.
		state.stopTicking = everyChange(() => {
			const { game } = needsStore;
			const cards = state.mine.value?.cards ?? [];
			if (!game) return '';
			const faces = facesOf(state);
			const waits = cards
				.filter(({ key }) => !(key in faces))
				.map((card) => Math.ceil(waitOf(state, game, card) / 250));

			return `${isOver(game)}:${waits.join(',')}`;
		}, m.redraw);
	},
	onremove({ state }) {
		state.closed = true;
		clearTimeout(state.askTimer);
		state.stopTicking();
		state.saver.close();
		state.comments.close();
		state.mine.stop();
		state.choice.stop();
		state.ours?.stop();
	},
	view({ attrs: { game }, state }) {
		const doc = state.mine.value;
		if (doc === undefined) return dealing(game);
		const cards = doc?.cards ?? [];
		refold(state, cards);
		const hand = ratingHand(
			{ cards, left: doc?.left ?? 0 },
			facesOf(state),
			state.folded,
			ratingRoundOf(game),
		);
		askFirstSet(state, game, hand);
		if (cards.length === 0 && state.asking) return dealing(game);
		const firstOpen = hand.open.find(({ key }) => !(key in facesOf(state)));

		const instruction = t('needs.rate.lead');

		return m(NeedsFrame, { game, instruction, action: footer(state, game, hand) }, [
			partMarker(partAt(game)?.key, RATE_IMPROVE_RATE),
			oursOut(state, game),
			myNeeds(state, game),
			cards.length > 0
				? m('p.needs-lead', { 'data-testid': 'rate-lead' }, t('needs.rate.question'))
				: null,
			m(
				'ul.needs-rate-list',
				{ 'data-testid': 'rate-list' },
				hand.open.map((card) => cardOf(state, game, card, card === firstOpen)),
			),
			foldedList(state, game, hand),
		]);
	},
};
