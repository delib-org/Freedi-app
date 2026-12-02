import { randomUUID } from 'crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { generateAndSaveSummary } from '../fn_summarizeDiscussion';
import { db } from '../db';
import { resolveLoadedQuestionPopulation } from '../evaluation/resolveQuestionPopulation';
import { DraftSource, generateDraft } from '../organizations/studio/draftWriter';
import { logError } from '../utils/errorHandling';
import { POLICY, reserveGeneration } from './policy';

import {
	AGREEMENT_MODEL,
	AgreementStatement,
	assertProcessOpen,
	automaticReady,
	children,
	persistAgreement,
	selectedSources,
	sha,
	sourcesHash,
	statements,
	workflows,
} from './records';
/**
 * The declared N for the covenant's question (one read, for its top group). A
 * failed lookup must not cost the agreement: it falls back to "group size not
 * defined", the cautious wording.
 */
async function declaredPopulationOfQuestion(
	question: AgreementStatement,
): Promise<number | undefined> {
	try {
		return await resolveLoadedQuestionPopulation(db, question.statementId, question);
	} catch (error) {
		logError(error, {
			operation: 'deliberation.generateAgreement.resolvePopulation',
			statementId: question.statementId,
		});

		return undefined;
	}
}

// A lease serializes AI requests. A failed call is retryable; successful inputs are deduplicated.
export async function generate(
	question: AgreementStatement,
	mode: 'summary' | 'agreement',
	automatic = false,
	requestedBy?: string,
): Promise<string> {
	await assertProcessOpen(question);
	const sources = selectedSources(await children(question.statementId)),
		hash = sourcesHash(sources),
		ref = workflows.doc(question.statementId),
		lease = randomUUID();
	if (!sources.length) {
		if (mode === 'summary') {
			// Nothing passes the cutoff any more: the question's one summary goes too.
			await statements.doc(question.statementId).update({
				summary: '',
				summaryGeneratedAt: 0,
				summaryIncludesDivided: false,
			});
			await ref.set({ summaryAt: Date.now(), summaryHash: hash }, { merge: true });

			return '';
		}
		if (automatic) return '';
		throw new HttpsError('failed-precondition', 'No proposals currently pass the cutoff.');
	}
	if (automatic && mode === 'agreement' && !automaticReady(sources)) return '';
	const acquired = await db.runTransaction(async (tx) => {
		const state = (await tx.get(ref)).data() || {};
		if (state[`${mode}Hash`] === hash) return false;
		if (state.leaseUntil > Date.now())
			throw new HttpsError('aborted', 'Generation is already running.');
		tx.set(ref, { lease, leaseUntil: Date.now() + POLICY.leaseMs }, { merge: true });

		return true;
	});
	if (!acquired) return '';
	try {
		if (mode === 'agreement') {
			const existingId = sha({ questionId: question.statementId, sourceHash: hash });
			if ((await statements.doc(existingId).get()).exists) {
				await ref.set(
					{ agreementHash: hash, agreementId: existingId, agreementAt: Date.now() },
					{ merge: true },
				);

				return existingId;
			}
		}
		if (mode === 'agreement' && !process.env.OPENAI_API_KEY)
			throw new HttpsError('failed-precondition', 'Configure OPENAI_API_KEY for AI generation.');
		const enabledBy = (await ref.get()).data()?.enabledBy;
		await reserveGeneration(
			automatic ? enabledBy : requestedBy || question.creatorId || question.creator.uid,
			question.statementId,
		);
		let result = '';
		if (mode === 'summary') {
			// One summary per question: the same brief the question card shows. Keeps the
			// admin's chosen style (with or without divided options) on automatic refreshes.
			const saved = await generateAndSaveSummary(
				question,
				question.statementId,
				automatic ? String(enabledBy) : requestedBy || question.creatorId,
				{
					includeDivided: question.summaryIncludesDivided === true,
					operation: 'deliberation.generateSummary',
				},
			);
			await ref.set({ summaryAt: saved.generatedAt, summaryHash: hash }, { merge: true });
		} else {
			const declaredPopulation = await declaredPopulationOfQuestion(question);
			const draftSources: DraftSource[] = [
				{
					statement: question,
					...(declaredPopulation !== undefined ? { declaredPopulation } : {}),
					suggestions: sources.map((s) => ({
						statementId: s.statementId,
						sourceId: question.statementId,
						text: s.statement,
						consensus: s.consensus,
						averageEvaluation: s.evaluation?.averageEvaluation || 0,
						numberOfEvaluators: s.evaluation?.numberOfEvaluators || 0,
					})),
				},
			];
			const draft = await generateDraft({
				sources: draftSources,
				topQuestion: question.statement,
				languageCode: /[\u0590-\u05FF]/.test(question.statement)
					? 'he'
					: /[\u0600-\u06FF]/.test(question.statement)
						? 'ar'
						: 'en',
				model: AGREEMENT_MODEL,
				requireAI: true,
				intent:
					'Prepare a covenant strictly from agreed source proposals. Preserve disagreements as explicit open questions. Do not invent new obligations. The first paragraph should introduce the shared purpose.',
			});
			const id = sha({ questionId: question.statementId, sourceHash: hash });
			const previousId = (await ref.get()).data()?.agreementId;
			const previous = previousId
				? ((await statements.doc(previousId).get()).data() as AgreementStatement)
				: undefined;
			result = await persistAgreement(
				question,
				draft.title,
				draft.sections
					.flatMap((section) => [
						{ text: section.heading, type: 'h2' },
						...section.paragraphs.map((p) => ({ text: p.text, type: 'paragraph' })),
					])
					.concat(draft.openGaps.map((p) => ({ text: p.text, type: 'paragraph' }))),
				{
					questionId: question.statementId,
					familyId: previous?.agreementMeta?.familyId || id,
					...(previousId ? { previousId } : {}),
					kind: previousId ? 'version' : 'initial',
					sourceHash: hash,
					sourceIds: sources.map((s) => s.statementId),
					introduction: draft.sections[0]?.paragraphs[0]?.text || question.statement,
					model: AGREEMENT_MODEL,
				},
				id,
			);
			await ref
				.collection('sources')
				.doc(result)
				.set(
					{
						proposals: sources.map((source) => ({
							id: source.statementId,
							text: source.statement,
							paragraphs: source.paragraphs || [],
						})),
					},
					{ merge: true },
				);
			await ref.set(
				{ agreementHash: hash, agreementId: result, agreementAt: Date.now() },
				{ merge: true },
			);
		}

		return result;
	} finally {
		await db.runTransaction(async (tx) => {
			const state = (await tx.get(ref)).data();
			if (state?.lease === lease) tx.set(ref, { leaseUntil: 0 }, { merge: true });
		});
	}
}
