import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import {
	LATE_NEEDS_MS,
	NEEDS_PART,
	NEEDS_RAW_NEED_MAX_CHARS,
	NEEDS_REFUSAL,
	NEEDS_STATE,
	checkRawNeedText,
} from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassNeedsResponse,
	ClassRawNeed,
	StatementSubscription,
} from '@freedi/shared-types';
import { checkLanguage } from '../../../fn_profanityChecker';
import { subscriptionRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { isActiveStudent } from '../../studentName';
import { writeLanguageFlag } from '../../languageFlags';
import { needsGameRef } from '../engine/gameRef';
import { isLive } from '../engine/live';
import { partAt } from '../engine/partAt';
import { LANGUAGE_DEADLINE_MS, verdictOf } from '../language';
import type { LanguageCheck } from '../language';
import { rawNeedRef } from '../rawNeeds/rawNeedStore';
import { needsSourceOf } from '../seams/resolve';

/** One student's need: checked, then kept in place of the one they sent before. */

/** A draft that comes after the end is stored this long before the mix reads the sentences. */
const STORE_MS = 500;

/**
 * How long the language check of a sentence may take, or null when none is taken now. After the
 * writing a phone still sends its draft, until the mix reads: the check has only what is left.
 */
function checkTimeOf(game: ClassNeedsGame, now: number): number | null {
	if (!needsSourceOf(game).takesRawNeeds) return null;
	const { step, part } = partAt(game);
	if (step.type === 'needsInput') return LANGUAGE_DEADLINE_MS;
	if (part.key !== NEEDS_PART.mixing || game.needsState !== NEEDS_STATE.none) return null;
	const left = (game.enteredAt ?? 0) + LATE_NEEDS_MS - STORE_MS - now;

	return left > 0 ? left : null;
}

export async function sendNeed(
	firestore: Firestore,
	{ mainId, uid, now }: { mainId: string; uid: string; now: () => number },
	rawText: unknown,
	check: LanguageCheck = checkLanguage,
): Promise<ClassNeedsResponse> {
	const text = checkRawNeedText(rawText);
	if (!text.ok) {
		const empty = text.problem === 'empty';

		return { ok: false, reason: empty ? NEEDS_REFUSAL.empty : NEEDS_REFUSAL.tooLong };
	}
	const [gameSnap, subSnap] = await Promise.all([
		needsGameRef(firestore, mainId).get(),
		subscriptionRef(firestore, mainId, uid).get(),
	]);
	const game = gameSnap.data() as ClassNeedsGame | undefined;
	const sub = subSnap.data() as StatementSubscription | undefined;
	if (!game) throw new ClassroomError('not-found', 'Game not found');
	if (!sub || !isActiveStudent(sub)) {
		throw new ClassroomError('permission-denied', 'Join the lesson first');
	}
	if (!isLive(game)) return { ok: false, reason: NEEDS_REFUSAL.notLive };
	const checkMs = checkTimeOf(game, now());
	if (checkMs === null) return { ok: false, reason: NEEDS_REFUSAL.notNow };

	const verdict = await verdictOf(check, text.text, checkMs);
	const sentAt = now();
	if (verdict === 'offensive') {
		await writeLanguageFlag(firestore, {
			mainId,
			uid,
			kind: 'need',
			text: text.text,
			maxLength: NEEDS_RAW_NEED_MAX_CHARS,
			now: sentAt,
		});

		return { ok: false, reason: NEEDS_REFUSAL.language };
	}
	const need: Omit<ClassRawNeed, 'uncheckedAt'> = {
		mainId,
		uid,
		tableId: sub.tableId ?? '',
		text: text.text,
		sentAt,
	};
	// Merged: a sentence rewritten after the mix stays with the class need it joined.
	await rawNeedRef(firestore, mainId, uid).set(
		{ ...need, uncheckedAt: verdict === 'unchecked' ? sentAt : FieldValue.delete() },
		{ merge: true },
	);

	return { ok: true, seq: game.seq };
}
