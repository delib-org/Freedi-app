/**
 * Runs Sign Research Mode score updates. The Sign API asks for one by writing to
 * `researchModeJobs`; no other app writes there, so this never runs for them.
 * Everything is read again from Firestore: a job only says where to look, and
 * does nothing when the document's Research Mode is off.
 */
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { Change, DocumentSnapshot, FirestoreEvent } from 'firebase-functions/v2/firestore';
import {
	Collections,
	DialogicType,
	EvidenceStatus,
	isResearchArgument,
	type ResearchModeJob,
	type Statement,
} from '@freedi/shared-types';
import { logError } from '../utils/errorHandling';
import {
	ARGUMENT_SCORER_VERSION,
	fallbackVerdict,
	scoreArgument,
	type ArgumentVerdict,
} from './argumentScorer';
import { findPlace, recomputeWording, unscoredArguments, wordingsOf } from './recomputeWording';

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

/** Score an argument once; one that fell back is scored again when asked. */
async function scoreStoredArgument(db: Firestore, argumentId: string): Promise<void> {
	const place = await findPlace(db, argumentId);
	if (!place || !isResearchArgument(place.node)) return;

	const argument = place.node;
	if (argument.evidenceStatus !== EvidenceStatus.scored) {
		const statements = db.collection(Collections.statements);
		const parent = (await statements.doc(argument.parentId).get()).data() as Statement | undefined;
		const verdict = await verdictFor(argument, parent?.statement ?? '', place.wording.statement);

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
			relation: verdict.relation,
			evidenceStatus:
				verdict.source === 'fallback' ? EvidenceStatus.fallback : EvidenceStatus.scored,
			activeScorerVersion: ARGUMENT_SCORER_VERSION,
			'researchValidity.force': verdict.force,
			'researchValidity.severity': verdict.severity,
		});
		await batch.commit();
	}

	await recomputeWording(db, place.wording.statementId);
}

/** Its own job should have scored it by now. */
function isStuck(argument: Statement): boolean {
	return (
		argument.evidenceStatus === EvidenceStatus.pending &&
		Date.now() - argument.createdAt > STUCK_AFTER_MS
	);
}

async function updateWording(
	db: Firestore,
	wordingId: string,
	shouldScore: (argument: Statement) => boolean,
): Promise<void> {
	if (!(await findPlace(db, wordingId))) return;
	const unscored = (await unscoredArguments(db, wordingId)).filter(shouldScore);
	for (const { statementId } of unscored) await scoreStoredArgument(db, statementId);
	await recomputeWording(db, wordingId);
}

export async function runResearchModeJob(db: Firestore, job: ResearchModeJob): Promise<void> {
	if (job.kind === 'argument') return scoreStoredArgument(db, job.targetId);
	if (job.kind === 'wording') return updateWording(db, job.targetId, isStuck);
	if (job.kind === 'document') {
		// Turned on again, or re-weighted: also the moment to repair what is unscored.
		for (const wordingId of await wordingsOf(db, job.targetId, job.admitProposals === true)) {
			await updateWording(db, wordingId, () => true);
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
	} catch (error) {
		logError(error, {
			operation: 'researchMode.runJob',
			statementId: job.targetId,
			metadata: { kind: job.kind },
		});
		throw error;
	}
}
