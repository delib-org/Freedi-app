import m from 'mithril';
import {
	NEEDS_OWN_QUESTION_MAX_CHARS,
	NEEDS_PART,
	NEEDS_REFUSAL,
	QUESTION_SOURCE,
	checkOwnQuestionText,
	flattenWhitespace,
	freeQuestionsOf,
	groupQuestionOf,
	guidingRoundOf,
	isQuestionHidden,
} from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassTable,
	GroupQuestion,
	GuidingQuestion,
} from '@freedi/shared-types';
import '@/styles/needs/questions.scss';
import '@/styles/needs/write.scss';
import { classState } from '@/lib/classroom/classState';
import { serverNow } from '@/lib/classroom/serverClock';
import { t } from '@/lib/i18n';
import { clockView } from '@/lib/needs/clockView';
import {
	askOwnQuestion,
	chooseQuestion,
	keepQuestionDraft,
	readQuestionDraft,
} from '@/lib/needs/groupChoice';
import type { ChoiceKey } from '@/lib/needs/groupChoice';
import { createTextSender } from '@/lib/needs/textSender';
import type { TextSender } from '@/lib/needs/textSender';
import { captureException } from '@/lib/sentry';
import { NeedsFrame } from '../NeedsFrame';
import { CHOOSE_THEN_TALK, partMarker } from '../partMarker';
import { questionCard, roundLine } from '../questionCard';
import type { NeedsStepAttrs } from '../stepScreen';

/**
 * One student chooses the group's question with one tap, or writes one if the teacher allows it.
 * The first choice the server takes counts, and every phone of the group moves to it.
 */

/** A finger that was on the way to the screen before must not choose for the group. */
const TAP_GUARD_MS = 600;

const LABEL_ID = 'needs-own-question-label';

interface ChooseState {
	mainId: string;
	round: number;
	openedAt: number;
	/** The teacher's question this student tapped last. */
	tapped: string | null;
	sending: boolean;
	failed: boolean;
	/** The student writes instead of choosing. */
	writing: boolean;
	/** Typed on this screen: a draft of the round before does not count as trying. */
	typed: boolean;
	text: string;
	sender: TextSender;
}

const placeOf = ({ mainId, round }: ChooseState): ChoiceKey => ({
	mainId,
	round,
	tableId: classState.table?.tableId ?? '',
});

async function tap(state: ChooseState, key: string): Promise<void> {
	if (state.sending || Date.now() - state.openedAt < TAP_GUARD_MS) return;
	Object.assign(state, { tapped: key, sending: true, failed: false });
	try {
		const answer = await chooseQuestion(placeOf(state), key);
		// Someone was faster: the group's question is on its way to this phone.
		state.failed = !answer.ok && answer.reason !== NEEDS_REFUSAL.questionTaken;
	} catch (error) {
		captureException(error, { operation: 'needs.chooseQuestion', mainId: state.mainId });
		state.failed = true;
	}
	state.sending = false;
	m.redraw();
}

/** This student tapped or typed, and the group got another question. */
function wasOvertaken(state: ChooseState, chosen: GroupQuestion): boolean {
	const typed = state.typed ? flattenWhitespace(state.text) : '';
	if (chosen.source === QUESTION_SOURCE.own) {
		return chosen.text !== typed && (typed !== '' || state.tapped !== null);
	}

	return typed !== '' || (state.tapped !== null && state.tapped !== chosen.id);
}

function questionRow(state: ChooseState, { key, text }: GuidingQuestion, over: boolean): m.Vnode {
	const isTapped = state.sending && state.tapped === key;

	return m(
		'li',
		{ key },
		m(
			'button.needs-choice',
			{
				type: 'button',
				class: isTapped ? 'needs-choice--on' : '',
				'data-testid': 'question-choice',
				disabled: over || state.sending,
				onclick: () => void tap(state, key),
			},
			m('span', { dir: 'auto' }, text),
		),
	);
}

function questionList(
	state: ChooseState,
	game: ClassNeedsGame,
	free: readonly GuidingQuestion[],
	over: boolean,
): m.Children {
	return [
		m('p.needs-lead', t('needs.questions.lead')),
		m(
			'ul.needs-choices',
			free.map((question) => questionRow(state, question, over)),
		),
		game.guiding?.allowOwn
			? m(
					'button.needs-choice.needs-choice--own',
					{
						type: 'button',
						'data-testid': 'question-own',
						disabled: over || state.sending,
						onclick: () => (state.writing = true),
					},
					`+ ${t('question.add_own')}`,
				)
			: null,
	];
}

function ownProblem({ sender }: ChooseState): m.Children {
	if (sender.status !== 'refused' && sender.status !== 'failed') return null;
	const key = sender.status === 'refused' ? 'needs.questions.refused' : 'turn.action_failed';

	return m('p.needs-write__problem', { role: 'alert' }, t(key));
}

function ownField(state: ChooseState, hasList: boolean, over: boolean): m.Children {
	return [
		m('section.needs-write', [
			m('label.needs-write__prompt', { id: LABEL_ID, for: 'needs-own-question' }, [
				t('question.add_placeholder'),
			]),
			m('textarea.needs-write__area', {
				id: 'needs-own-question',
				dir: 'auto',
				rows: 3,
				maxlength: NEEDS_OWN_QUESTION_MAX_CHARS,
				'data-testid': 'question-text',
				value: state.text,
				readOnly: over ? true : undefined,
				// Only when the student asked for the field: a keyboard nobody asked for hides the screen.
				oncreate: ({ dom }: m.VnodeDOM) => {
					if (hasList) (dom as HTMLElement).focus();
				},
				oninput: (event: Event) => {
					state.text = (event.target as HTMLTextAreaElement).value;
					state.typed = true;
					state.sender.changed();
					keepQuestionDraft(state.mainId, state.text);
				},
			}),
			ownProblem(state),
		]),
		hasList
			? m(
					'button.btn.btn--tertiary.needs-choices__back',
					{
						type: 'button',
						'data-testid': 'question-list',
						onclick: () => {
							state.writing = false;
							state.openedAt = Date.now();
						},
					},
					t('question.teacher_list'),
				)
			: null,
	];
}

function sendButton(state: ChooseState): m.Children {
	const { status } = state.sender;
	if (status === 'retrying') {
		return m('p.needs-done', { role: 'status' }, t('needs.write.retrying'));
	}

	return m(
		'button.btn.btn--primary',
		{
			type: 'button',
			'data-testid': 'question-send',
			disabled: status === 'sending' || !checkOwnQuestionText(state.text).ok,
			onclick: () => {
				state.typed = true;
				void state.sender.send();
			},
		},
		t(status === 'sending' ? 'needs.write.sending' : 'needs.write.send'),
	);
}

/** The group has its question: nothing to press until the speaking starts. */
function chosenScreen(
	game: ClassNeedsGame,
	table: ClassTable,
	state: ChooseState,
	chosen: GroupQuestion,
): m.Children {
	return m(NeedsFrame, { game }, [
		partMarker(NEEDS_PART.ask, CHOOSE_THEN_TALK),
		wasOvertaken(state, chosen)
			? m(
					'p.needs-asked__taken',
					{ role: 'status', 'data-testid': 'question-taken' },
					t('needs.questions.taken'),
				)
			: null,
		questionCard(game, table),
		m('p.needs-done', t('needs.questions.think')),
	]);
}

function choosingScreen(game: ClassNeedsGame, table: ClassTable, state: ChooseState): m.Children {
	const free = freeQuestionsOf(game, table);
	const hasList = free.length > 0;
	const writes = Boolean(game.guiding?.allowOwn) && (state.writing || !hasList);
	const over = clockView(game.clock, serverNow()).mode === 'over';
	const usedUp = !hasList && (game.guiding?.questions.length ?? 0) > 0;
	const writingTitle = usedUp ? 'turn.questions_used' : 'question.add_own';
	const round = roundLine(game);

	return m(
		NeedsFrame,
		{
			game,
			instruction: t(writes ? writingTitle : 'turn.instr_pick'),
			action: writes && !over ? sendButton(state) : undefined,
		},
		[
			partMarker(NEEDS_PART.ask, CHOOSE_THEN_TALK),
			round ? m('p.needs-choices__round', round) : null,
			isQuestionHidden(game, table)
				? m('p.needs-asked__taken', { role: 'status' }, t('needs.questions.replaced'))
				: null,
			writes ? ownField(state, hasList, over) : questionList(state, game, free, over),
			state.failed && !writes
				? m('p.needs-choices__problem', { role: 'alert' }, t('turn.action_failed'))
				: null,
		],
	);
}

export const ChooseQuestion: m.Component<NeedsStepAttrs, ChooseState> = {
	oninit({ attrs, state }) {
		const mainId = attrs.main.statementId;
		Object.assign(state, {
			mainId,
			round: guidingRoundOf(attrs.game)?.round ?? 0,
			openedAt: Date.now(),
			tapped: null,
			sending: false,
			failed: false,
			writing: false,
			typed: false,
			text: readQuestionDraft(mainId) ?? '',
			sender: createTextSender({
				textOf: () => state.text,
				send: (text) => askOwnQuestion(placeOf(state), text),
				operation: 'needs.askOwnQuestion',
				mainId,
			}),
		});
	},
	onremove({ state }) {
		state.sender.close();
	},
	view({ attrs: { game }, state }) {
		const { table } = classState;
		if (!table) {
			return m(
				NeedsFrame,
				{ game },
				m('.needs-card', m('p.needs-card__title', t('needs.loading'))),
			);
		}
		const chosen = groupQuestionOf(game, table);
		if (!chosen) return choosingScreen(game, table, state);
		// A text still on its way to a group that has its question is not sent again.
		if (state.sender.status === 'retrying') state.sender.changed();

		return chosenScreen(game, table, state, chosen);
	},
};
