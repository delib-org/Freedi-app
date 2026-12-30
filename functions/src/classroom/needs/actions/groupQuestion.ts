import type { Firestore } from 'firebase-admin/firestore';
import {
	NEEDS_OWN_QUESTION_MAX_CHARS,
	NEEDS_REFUSAL,
	QUESTION_SOURCE,
	checkOwnQuestionText,
	choicesOf,
	freeQuestionsOf,
	getRandomUID,
	groupGameOf,
	groupQuestionOf,
	guidingRoundOf,
} from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassNeedsResponse,
	ClassTable,
	NeedsRefusal,
} from '@freedi/shared-types';
import { checkLanguage } from '../../../fn_profanityChecker';
import { writeLanguageFlag } from '../../languageFlags';
import { tableRef } from '../../classroomAccess';
import { isLive } from '../engine/live';
import { LANGUAGE_DEADLINE_MS, verdictOf } from '../language';
import type { LanguageCheck } from '../language';
import { changeChoice } from '../questions/groupChoice';
import { assertMember, gameOfMember } from './groupAtWork';
import type { GroupPress } from './groupAtWork';

/** A group's question for the round: the first valid choice of a member is the group's. */

export interface QuestionPress extends GroupPress {
	/** The round the phone showed: a tap that comes late chooses nothing for the next one. */
	round: number;
}

/** Why this group cannot choose now, or null. */
function whyNotChoosing(
	game: ClassNeedsGame,
	table: ClassTable,
	round: number,
): NeedsRefusal | null {
	if (!isLive(game)) return NEEDS_REFUSAL.notLive;
	const place = guidingRoundOf(game);
	if (!place || place.round !== round) return NEEDS_REFUSAL.notNow;
	if (!place.choosing) {
		// 'ownPace': the choice itself started the group's talk, so a second tap finds it taken.
		const choice = choicesOf(game, table)[round];
		const chose = choice?.key !== undefined || choice?.own !== undefined;

		return game.plan.rules.ownPace && chose ? NEEDS_REFUSAL.questionTaken : NEEDS_REFUSAL.notNow;
	}

	return groupQuestionOf(game, table) ? NEEDS_REFUSAL.questionTaken : null;
}

function whyNotOwn(game: ClassNeedsGame, table: ClassTable, round: number): NeedsRefusal | null {
	const refusal = whyNotChoosing(game, table, round);
	if (refusal) return refusal;

	return game.guiding?.allowOwn ? null : NEEDS_REFUSAL.ownQuestionsOff;
}

const answer = ({
	game,
	refusal,
}: {
	game: ClassNeedsGame;
	refusal: NeedsRefusal | null;
}): ClassNeedsResponse => (refusal ? { ok: false, reason: refusal } : { ok: true, seq: game.seq });

/** One of the teacher's questions. Asking again for what the group has succeeds. */
export async function chooseQuestion(
	firestore: Firestore,
	{ mainId, tableId, uid, round, now }: QuestionPress,
	key: string,
): Promise<ClassNeedsResponse> {
	return answer(
		await changeChoice(firestore, { mainId, tableId, now: now() }, (game, table) => {
			assertMember(table, mainId, uid);
			const refusal = whyNotChoosing(game, table, round);
			if (refusal) {
				const isSame =
					refusal === NEEDS_REFUSAL.questionTaken && groupQuestionOf(game, table)?.id === key;

				return { refusal: isSame ? null : refusal };
			}

			return freeQuestionsOf(game, table).some((question) => question.key === key)
				? { choice: { key } }
				: { refusal: NEEDS_REFUSAL.questionUsed };
		}),
	);
}

/** A question a member wrote. It counts once its words were checked: a tap meanwhile comes first. */
export async function askOwnQuestion(
	firestore: Firestore,
	press: QuestionPress,
	rawText: unknown,
	check: LanguageCheck = checkLanguage,
): Promise<ClassNeedsResponse> {
	const { mainId, tableId, uid, round, now } = press;
	const checked = checkOwnQuestionText(rawText);
	if (!checked.ok) {
		const empty = checked.problem === 'empty';

		return { ok: false, reason: empty ? NEEDS_REFUSAL.empty : NEEDS_REFUSAL.tooLong };
	}
	const { text } = checked;
	const seen = await gameOfMember(firestore, press);
	const table = (await tableRef(firestore, tableId).get()).data() as ClassTable;
	const early = whyNotOwn(groupGameOf(seen, table, now()), table, round);
	if (early) return { ok: false, reason: early };

	const verdict = await verdictOf(check, text, LANGUAGE_DEADLINE_MS);
	const sentAt = now();
	if (verdict === 'offensive') {
		await writeLanguageFlag(firestore, {
			mainId,
			uid,
			kind: 'question',
			text,
			maxLength: NEEDS_OWN_QUESTION_MAX_CHARS,
			now: sentAt,
		});

		return { ok: false, reason: NEEDS_REFUSAL.language };
	}
	const questionId = getRandomUID();

	return answer(
		await changeChoice(firestore, { mainId, tableId, now: sentAt }, (game, current) => {
			assertMember(current, mainId, uid);
			const refusal = whyNotOwn(game, current, round);
			if (refusal || !game.guiding) return { refusal: refusal ?? NEEDS_REFUSAL.notNow };

			return {
				choice: { own: { id: questionId, text } },
				own: {
					questionId,
					mainId,
					uid,
					tableId,
					text,
					visit: game.guiding.visit,
					round,
					sentAt,
					...(verdict === 'unchecked' ? { uncheckedAt: sentAt } : {}),
				},
			};
		}),
	);
}

/**
 * The teacher takes a student's question off its group's table. While groups choose, this one
 * chooses again; while they talk, it goes on at once with the question it gets by itself. Only the
 * question she saw: what the group took up meanwhile stays.
 */
export async function hideQuestion(
	firestore: Firestore,
	{ mainId, tableId, now }: { mainId: string; tableId: string; now: number },
	questionId: string,
): Promise<ClassNeedsResponse> {
	return answer(
		await changeChoice(firestore, { mainId, tableId, now }, (game, table) => {
			const question = groupQuestionOf(game, table);
			if (question?.source !== QUESTION_SOURCE.own || question.id !== questionId) {
				return { refusal: NEEDS_REFUSAL.notNow };
			}

			return { choice: { hiddenAt: now }, hides: questionId };
		}),
	);
}
