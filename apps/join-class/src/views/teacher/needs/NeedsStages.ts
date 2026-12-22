import m from 'mithril';
import { MIX_STATUS, NEEDS_PART, WORK_STATUS } from '@freedi/shared-types';
import type { ClassNeed, ClassNeedsGame } from '@freedi/shared-types';
import '@/styles/needs/class-needs.scss';
import { classState } from '@/lib/classroom/classState';
import { rosterStudents } from '@/lib/classroom/consoleHelpers';
import { t } from '@/lib/i18n';
import { partAt } from '@/lib/needs/gameState';
import { watchStageCounts } from '@/lib/needs/stageCounts';
import { rawNeeds, unassignedOf } from '@/lib/needs/rawNeeds';
import { whoWrote } from '@/lib/needs/whoWrote';
import type { WroteView } from '@/lib/needs/whoWrote';
import { NeedSheet, UNASSIGNED } from './NeedSheet';
import { isMoving } from './gameActions';
import { mixAgain, pickNeedsByHand, writeMore } from './needsActions';
import type { StageAttrs } from './stages';

/**
 * Steps 5 and 6 on the stage: how many needs came, the mix, the teacher's look at the class's
 * needs, and the pick. While they write, the names still waited for are shown; a sentence shows
 * only when the teacher opens it, and never with a name.
 */

const count = (): string => String(rawNeeds.all?.length ?? '…');

/** Who the class still waits for, by name. */
function notYet({ total, missing }: WroteView): m.Children {
	if (!total) return null;
	if (missing.length === 0) return m('p.needs-line', t('needs.stage.all_wrote'));

	return m('.needs-waited', { 'data-testid': 'needs-not-yet' }, [
		m('p.needs-line', t('needs.stage.not_yet')),
		m(
			'ul.needs-waited__names',
			missing.map((name) => m('li', { dir: 'auto' }, name)),
		),
	]);
}

/** The writing part of step 5. */
export const WriteStage: m.Component<StageAttrs> = {
	view() {
		const students = classState.rosterLoaded ? rosterStudents(classState.roster) : null;
		const wrote = whoWrote(students, rawNeeds.all ?? []);
		const share = wrote.total === null ? count() : `${wrote.sent}/${wrote.total}`;

		return [
			m('p.needs-question', t('needs.write.prompt')),
			m('p.needs-big', { role: 'status', 'data-testid': 'needs-sent' }, [
				m('bdi.needs-huge', { dir: 'ltr' }, rawNeeds.all ? share : '…'),
				t('needs.stage.sent'),
			]),
			rawNeeds.all ? notYet(wrote) : null,
			m('p.needs-line', t('needs.write.hint')),
		];
	},
};

function needCard(need: ClassNeed, extra?: m.Children): m.Children {
	return [
		m('span.needs-board__number', need.needId.slice(1)),
		m('span.needs-board__text', { dir: 'auto' }, need.text),
		extra,
	];
}

function bigButton(
	labelKey: string,
	testId: string,
	onclick: () => void,
	{ primary = false, disabled = false } = {},
): m.Vnode {
	return m(
		'button.needs-button.needs-choice',
		{
			type: 'button',
			class: primary ? 'needs-button--primary' : '',
			'data-testid': testId,
			disabled: disabled || isMoving(),
			onclick,
		},
		t(labelKey),
	);
}

interface MixingState {
	/** The sentences she ticked, or null while she has not chosen to pick by hand. */
	ticked: Set<string> | null;
}

function byHand(game: ClassNeedsGame, ticked: Set<string>): m.Children {
	const max = game.plan.rules.needsCount;

	return [
		m('.needs-choices', [
			m('p.needs-line', { role: 'status' }, t('needs.mix.ticked', { k: ticked.size, n: max })),
			bigButton(
				'needs.mix.by_hand_done',
				'by-hand-done',
				() => void pickNeedsByHand(game.mainId, [...ticked]),
				{ primary: true, disabled: ticked.size === 0 },
			),
		]),
		m(
			'ul.needs-board',
			(rawNeeds.all ?? []).map(({ id, need }) =>
				m('li', { key: id }, [
					m('label.needs-board__card.needs-board__card--tick', [
						m('input', {
							type: 'checkbox',
							checked: ticked.has(id),
							disabled: !ticked.has(id) && ticked.size >= max,
							onchange: () => void (ticked.delete(id) || ticked.add(id)),
						}),
						m('span.needs-board__text', { dir: 'auto' }, need.text),
						need.uncheckedAt ? m('strong.needs-board__side', t('needs.review.look')) : null,
					]),
				]),
			),
		),
	];
}

/** The mix gave up: the class stands until she chooses one of the ways on. */
function mixFailed(game: ClassNeedsGame, state: MixingState): m.Children {
	const more = (primary: boolean): m.Vnode =>
		bigButton('needs.mix.write_more', 'write-more', () => void writeMore(game.mainId), { primary });
	if (game.mix?.rawCount === 0 && rawNeeds.all?.length === 0) {
		return [m('p.needs-big', { role: 'status' }, t('needs.mix.nobody')), more(true)];
	}
	if (state.ticked) return byHand(game, state.ticked);

	return [
		m('p.needs-big', { role: 'status' }, t('needs.mix.failed')),
		m('.needs-choices', [
			bigButton('needs.mix.again', 'mix-again', () => void mixAgain(game.mainId), {
				primary: true,
			}),
			bigButton('needs.mix.by_hand', 'by-hand', () => (state.ticked = new Set())),
			more(false),
		]),
	];
}

const MixingStage: m.Component<StageAttrs, MixingState> = {
	oninit({ state }) {
		state.ticked = null;
	},
	view({ attrs: { game }, state }) {
		if (game.work?.status === WORK_STATUS.failed) return mixFailed(game, state);
		state.ticked = null;

		return m('.needs-mixing', { role: 'status', 'data-testid': 'needs-mixing' }, [
			m('p.needs-big', t('needs.mix.running')),
			m('p.needs-line', t('needs.mix.from', { n: count() })),
		]);
	},
};

interface ReviewState {
	openId: string | null;
}

/** T6: the teacher reads the needs before the class does anything with them. */
const ReviewStage: m.Component<StageAttrs, ReviewState> = {
	oninit({ state }) {
		state.openId = null;
	},
	view({ attrs: { game }, state }) {
		const alone = unassignedOf(game).length;
		const open = (id: string): void => void (state.openId = id);

		return [
			m('p.needs-line', t('needs.review.lead')),
			m('ul.needs-board', { 'data-testid': 'needs-review' }, [
				game.needs.map((need) =>
					m(
						'li',
						{ key: need.needId },
						m(
							'button.needs-board__card',
							{ type: 'button', 'data-testid': 'need-card', onclick: () => open(need.needId) },
							needCard(
								need,
								m('span.needs-board__side', [
									need.uncheckedAt ? m('strong', t('needs.review.look')) : null,
									t('needs.review.from', { n: need.sourceCount }),
								]),
							),
						),
					),
				),
			]),
			alone > 0
				? m(
						'button.needs-button',
						{ type: 'button', 'data-testid': 'needs-unassigned', onclick: () => open(UNASSIGNED) },
						`${t('needs.review.unassigned')}: ${alone}`,
					)
				: null,
			game.mix?.status === MIX_STATUS.manual ? m('p.needs-line', t('needs.review.manual')) : null,
			m(NeedSheet, { game, openId: state.openId, onClose: () => (state.openId = null) }),
		];
	},
};

interface PickState {
	stop: () => void;
}

/** The needs while each student picks on their own phone. */
const PickStage: m.Component<StageAttrs, PickState> = {
	oninit({ attrs, state }) {
		state.stop = watchStageCounts(attrs.game.mainId);
	},
	onremove({ state }) {
		state.stop();
	},
	view({ attrs: { game } }) {
		const points = game.plan.rules.pickPoints;

		return [
			m(
				'ul.needs-board',
				{ 'data-testid': 'needs-board' },
				game.needs.map((need) =>
					m('li', { key: need.needId }, m('.needs-board__card', needCard(need))),
				),
			),
			m('p.needs-line', t('needs.stage.points', { a: points[0], b: points[1], c: points[2] })),
		];
	},
};

export const NeedsPickStage: m.Component<StageAttrs> = {
	view({ attrs }) {
		const part = partAt(attrs.game)?.key;
		if (part === NEEDS_PART.pick) return m(PickStage, attrs);

		return part === NEEDS_PART.review ? m(ReviewStage, attrs) : m(MixingStage, attrs);
	},
};
