import type { Firestore } from 'firebase-admin/firestore';
import {
	CLASS_NEEDS_SERVER_SUBCOLLECTION,
	CLASS_PROPOSAL_CHECKS_COLLECTION,
	classProposalCheckId,
	getRandomUID,
	textToModerate,
} from '@freedi/shared-types';
import type { ClassNeedsGame, ClassProposalCheck } from '@freedi/shared-types';
import { callLLM } from '../../../../config/openai-chat';
import { logError } from '../../../../utils/errorHandling';
import type { ProposalCheckCache } from '../../ai/checkCache';
import { CHECK_PROMPT_VERSION } from '../../ai/checkPrompt';
import { DEFAULT_CHECK_SETTINGS, checkProposal } from '../../ai/checkProposal';
import type { CheckLogRecord } from '../../ai/checkProposal';
import { needsGameRef } from '../../engine/gameRef';
import type { ProposalCheckSeam } from '../types';

/** Kind A: the AI says which of the class's needs a text answers. The same text gets the same answer. */

function cacheOf(firestore: Firestore, game: ClassNeedsGame, now: number): ProposalCheckCache {
	const { mainId, needsVersion } = game;
	const refOf = (key: string) =>
		firestore.collection(CLASS_PROPOSAL_CHECKS_COLLECTION).doc(classProposalCheckId(mainId, key));

	return {
		async get(key) {
			const found = (await refOf(key).get()).data() as ClassProposalCheck | undefined;

			return found?.coverage ?? null;
		},
		async set(key, coverage) {
			const check: ClassProposalCheck = {
				mainId,
				coverage,
				model: DEFAULT_CHECK_SETTINGS.model,
				promptVersion: CHECK_PROMPT_VERSION,
				needsVersion,
				createdAt: now,
			};
			await refOf(key).set(check);
		},
	};
}

/** Kept where no client reads: the proposal is children's words, so it never reaches a log. */
async function keepLog(
	firestore: Firestore,
	mainId: string,
	log: CheckLogRecord,
	now: number,
): Promise<void> {
	try {
		await needsGameRef(firestore, mainId)
			.collection(CLASS_NEEDS_SERVER_SUBCOLLECTION)
			.doc(`check-${now}-${getRandomUID()}`)
			.set({ ...log, createdAt: now });
	} catch (error) {
		logError(error, { operation: 'classroom.needs.keepCheckLog', statementId: mainId });
	}
}

export const aiCoverage: ProposalCheckSeam = {
	async check({ firestore, game, now }, body) {
		const result = await checkProposal(
			{
				question: game.question,
				proposalText: textToModerate(body),
				needs: game.needs.map(({ needId, text }) => ({ needId, text })),
				needsVersion: game.needsVersion,
				maxWords: game.plan.rules.proposalMaxWords,
			},
			DEFAULT_CHECK_SETTINGS,
			{ callModel: callLLM, now: Date.now, cache: cacheOf(firestore, game, now) },
		);
		if (result.log.attempts.length > 0) await keepLog(firestore, game.mainId, result.log, now);

		return result.ok ? result.coverage : null;
	},
};
