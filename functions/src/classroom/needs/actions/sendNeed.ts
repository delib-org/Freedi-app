import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import {
	LATE_NEEDS_MS,
	NEED_ADVICE_MAX,
	NEEDS_PART,
	NEEDS_RAW_NEED_MAX_CHARS,
	NEEDS_REFUSAL,
	NEEDS_STATE,
	NOT_A_NEED,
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
import { blockedBy, checkBoth, defaultGate, isOffensive } from '../gate';
import type { Checked } from '../gate';
import type { TextGate } from '../ai/textGate';
import { LANGUAGE_DEADLINE_MS } from '../language';
import type { LanguageCheck } from '../language';
import { teacherChecks } from '../proposals/teacherCheck';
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

/** The seat is read again with the write: a return during the language check leaves no orphan. */
async function keepNeed(
	firestore: Firestore,
	sentence: { mainId: string; uid: string; text: string; sentAt: number },
	isUnchecked: boolean,
): Promise<void> {
	const { mainId, uid, sentAt } = sentence;
	await firestore.runTransaction(async (tx) => {
		const snap = await tx.get(subscriptionRef(firestore, mainId, uid));
		const sub = snap.data() as StatementSubscription | undefined;
		if (!sub || !isActiveStudent(sub)) {
			throw new ClassroomError('permission-denied', 'Join the lesson first');
		}
		const need: Omit<ClassRawNeed, 'uncheckedAt'> = { ...sentence, tableId: sub.tableId ?? '' };
		// Merged: a sentence rewritten after the mix stays with the class need it joined.
		tx.set(
			rawNeedRef(firestore, mainId, uid),
			{ ...need, uncheckedAt: isUnchecked ? sentAt : FieldValue.delete() },
			{ merge: true },
		);
	});
}

/**
 * A solution, or words without a need: the student is told what it is and gets a need to start
 * from. Only while the class writes: a draft sent at the end has nobody left to answer.
 */
function adviceOf(
	game: ClassNeedsGame,
	{ gate: { state, suggestion } }: Checked,
	advised: unknown,
): ClassNeedsResponse | null {
	if (state !== NOT_A_NEED.solution && state !== NOT_A_NEED.unclear) return null;
	if (typeof advised === 'number' && advised >= NEED_ADVICE_MAX) return null;
	if (partAt(game).step.type !== 'needsInput') return null;

	return {
		ok: false,
		reason: NEEDS_REFUSAL.notANeed,
		kind: state,
		...(suggestion ? { suggestion } : {}),
	};
}

export async function sendNeed(
	firestore: Firestore,
	{ mainId, uid, now }: { mainId: string; uid: string; now: () => number },
	{ text: rawText, advised }: { text: unknown; advised?: unknown },
	check: LanguageCheck = checkLanguage,
	gate: TextGate = defaultGate,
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

	const checked = await checkBoth(
		{ language: check, gate: teacherChecks(game) ? gate : undefined },
		{ kind: 'need', question: game.question, text: text.text },
		checkMs,
	);
	const sentAt = now();
	if (isOffensive(checked)) {
		await writeLanguageFlag(firestore, {
			mainId,
			uid,
			kind: 'need',
			text: text.text,
			maxLength: NEEDS_RAW_NEED_MAX_CHARS,
			now: sentAt,
		});
	}
	const refused = blockedBy(checked) ?? adviceOf(game, checked, advised);
	if (refused) return refused;
	const isUnchecked = checked.language === 'unchecked';
	await keepNeed(firestore, { mainId, uid, text: text.text, sentAt }, isUnchecked);

	return { ok: true, seq: game.seq };
}
