import m from 'mithril';
import { NEEDS_STEP_KEY, usesRating } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassOwnQuestion, GameGroup } from '@freedi/shared-types';
import '@/styles/needs/class-needs.scss';
import '@/styles/needs/class-results.scss';
import { classState } from '@/lib/classroom/classState';
import { rosterStudents } from '@/lib/classroom/consoleHelpers';
import { flagState } from '@/lib/classroom/languageFlags';
import { t } from '@/lib/i18n';
import { consensusOf, scoreText } from '@/lib/needs/consensusView';
import { stepAt } from '@/lib/needs/gameState';
import { groupName } from '@/lib/needs/groups';
import { proposalOf } from '@/lib/needs/groupProposals';
import { sentText } from '@/lib/needs/proposalView';
import { ownQuestions } from '@/lib/needs/ownQuestions';
import { rawNeeds, sentencesOf } from '@/lib/needs/rawNeeds';
import { stageCounts, watchStageCounts } from '@/lib/needs/stageCounts';
import { membersLine } from './groupMembers';
import { hideButton } from './GroupSheet';
import { hideQuestionButton, ownQuestionOf } from './groupQuestion';
import { ratingsLine, stateLabel } from './proposalFacts';
import { TextsPeople } from './textsPeople';

/**
 * "What they wrote" (`?view=texts`): every sentence with who wrote it, under the class need it
 * joined, and what the language check refused. For the teacher only, so it is not on the stage.
 */

interface Line {
	key: string;
	uid: string;
	text: string;
}

function section(title: string, lines: readonly Line[], names: Map<string, string>): m.Children {
	if (lines.length === 0) return null;

	return m('section.needs-texts__need', [
		m('h2.needs-texts__heading', { dir: 'auto' }, title),
		m(
			'ul.needs-texts__lines',
			lines.map(({ key, uid, text }) =>
				m('li', { key }, [
					m('strong', m('bdi', names.get(uid) || t('table.unnamed'))),
					m('span', m('bdi', text)),
				]),
			),
		),
	]);
}

/** In a game that rates: the state, how many ratings, and from the results on the score. */
function facts(game: ClassNeedsGame, tableId: string): m.Children {
	if (!usesRating(game.plan)) return null;
	const ratings = ratingsLine(game, tableId);
	const result = consensusOf(game.results)?.proposals.find((one) => one.tableId === tableId);
	// A signed number keeps its sign in front, in a line that runs right to left too.
	const score = result?.ranked
		? [`${t('needs.results.score')} `, m('bdi', { dir: 'ltr' }, scoreText(result.score ?? 0))]
		: null;
	const parts = [stateLabel(tableId), ratings, score].filter(Boolean);

	return m(
		'span.needs-texts__facts',
		{ 'data-testid': 'texts-facts' },
		parts.flatMap((part, i) => (i === 0 ? [part] : [' · ', part])),
	);
}

/** While the class rates, the proposal that lags is on top; otherwise by table. */
function inOrder(game: ClassNeedsGame, groups: readonly GameGroup[]): GameGroup[] {
	const byTable = stageCounts.rating?.ratingsByTable;
	if (stepAt(game)?.key !== NEEDS_STEP_KEY.rate || !byTable) return [...groups];
	const ratingsOf = ({ tableId }: GameGroup): number => byTable[tableId] ?? Infinity;

	return [...groups].sort((a, b) => ratingsOf(a) - ratingsOf(b));
}

/** Each group's proposal as it was sent; the teacher may take one out of the game. */
function proposals(game: ClassNeedsGame): m.Children {
	const sent = inOrder(
		game,
		game.groups.filter(({ tableId }) => proposalOf(tableId)?.sent),
	);
	if (sent.length === 0) return null;

	return m('section.needs-texts__need', { 'data-testid': 'texts-proposals' }, [
		m('h2.needs-texts__heading', t('needs.texts.proposals')),
		m(
			'ul.needs-texts__lines',
			sent.map((group) => {
				const proposal = proposalOf(group.tableId);

				return m('li', { key: group.tableId }, [
					m('strong', [groupName(group.nameIndex), membersLine(group)]),
					m('span.needs-texts__proposal', [
						m('bdi', sentText(proposal)),
						facts(game, group.tableId),
						proposal?.uncheckedAt ? m('strong', t('needs.review.look')) : null,
						hideButton(game, group),
					]),
				]);
			}),
		),
	]);
}

/** The button is there only while the question is on a group's table. */
function questionLine(
	game: ClassNeedsGame,
	{ questionId, tableId, uid, text, uncheckedAt, hiddenAt }: ClassOwnQuestion,
	names: Map<string, string>,
): m.Vnode {
	const table = classState.tables.find((other) => other.tableId === tableId);
	const isOnTable = table !== undefined && ownQuestionOf(game, table) === questionId;

	return m('li', { key: questionId }, [
		m('strong', m('bdi', names.get(uid) || t('table.unnamed'))),
		m('span.needs-texts__proposal', [
			m('bdi', text),
			uncheckedAt ? m('strong', t('needs.review.look')) : null,
			hiddenAt ? m('strong', t('needs.stage.hidden')) : null,
			isOnTable ? hideQuestionButton(game, table) : null,
		]),
	]);
}

function questions(game: ClassNeedsGame, names: Map<string, string>): m.Children {
	const all = ownQuestions.all ?? [];
	if (all.length === 0) return null;

	return m(
		'section.needs-texts__need.needs-texts__need--questions',
		{ 'data-testid': 'texts-questions' },
		[
			m('h2.needs-texts__heading', t('needs.texts.questions')),
			m(
				'ul.needs-texts__lines',
				all.map((question) => questionLine(game, question, names)),
			),
		],
	);
}

/** What the language check may refuse in this game, by the kind of the flag. */
const REFUSED_KINDS: readonly string[] = ['need', 'proposal', 'question'];

interface TextsState {
	stop: () => void;
}

export const NeedsTexts: m.Component<{ game: ClassNeedsGame }, TextsState> = {
	oninit({ attrs: { game }, state }) {
		// The stage is not on screen here, so this page asks for the ratings' numbers itself.
		state.stop = usesRating(game.plan) ? watchStageCounts(game.mainId) : () => undefined;
	},
	onremove({ state }) {
		state.stop();
	},
	view({ attrs: { game } }) {
		const names = new Map(rosterStudents(classState.roster).map(({ uid, name }) => [uid, name]));
		const linesOf = (needId: string | null): Line[] =>
			sentencesOf(game, needId).map(({ id, need }) => ({
				key: id,
				uid: need.uid,
				text: need.text,
			}));
		const refused = flagState.flags
			.filter(({ kind }) => REFUSED_KINDS.includes(kind))
			.map(({ flagId, uid, text }) => ({ key: flagId, uid, text }));
		const empty =
			rawNeeds.all?.length === 0 && refused.length === 0 && (ownQuestions.all ?? []).length === 0;

		return m('main.needs-texts', { 'data-testid': 'needs-texts' }, [
			m('header.needs-texts__header', [
				m('h1.needs-texts__title', t('console.texts')),
				m('span.needs-texts__private', t('needs.texts.private')),
				m(
					m.route.Link,
					{
						href: `/t/${game.mainId}`,
						class: 'needs-button needs-button--primary',
						'data-testid': 'texts-back',
					},
					t('needs.texts.back'),
				),
			]),
			m('p.needs-line', t('needs.texts.warning')),
			m(TextsPeople, { game }),
			rawNeeds.all === null ? m('p.needs-line', { role: 'status' }, t('plan.loading')) : null,
			empty ? m('p.needs-line', t('needs.texts.none')) : null,
			questions(game, names),
			proposals(game),
			game.needs.map(({ needId, text }) =>
				section(`${needId.slice(1)}. ${text}`, linesOf(needId), names),
			),
			section(
				t(game.needs.length > 0 ? 'needs.review.unassigned' : 'step.needs'),
				linesOf(null),
				names,
			),
			section(t('needs.texts.refused'), refused, names),
		]);
	},
};
