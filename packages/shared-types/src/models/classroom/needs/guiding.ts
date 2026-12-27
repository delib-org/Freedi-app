import type { ClassTable } from '../classroomModel';
import type { ClassGameSnapshot } from '../classPlanModel';
import { NEEDS_PART, NEEDS_STEP_KEY } from './gamePlan';
import type { GuidingQuestion, GroupChoice, TableGuiding } from './groupQuestion';
import { QUESTIONS_PLACE } from './groupQuestion';
import type { QuestionsPlace } from './groupQuestion';
import type { ClassNeedsGame } from './needsGameModel';

/**
 * Needs game: the investigation-questions step. In each round a group chooses one question and then
 * talks about it. What a group talks about when nobody chose is worked out here, by one rule, on
 * every phone and on the server alike: it needs no write when the speaking opens.
 */

export const MAX_QUESTION_ROUNDS = 3;

type Settings = ClassGameSnapshot['settings'];

/** Rounds the teacher planned; 0 (also absent or unreadable) = the game has no such step. */
export function questionRoundsOf({ questionRounds }: Settings): number {
	return typeof questionRounds === 'number' && Number.isFinite(questionRounds)
		? Math.min(MAX_QUESTION_ROUNDS, Math.max(0, Math.round(questionRounds)))
		: 0;
}

export function questionsPlaceOf({ questionsPlace }: Settings): QuestionsPlace {
	return questionsPlace === QUESTIONS_PLACE.beforeProposal
		? QUESTIONS_PLACE.beforeProposal
		: QUESTIONS_PLACE.beforeNeeds;
}

/** The teacher's questions a group may choose from, in the teacher's order. Never the question to solve. */
export function guidingQuestionsOf({
	questions,
}: Pick<ClassGameSnapshot, 'questions'>): GuidingQuestion[] {
	return questions
		.filter(({ classRole, text }) => classRole !== 'challenge' && text.trim() !== '')
		.sort((a, b) => a.order - b.order)
		.map(({ key, text }) => ({ key, text: text.trim() }));
}

type GamePosition = Pick<ClassNeedsGame, 'plan' | 'stepIndex' | 'partIndex'>;
type GuidingGame = GamePosition & Pick<ClassNeedsGame, 'guiding' | 'question'>;
type GuidingTable = Pick<ClassTable, 'guiding'>;

export interface GuidingRound {
	/** From 0. */
	round: number;
	max: number;
	/** Groups choose now; else they talk. */
	choosing: boolean;
}

/** Which round the class is in, or null at every other step. The part keys repeat: only the place tells. */
export function guidingRoundOf({ plan, stepIndex, partIndex }: GamePosition): GuidingRound | null {
	const step = plan.steps[stepIndex];
	if (step?.type !== NEEDS_STEP_KEY.guiding) return null;
	const isAsk = ({ key }: { key: string }): boolean => key === NEEDS_PART.ask;

	return {
		round: Math.max(0, step.parts.slice(0, partIndex + 1).filter(isAsk).length - 1),
		max: step.parts.filter(isAsk).length,
		choosing: step.parts[partIndex]?.key === NEEDS_PART.ask,
	};
}

/** What the group chose on this visit of the class to the step. */
export function choicesOf(
	{ guiding }: Pick<ClassNeedsGame, 'guiding'>,
	table: GuidingTable | undefined,
): TableGuiding['rounds'] {
	return guiding && table?.guiding?.visit === guiding.visit ? table.guiding.rounds : {};
}

const isChosen = (choice: GroupChoice | undefined): choice is GroupChoice =>
	choice?.key !== undefined || choice?.own !== undefined;

/** The teacher's questions the group has not had before `round`, those it got for want of a choice included. */
function freeBefore(
	game: Pick<ClassNeedsGame, 'guiding'>,
	table: GuidingTable | undefined,
	round: number,
): GuidingQuestion[] {
	const choices = choicesOf(game, table);
	let free = game.guiding?.questions ?? [];
	for (let n = 0; n < round; n++) {
		const choice = choices[n];
		const had = isChosen(choice) ? choice.key : free[0]?.key;
		free = free.filter(({ key }) => key !== had);
	}

	return free;
}

/** The teacher's questions the group may choose in this round. */
export function freeQuestionsOf(
	game: GuidingGame,
	table: GuidingTable | undefined,
): GuidingQuestion[] {
	return freeBefore(game, table, guidingRoundOf(game)?.round ?? 0);
}

/** Where a group's question comes from; `main` = the question to solve, when no other is left. */
export const QUESTION_SOURCE = { teacher: 'teacher', own: 'own', main: 'main' } as const;

export interface GroupQuestion {
	source: (typeof QUESTION_SOURCE)[keyof typeof QUESTION_SOURCE];
	text: string;
	/** The question's key, or the own question's id. */
	id?: string;
	/** Nobody chose it. */
	auto: boolean;
}

/** The teacher hid what the group had chosen in this round, and it has not chosen again. */
export function isQuestionHidden(game: GuidingGame, table: GuidingTable | undefined): boolean {
	const now = guidingRoundOf(game);
	const choice = now ? choicesOf(game, table)[now.round] : undefined;

	return choice?.hiddenAt !== undefined && !isChosen(choice);
}

/** The question on the group's table, or null while it still chooses. */
export function groupQuestionOf(
	game: GuidingGame,
	table: GuidingTable | undefined,
): GroupQuestion | null {
	const now = guidingRoundOf(game);
	if (!now) return null;
	const choice = choicesOf(game, table)[now.round];
	if (choice?.own) {
		return {
			source: QUESTION_SOURCE.own,
			text: choice.own.text,
			id: choice.own.id,
			auto: false,
		};
	}
	const chosen = game.guiding?.questions.find(({ key }) => key === choice?.key);
	if (chosen) {
		return { source: QUESTION_SOURCE.teacher, text: chosen.text, id: chosen.key, auto: false };
	}
	if (now.choosing) return null;
	const first = freeBefore(game, table, now.round)[0];

	return first
		? { source: QUESTION_SOURCE.teacher, text: first.text, id: first.key, auto: true }
		: { source: QUESTION_SOURCE.main, text: game.question, auto: true };
}
