import { InferOutput, array, boolean, number, object, optional, record, string } from 'valibot';

/**
 * Needs game: the shapes of the investigation-questions step. Every wire value is a plain string or
 * a number, and every field that holds them elsewhere is optional: a game without the step has none.
 */

/** Where the step comes in the game. Plain strings; absent = before the needs. */
export const QUESTIONS_PLACE = {
	beforeNeeds: 'beforeNeeds',
	beforeProposal: 'beforeProposal',
} as const;
export type QuestionsPlace = (typeof QUESTIONS_PLACE)[keyof typeof QUESTIONS_PLACE];

/** One of the teacher's questions, copied to the game so that a phone reads no other doc. */
export const GuidingQuestionSchema = object({ key: string(), text: string() });
export type GuidingQuestion = InferOutput<typeof GuidingQuestionSchema>;

/** `ClassNeedsGame.guiding`. Any signed-in user reads the game: never a student's question here. */
export const GameGuidingSchema = object({
	questions: array(GuidingQuestionSchema),
	allowOwn: boolean(),
	/** +1 each time the class enters the step: what groups chose on an earlier visit no longer counts. */
	visit: number(),
});
export type GameGuiding = InferOutput<typeof GameGuidingSchema>;

/** What a group chose in one round. With neither `key` nor `own`, the teacher hid what it had. */
export const GroupChoiceSchema = object({
	/** A question of the teacher. */
	key: optional(string()),
	/** A question a member wrote. Who wrote it is only in `classOwnQuestions`. */
	own: optional(object({ id: string(), text: string() })),
	hiddenAt: optional(number()),
});
export type GroupChoice = InferOutput<typeof GroupChoiceSchema>;

/** `ClassTable.guiding`. The members read it, so it says what was chosen and never by whom. */
export const TableGuidingSchema = object({
	visit: number(),
	/** Round (from 0, as a string) -> choice. */
	rounds: record(string(), GroupChoiceSchema),
});
export type TableGuiding = InferOutput<typeof TableGuidingSchema>;

/** `classOwnQuestions/{questionId}`: who wrote a group's own question. Server-written; only lesson admins read it. */
export const ClassOwnQuestionSchema = object({
	questionId: string(),
	mainId: string(),
	uid: string(),
	tableId: string(),
	text: string(),
	visit: number(),
	round: number(),
	sentAt: number(),
	/** The language check could not answer: the teacher is asked to look. */
	uncheckedAt: optional(number()),
	hiddenAt: optional(number()),
});
export type ClassOwnQuestion = InferOutput<typeof ClassOwnQuestionSchema>;
