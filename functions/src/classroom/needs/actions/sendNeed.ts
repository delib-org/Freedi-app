import type { Firestore } from 'firebase-admin/firestore';
import {
	LATE_NEEDS_MS,
	NEEDS_PART,
	NEEDS_RAW_NEED_MAX_CHARS,
	NEEDS_REFUSAL,
	NEEDS_STATE,
	Role,
	checkRawNeedText,
} from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	ClassNeedsResponse,
	ClassRawNeed,
	StatementSubscription,
} from '@freedi/shared-types';
import { checkLanguage } from '../../../fn_profanityChecker';
import type { LanguageVerdict } from '../../../fn_profanityChecker';
import { logError } from '../../../utils/errorHandling';
import { subscriptionRef } from '../../classroomAccess';
import { ClassroomError } from '../../classroomErrors';
import { writeLanguageFlag } from '../../languageFlags';
import { withDeadline } from '../ai/deadline';
import { needsGameRef } from '../engine/gameRef';
import { isLive } from '../engine/live';
import { partAt } from '../engine/partAt';
import { rawNeedRef } from '../rawNeeds/rawNeedStore';
import { needsSourceOf } from '../seams/resolve';

/** One student's need: checked, then kept in place of the one they sent before. */

const LANGUAGE_DEADLINE_MS = 5_000;
/** A draft that comes after the end must be stored before the mix reads: less time to check it. */
const LATE_LANGUAGE_DEADLINE_MS = 2_500;

export type LanguageCheck = (text: string) => Promise<LanguageVerdict>;

/** 'late': the writing is over, and the phone sent what the student had written. */
function writingNow(game: ClassNeedsGame, now: number): 'open' | 'late' | null {
	if (!needsSourceOf(game).takesRawNeeds) return null;
	const { step, part } = partAt(game);
	if (step.type === 'needsInput') return 'open';
	const waits =
		part.key === NEEDS_PART.mixing &&
		game.needsState === NEEDS_STATE.none &&
		now <= (game.enteredAt ?? 0) + LATE_NEEDS_MS;

	return waits ? 'late' : null;
}

/** No answer in time is `unchecked`: the teacher is asked to look, and nobody is accused. */
async function verdictOf(
	check: LanguageCheck,
	text: string,
	deadlineMs: number,
): Promise<LanguageVerdict> {
	try {
		return await withDeadline(check(text), deadlineMs);
	} catch (error) {
		logError(error, { operation: 'classroom.needs.sendNeed.language' });

		return 'unchecked';
	}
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
	if (sub?.role !== Role.member) {
		throw new ClassroomError('permission-denied', 'Join the lesson first');
	}
	if (!isLive(game)) return { ok: false, reason: NEEDS_REFUSAL.notLive };
	const writing = writingNow(game, now());
	if (!writing) return { ok: false, reason: NEEDS_REFUSAL.notNow };

	const verdict = await verdictOf(
		check,
		text.text,
		writing === 'late' ? LATE_LANGUAGE_DEADLINE_MS : LANGUAGE_DEADLINE_MS,
	);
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
	const need: ClassRawNeed = {
		mainId,
		uid,
		tableId: sub.tableId ?? '',
		text: text.text,
		sentAt,
		...(verdict === 'unchecked' ? { uncheckedAt: sentAt } : {}),
	};
	await rawNeedRef(firestore, mainId, uid).set(need);

	return { ok: true, seq: game.seq };
}
