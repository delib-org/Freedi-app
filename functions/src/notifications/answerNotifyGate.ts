/**
 * Per-question answer notification choices (Trello 6sHeWQgD).
 *
 * A person who published an answer chooses, once per question, whether to hear
 * about (a) replies in the chat on their answers and (b) new answers to the
 * question. The choices live on their subscription to the QUESTION. `false`
 * vetoes that event on every channel; true or absent means no veto, so people
 * who were never asked keep today's behaviour. Master mute, app mute, snooze
 * and frequency are applied elsewhere and still win. The replies choice is
 * applied in `replyAudience`, with the rest of what decides who hears a reply.
 */
import { Statement, StatementSubscription, StatementType } from '@freedi/shared-types';

/** An option added under a question. */
export function isNewAnswer(statement: Statement, parent: Statement): boolean {
	return (
		statement.statementType === StatementType.option &&
		parent.statementType === StatementType.question
	);
}

/** The subscriber turned "new answers" off on this question. "Everything" ignores that choice. */
export function vetoesNewAnswers(
	sub: Pick<StatementSubscription, 'notifyOnNewAnswers' | 'notifyOnAllReplies'> | undefined,
): boolean {
	return sub?.notifyOnNewAnswers === false && sub.notifyOnAllReplies !== true;
}
