import type { Firestore } from 'firebase-admin/firestore';
import { CLASS_NEEDS_SERVER_SUBCOLLECTION, classNeedId } from '@freedi/shared-types';
import type { ClassNeed } from '@freedi/shared-types';
import { logError } from '../../../../utils/errorHandling';
import { mixNeeds } from '../../ai/mixNeeds';
import type { MixLogRecord } from '../../ai/mixNeeds';
import { needsGameRef } from '../../engine/gameRef';
import { readRawNeeds } from '../../rawNeeds/rawNeedStore';
import type { StepContext } from '../../steps/stepHandler';
import type { NeedsSourceSeam } from '../types';

/** Kind A: each student writes one sentence, and the AI joins them into the class's needs. */

/** Kept where no client reads: the sentences are children's words, so they never reach a log. */
async function keepLog(
	firestore: Firestore,
	{ mainId, game, now }: StepContext,
	log: MixLogRecord,
): Promise<void> {
	try {
		const id = `mix-${game.work?.startedAt ?? now}-${game.work?.attempt ?? 1}`;
		await needsGameRef(firestore, mainId)
			.collection(CLASS_NEEDS_SERVER_SUBCOLLECTION)
			.doc(id)
			.set({ ...log, createdAt: now });
	} catch (error) {
		// The class goes on without the record.
		logError(error, { operation: 'classroom.needs.keepMixLog', statementId: mainId });
	}
}

export const studentsWrite: NeedsSourceSeam = {
	takesRawNeeds: true,
	teacherMayEdit: true,

	async build(ctx) {
		const { firestore, mainId, game } = ctx;
		const raw = await readRawNeeds(firestore, mainId);
		const result = await mixNeeds({
			question: game.question,
			needsCount: game.plan.rules.needsCount,
			rawNeeds: raw.map(({ id, need }) => ({ rawId: id, text: need.text })),
		});
		const { log } = result;
		if (log.attempts.length > 0) await keepLog(firestore, ctx, log);
		const mix = {
			rawCount: raw.length,
			attempt: log.attempts.length,
			model: log.model,
			ms: log.totalMs,
		};
		if (!result.ok) return { ok: false, mix };

		const joined = new Map<string, string | null>(raw.map(({ id }) => [id, null]));
		const needs = result.needs.map(({ text, rawIds, languageUnchecked }, index): ClassNeed => {
			const needId = classNeedId(index + 1);
			for (const id of rawIds) joined.set(id, needId);

			return {
				needId,
				text,
				sourceCount: rawIds.length,
				...(languageUnchecked ? { uncheckedAt: ctx.now } : {}),
			};
		});

		return { ok: true, mix, needs, joined };
	},
};
