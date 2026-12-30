import type { Firestore } from 'firebase-admin/firestore';
import { NEEDS_REFUSAL, isReturned } from '@freedi/shared-types';
import type {
	ClassGroupProposal,
	ClassNeedsGame,
	ClassNeedsResponse,
	ClassNeedsSendOk,
} from '@freedi/shared-types';
import { checkLanguage } from '../../../fn_profanityChecker';
import { logError } from '../../../utils/errorHandling';
import { writeLanguageFlag } from '../../languageFlags';
import { needsGameRef } from '../engine/gameRef';
import { blockedBy, checkBoth, defaultGate, isOffensive } from '../gate';
import type { TextGate } from '../ai/textGate';
import { LANGUAGE_DEADLINE_MS } from '../language';
import type { LanguageCheck } from '../language';
import { checkBody } from '../proposals/checkBody';
import { enterSent } from '../proposals/entry';
import { coverageOfSent, proposalRef, writeSent } from '../proposals/proposalStore';
import { teacherChecks } from '../proposals/teacherCheck';
import { proposalFormOf } from '../seams/resolve';
import { readGame } from '../seats/seatStore';
import { gameOfMember, isTeacherReading, whyNotWriting } from './groupAtWork';
import type { GroupPress } from './groupAtWork';

/**
 * A group sends its proposal, as often as it improves it. Sending waits for no check: the stage
 * gets the coverage right after, and a check that fails changes nothing for the group.
 */

async function checkSent(
	firestore: Firestore,
	{ mainId, tableId, now }: GroupPress,
): Promise<void> {
	try {
		const [gameSnap, snap] = await Promise.all([
			needsGameRef(firestore, mainId).get(),
			proposalRef(firestore, tableId).get(),
		]);
		const game = gameSnap.data() as ClassNeedsGame;
		const proposal = snap.data() as ClassGroupProposal;
		if (!proposal.sent || coverageOfSent(proposal, game.needsVersion)) return;
		await checkBody(firestore, game, { tableId, body: proposal.sent.body, now: now() });
	} catch (error) {
		logError(error, {
			operation: 'classroom.needs.checkSent',
			statementId: mainId,
			metadata: { tableId },
		});
	}
}

/** Games that rate: is it a proposal yet? A check that breaks leaves the text in. */
async function enterOf(
	firestore: Firestore,
	{ mainId, tableId, now }: GroupPress,
): Promise<string | null> {
	try {
		const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame;

		return await enterSent(firestore, game, tableId, now());
	} catch (error) {
		logError(error, {
			operation: 'classroom.needs.enterSent',
			statementId: mainId,
			metadata: { tableId },
		});

		return null;
	}
}

export async function sendProposal(
	firestore: Firestore,
	press: GroupPress,
	raw: unknown,
	check: LanguageCheck = checkLanguage,
	gate: TextGate = defaultGate,
): Promise<ClassNeedsResponse | ClassNeedsSendOk> {
	const { mainId, tableId, uid, now } = press;
	const game = await gameOfMember(firestore, press);
	const refusal = whyNotWriting(game);
	if (refusal) return { ok: false, reason: refusal };
	const form = proposalFormOf(game);
	const parsed = form.parse(raw, game.plan.rules);
	if (!parsed.ok) return { ok: false, reason: parsed.problem };
	const { body } = parsed;

	const text = form.textToModerate(body);
	// Only words can be a joke: amounts are not.
	const isGated = teacherChecks(game) && body.form === 'text';
	const checked = await checkBoth(
		{ language: check, gate: isGated ? gate : undefined },
		{ kind: 'proposal', question: game.question, text },
		LANGUAGE_DEADLINE_MS,
	);
	if (isOffensive(checked)) {
		await writeLanguageFlag(firestore, {
			mainId,
			uid,
			kind: 'proposal',
			text,
			maxLength: form.maxChars,
			now: now(),
		});
	}
	const blocked = blockedBy(checked);
	if (blocked) return blocked;
	const response = await firestore.runTransaction(async (tx): Promise<ClassNeedsResponse> => {
		const [latest, snap] = await Promise.all([
			readGame(tx, firestore, mainId),
			tx.get(proposalRef(firestore, tableId)),
		]);
		// The class may have moved on during the language check.
		const late = whyNotWriting(latest);
		if (late) return { ok: false, reason: late };
		const proposal = snap.data() as ClassGroupProposal | undefined;
		if (isTeacherReading(latest) && !(proposal && isReturned(proposal))) {
			return { ok: false, reason: NEEDS_REFUSAL.notNow };
		}
		writeSent(tx, firestore, latest, proposal, {
			tableId,
			body,
			sentBy: uid,
			unchecked: checked.language === 'unchecked',
			now: now(),
		});

		return { ok: true, seq: latest.seq };
	});
	if (!response.ok) return response;
	const [entry] = await Promise.all([enterOf(firestore, press), checkSent(firestore, press)]);

	return entry ? { ...response, entry } : response;
}
