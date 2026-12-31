import type { Firestore } from 'firebase-admin/firestore';
import {
	CLASS_NEEDS_MAX,
	NEEDS_CLASS_NEED_MAX_CHARS,
	NEEDS_REFUSAL,
	NEEDS_STATE,
	checkText,
	classNeedId,
} from '@freedi/shared-types';
import type {
	ClassNeed,
	ClassNeedsGame,
	ClassNeedsResponse,
	ClassRawNeed,
	NeedsRefusal,
} from '@freedi/shared-types';
import { checkLanguage } from '../../../fn_profanityChecker';
import { ClassroomError } from '../../classroomErrors';
import { NEED_MAX_WORDS } from '../ai/mixValidate';
import { comparableText } from '../ai/studentText';
import { changeGame, needsGameRef } from '../engine/gameRef';
import { isLive } from '../engine/live';
import { needTextOf } from '../rawNeeds/needText';
import { withoutRetired } from '../../studentName';
import { rawNeedRefById, rawNeedsQuery } from '../rawNeeds/rawNeedStore';
import { LANGUAGE_DEADLINE_MS, verdictOf } from '../language';
import type { LanguageCheck } from '../language';
import { needsSourceOf } from '../seams/resolve';
import { readGame } from '../seats/seatStore';

/** What the teacher changes in the needs before the class picks. Later it would change what they chose. */

function whyNotNow(game: ClassNeedsGame): NeedsRefusal | null {
	if (!isLive(game)) return NEEDS_REFUSAL.notLive;
	const mayChange = needsSourceOf(game).teacherMayEdit && game.needsState === NEEDS_STATE.proposed;

	return mayChange ? null : NEEDS_REFUSAL.notNow;
}

const noSuchNeed = (): ClassroomError =>
	new ClassroomError('not-found', 'This need does not exist');

/** Another wording for one need. The language is checked: it is read on every phone. */
export async function editNeed(
	firestore: Firestore,
	{ mainId, now }: { mainId: string; now: number },
	{ needId, text }: { needId: string; text: unknown },
	check: LanguageCheck = checkLanguage,
): Promise<ClassNeedsResponse> {
	const wording = checkText(text, {
		maxWords: NEED_MAX_WORDS,
		maxChars: NEEDS_CLASS_NEED_MAX_CHARS,
	});
	if (!wording.ok) {
		const empty = wording.problem === 'empty';

		return { ok: false, reason: empty ? NEEDS_REFUSAL.empty : NEEDS_REFUSAL.tooLong };
	}
	const verdict = await verdictOf(check, wording.text, LANGUAGE_DEADLINE_MS);
	if (verdict === 'offensive') {
		return { ok: false, reason: NEEDS_REFUSAL.language };
	}
	const result = await changeGame(firestore, mainId, now, (game) => {
		const refusal = whyNotNow(game);
		if (refusal) return { refusal };
		if (!game.needs.some((need) => need.needId === needId)) throw noSuchNeed();
		const edited = (need: ClassNeed): ClassNeed => {
			const next = { ...need, text: wording.text, editedAt: now };
			if (verdict === 'unchecked') next.uncheckedAt = now;
			else delete next.uncheckedAt;

			return next;
		};

		return {
			change: { needs: game.needs.map((need) => (need.needId === needId ? edited(need) : need)) },
		};
	});
	if (result.changed) return { ok: true, seq: result.game.seq };
	if (result.refusal === 'no-game') throw new ClassroomError('not-found', 'Game not found');

	return { ok: false, reason: result.refusal };
}

/** The number after the last one in use: a need keeps its number on every screen. */
const nextNeedId = (needs: readonly ClassNeed[]): string =>
	classNeedId(Math.max(0, ...needs.map(({ needId }) => Number(needId.slice(1)) || 0)) + 1);

/**
 * Takes a sentence out of the need it was joined to (or out of those that joined none) and makes
 * it a need of its own. The same sentence written by others goes with it.
 */
export async function splitNeed(
	firestore: Firestore,
	{ mainId, now }: { mainId: string; now: number },
	rawNeedId: string,
): Promise<ClassNeedsResponse> {
	return firestore.runTransaction(async (tx): Promise<ClassNeedsResponse> => {
		const [game, rawSnap] = await Promise.all([
			readGame(tx, firestore, mainId),
			tx.get(rawNeedsQuery(firestore, mainId)),
		]);
		const refusal = whyNotNow(game);
		if (refusal) return { ok: false, reason: refusal };
		const written = rawSnap.docs.map((doc) => {
			const need = doc.data() as ClassRawNeed;

			return { id: doc.id, uid: need.uid, need };
		});
		const mixed = (await withoutRetired(firestore, mainId, written)).filter(
			({ need }) => need.needsVersion === game.needsVersion,
		);
		const chosen = mixed.find(({ id }) => id === rawNeedId);
		if (!chosen) throw noSuchNeed();
		const from = chosen.need.classNeedId;
		const moving = mixed.filter(
			({ need }) =>
				need.classNeedId === from && comparableText(need.text) === comparableText(chosen.need.text),
		);
		const source = game.needs.find(({ needId }) => needId === from);
		// It is the whole need already: a second press, or nothing to take it out of.
		if (source && source.sourceCount <= moving.length) return { ok: true, seq: game.seq };
		if (game.needs.length >= CLASS_NEEDS_MAX) return { ok: false, reason: NEEDS_REFUSAL.needsFull };

		const needId = nextNeedId(game.needs);
		const own: ClassNeed = {
			needId,
			text: needTextOf(chosen.need.text),
			sourceCount: moving.length,
			...(chosen.need.uncheckedAt ? { uncheckedAt: now } : {}),
		};
		const needs = game.needs.map((need) =>
			need === source ? { ...need, sourceCount: need.sourceCount - moving.length } : need,
		);
		tx.update(needsGameRef(firestore, mainId), { needs: [...needs, own], updatedAt: now });
		for (const { id } of moving) {
			tx.update(rawNeedRefById(firestore, id), { classNeedId: needId });
		}

		return { ok: true, seq: game.seq };
	});
}
