/**
 * Runs Sign Research Mode score updates. The Sign API asks for one by writing to
 * `researchModeJobs`; no other app writes there, so this never runs for them.
 * Everything is read again from Firestore: a job only says where to look, and
 * does nothing when the document's Research Mode is off.
 */
import { randomUUID } from 'node:crypto';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { Change, DocumentSnapshot, FirestoreEvent } from 'firebase-functions/v2/firestore';
import {
	Collections,
	DialogicType,
	EvidenceStatus,
	isScoredArgument,
	type ResearchModeJob,
	type Statement,
} from '@freedi/shared-types';
import { logError } from '../utils/errorHandling';
import {
	ARGUMENT_SCORER_VERSION,
	fallbackVerdict,
	countedRelation,
	scoreArgument,
	type ArgumentVerdict,
} from './argumentScorer';
import {
	findPlace,
	liveArgumentsOf,
	recomputeWording,
	unscoredArguments,
	wordingsOf,
} from './recomputeWording';
import { findSame, siblingsOf } from './sameArguments';
import { writeDraft } from './draftTexts';

const STUCK_AFTER_MS = 5 * 60 * 1000;
const VERDICTS = 'evidenceVerdicts';

async function verdictFor(
	argument: Statement,
	parentText: string,
	wordingText: string,
): Promise<ArgumentVerdict> {
	const authorChoice = argument.dialecticType ?? DialogicType.strengthen;
	try {
		return await scoreArgument({
			wordingText,
			parentText,
			argumentText: argument.statement,
			authorChoice,
		});
	} catch (error) {
		logError(error, {
			operation: 'researchMode.scoreArgument',
			statementId: argument.statementId,
		});

		return fallbackVerdict(authorChoice);
	}
}

/** Not knowing means not the same: each counts on its own, as without this. */
async function sameAs(db: Firestore, argument: Statement, rootId: string): Promise<string[]> {
	try {
		return await findSame(argument, siblingsOf(argument, await liveArgumentsOf(db, rootId)));
	} catch (error) {
		logError(error, {
			operation: 'researchMode.findSameArguments',
			statementId: argument.statementId,
		});

		return [];
	}
}

/** Score an argument once; one that fell back is scored again when asked. */
async function scoreStoredArgument(db: Firestore, argumentId: string): Promise<void> {
	const place = await findPlace(db, argumentId);
	// A replaced wording keeps its last numbers
	if (!place || place.isEarlier || !isScoredArgument(place.node)) return;

	const argument = place.node;
	if (argument.evidenceStatus !== EvidenceStatus.scored) {
		const statements = db.collection(Collections.statements);
		const parent = (await statements.doc(argument.parentId).get()).data() as Statement | undefined;
		const { statement: wordingText, statementId: wordingId } = place.wording;
		const [verdict, same] = await Promise.all([
			verdictFor(argument, parent?.statement ?? '', wordingText),
			sameAs(db, argument, place.part?.statementId ?? wordingId),
		]);

		const batch = db.batch();
		batch.set(
			db.collection(VERDICTS).doc(argumentId).collection('versions').doc(ARGUMENT_SCORER_VERSION),
			{
				...verdict,
				statementId: argumentId,
				scorerVersion: ARGUMENT_SCORER_VERSION,
				createdAt: Date.now(),
			},
		);
		batch.update(statements.doc(argumentId), {
			// The author's choice stays in dialecticType; this is what is counted.
			relation: countedRelation(argument, verdict),
			evidenceStatus:
				verdict.source === 'fallback' ? EvidenceStatus.fallback : EvidenceStatus.scored,
			activeScorerVersion: ARGUMENT_SCORER_VERSION,
			'researchValidity.force': verdict.force,
			'researchValidity.severity': verdict.severity,
			...(same.length > 0 && { 'researchValidity.sameAs': same }),
		});
		await batch.commit();
	}

	// A part is in several wordings
	for (const id of place.part?.researchPartOf ?? [place.wording.statementId]) {
		await recomputeWording(db, id);
	}
}

/** A job that is still stored is not done, unless a newer one took its place. */
export async function finishJob(db: Firestore, jobId: string, requestId: string): Promise<void> {
	const ref = db.collection(Collections.researchModeJobs).doc(jobId);
	await db.runTransaction(async (transaction) => {
		const stored = (await transaction.get(ref)).data() as ResearchModeJob | undefined;
		if (stored?.requestId === requestId) transaction.delete(ref);
	});
}

/** Its own job should have scored it by now. */
function isStuck(argument: Statement): boolean {
	return (
		argument.evidenceStatus === EvidenceStatus.pending &&
		Date.now() - argument.createdAt > STUCK_AFTER_MS
	);
}

async function queueJob(
	db: Firestore,
	kind: ResearchModeJob['kind'],
	targetId: string,
): Promise<void> {
	const job: ResearchModeJob = {
		kind,
		targetId,
		requestedAt: Date.now(),
		requestId: randomUUID(),
	};
	await db.collection(Collections.researchModeJobs).doc(`${kind}--${targetId}`).set(job);
}

async function updateWording(db: Firestore, wordingId: string): Promise<void> {
	if (!(await findPlace(db, wordingId))) return;
	for (const argument of (await unscoredArguments(db, wordingId)).filter(isStuck)) {
		await queueJob(db, 'argument', argument.statementId);
	}
	await recomputeWording(db, wordingId);
}

export async function runResearchModeJob(db: Firestore, job: ResearchModeJob): Promise<void> {
	if (job.kind === 'argument') return scoreStoredArgument(db, job.targetId);
	if (job.kind === 'wording') return updateWording(db, job.targetId);
	if (job.kind === 'draft') return writeDraft(db, job.targetId);
	if (job.kind === 'document') {
		// A job for each, so a large document does not run out of time half way.
		for (const wordingId of await wordingsOf(db, job.targetId, job.admitProposals === true)) {
			await queueJob(db, 'wording', wordingId);
			for (const argument of await unscoredArguments(db, wordingId)) {
				await queueJob(db, 'argument', argument.statementId);
			}
		}
	}
}

export async function onResearchModeJob(
	event: FirestoreEvent<Change<DocumentSnapshot> | undefined, { jobId: string }>,
): Promise<void> {
	const job = event.data?.after.data() as ResearchModeJob | undefined;
	if (!job) return;

	try {
		await runResearchModeJob(getFirestore(), job);
		await finishJob(getFirestore(), event.params.jobId, job.requestId);
	} catch (error) {
		logError(error, {
			operation: 'researchMode.runJob',
			statementId: job.targetId,
			metadata: { kind: job.kind },
		});
		throw error;
	}
}
