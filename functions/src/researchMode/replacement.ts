/** Whether a proposed wording may replace the current one, and since when. */
import type { Firestore } from 'firebase-admin/firestore';
import { probabilityGreater } from '@freedi/evidence';
import {
	Collections,
	currentWordingIdOf,
	DEFAULT_RESEARCH_MODE_ADVANCED,
	DialogicType,
	EvidenceRelation,
	EvidenceStatus,
	createStatementObject,
	isEarlierWording,
	isUsedOutsideMode,
	nextReplacementState,
	resolveResearchModeAdvanced,
	StatementType,
	UNTESTED_RESEARCH_SCORE,
	type ReplacementBlock,
	type ResearchModeAdvanced,
	type ResearchPlace,
	type ResearchReplacementState,
	type ResearchScore,
	type Statement,
} from '@freedi/shared-types';
import { argumentsBelow, partsWithBelow } from './scoreTree';

const EVEN = 0.5;

export interface ReplacementInput {
	paragraph: Statement;
	documentId: string;
	/** The paragraph's options, whatever their state. */
	options: readonly Statement[];
	/** Every argument under the paragraph's wordings. */
	evidence: readonly Statement[];
	advanced?: ResearchModeAdvanced;
	isFrozen?: boolean;
	now: number;
}

function scoreOf(wording: Statement): ResearchScore {
	return wording.researchScore ?? UNTESTED_RESEARCH_SCORE;
}

/** The critique was examined, and the wording is still standing: it does not. */
function hasSurvivedCritique(wordingId: string, below: readonly Statement[]): boolean {
	return below.some((argument) => {
		const isCritique =
			argument.relation === undefined
				? argument.dialecticType === DialogicType.critique
				: argument.relation === EvidenceRelation.falsify;

		// Only an examination, of it or of an answer to it, moves this below even
		return (
			argument.parentId === wordingId &&
			isCritique &&
			(argument.researchValidity?.stands ?? EVEN) < EVEN
		);
	});
}

type Found = Omit<ResearchReplacementState, 'accruedMs' | 'runningSince'>;

export function findReplacement({
	paragraph,
	documentId,
	options,
	evidence,
	advanced = DEFAULT_RESEARCH_MODE_ADVANCED,
	isFrozen = false,
	now,
}: ReplacementInput): Found {
	const currentId = currentWordingIdOf(paragraph);
	const proposals = options.filter(
		(option) =>
			option.statementId !== currentId &&
			option.hide !== true &&
			option.researchScore !== undefined &&
			!isEarlierWording(paragraph, option.statementId) &&
			!isUsedOutsideMode(paragraph, option),
	);
	const current =
		currentId === paragraph.statementId
			? paragraph
			: options.find(({ statementId }) => statementId === currentId);
	const found = (
		candidateId: string | null,
		blocks: ReplacementBlock[],
		probability: number | null = null,
	): Found => ({
		paragraphId: paragraph.statementId,
		documentId,
		currentId,
		currentText: paragraph.statement,
		candidateId,
		probability,
		blocks,
		newestProposalAt: Math.max(0, ...proposals.map(({ createdAt }) => createdAt)),
		conditions: JSON.stringify(advanced),
		updatedAt: now,
	});

	if (!current || proposals.length === 0) return found(null, ['noProposal']);

	// Ties: the older proposal, as in the list
	const [leader] = [...proposals].sort(
		(a, b) => scoreOf(b).combined - scoreOf(a).combined || a.createdAt - b.createdAt,
	);
	const leaderScore = scoreOf(leader);
	const currentScore = scoreOf(current);
	if (leaderScore.combined <= 0) return found(null, ['noLeader']);
	if (leaderScore.combined <= currentScore.combined) return found(null, ['currentLeads']);

	const probability = probabilityGreater(leaderScore, currentScore);
	const below = argumentsBelow(leader.statementId, evidence);
	const belowCurrent = argumentsBelow(currentId, evidence);
	const belowParts = [leader.statementId, currentId].flatMap((id) => partsWithBelow(id, evidence));
	const isScoring = [...below, ...belowCurrent, ...belowParts].some(
		({ evidenceStatus }) => evidenceStatus === EvidenceStatus.pending,
	);
	const blocks: ReplacementBlock[] = [];
	if (!hasSurvivedCritique(leader.statementId, below)) blocks.push('notTested');
	if (probability < advanced.closureThreshold) blocks.push('notClear');
	if ((leaderScore.blockedBy ?? []).length > 0) blocks.push('premise');
	if (leaderScore.pendingCount > 0) blocks.push('waitingProposed');
	if (currentScore.pendingCount > 0) blocks.push('waitingCurrent');
	if (isScoring) blocks.push('scoring');
	if (isFrozen) blocks.push('frozen');

	return found(leader.statementId, blocks, probability);
}

function wasTested({ researchScore: score }: Statement): boolean {
	return (
		score !== undefined &&
		(score.evidenceMass !== 0 || score.pendingCount !== 0 || score.evaluation !== 0)
	);
}

/**
 * The text was changed outside Research Mode after it was tested. Its tests are
 * of other words: they stay with the old text, and the new one starts untested.
 */
function startAgain(
	paragraph: Statement,
	current: Statement,
	previousText: string,
	now: number,
): { paragraph: Statement; wording: Statement } | null {
	const wording = createStatementObject({
		statement: paragraph.statement,
		statementType: StatementType.option,
		parentId: paragraph.statementId,
		topParentId: paragraph.topParentId,
		parents: [...(paragraph.parents ?? []), paragraph.statementId],
		parentAccessScope: paragraph.accessScope,
		creatorId: paragraph.creatorId,
		creator: paragraph.creator,
	});
	if (!wording) return null;

	return {
		// Hidden from the ordinary lists of suggestions: it is the text itself
		wording: { ...wording, hide: true, researchScore: UNTESTED_RESEARCH_SCORE },
		paragraph: {
			...paragraph,
			researchCurrentWordingId: wording.statementId,
			researchEarlierWordings: [
				...(paragraph.researchEarlierWordings ?? []),
				{
					wordingId: current.statementId,
					text: previousText,
					replacedBy: wording.statementId,
					replacedAt: now,
					version: paragraph.versionControl?.currentVersion ?? 1,
					...(current.researchScore && { score: current.researchScore }),
				},
			],
		},
	};
}

/** Look again, from what is stored now. Safe to run at any time. */
export async function updateReplacement(db: Firestore, place: ResearchPlace): Promise<void> {
	const statements = db.collection(Collections.statements);
	const paragraphId = place.paragraph.statementId;
	const stateRef = db.collection(Collections.researchReplacements).doc(paragraphId);

	await db.runTransaction(async (transaction) => {
		// Before the reads: whatever is written after this counts as not seen
		const now = Date.now();
		const [stateSnap, documentSnap, paragraphSnap, optionDocs, evidenceDocs] = await Promise.all([
			transaction.get(stateRef),
			transaction.get(statements.doc(place.documentId)),
			transaction.get(statements.doc(paragraphId)),
			transaction.get(
				statements
					.where('parentId', '==', paragraphId)
					.where('statementType', '==', StatementType.option),
			),
			transaction.get(
				statements
					.where('parents', 'array-contains', paragraphId)
					.where('statementType', '==', StatementType.evidence),
			),
		]);
		const stored = paragraphSnap.data() as Statement | undefined;
		if (!stored) return;

		let paragraph: Statement = { ...stored, statementId: paragraphId };
		const options = optionDocs.docs.map((doc) => doc.data() as Statement);
		const previous = stateSnap.data() as ResearchReplacementState | undefined;
		const currentId = currentWordingIdOf(paragraph);
		const current =
			currentId === paragraphId
				? paragraph
				: options.find(({ statementId }) => statementId === currentId);
		const isReworded =
			previous !== undefined &&
			previous.currentId === currentId &&
			previous.currentText !== paragraph.statement;
		if (isReworded && current && (currentId !== paragraphId || wasTested(current))) {
			const fresh = startAgain(paragraph, current, previous.currentText, now);
			if (fresh) {
				const { researchCurrentWordingId, researchEarlierWordings } = fresh.paragraph;
				transaction.set(statements.doc(fresh.wording.statementId), fresh.wording);
				transaction.update(statements.doc(paragraphId), {
					researchCurrentWordingId,
					researchEarlierWordings,
				});
				paragraph = fresh.paragraph;
				options.push(fresh.wording);
			}
		}

		const { signSettings } = (documentSnap.data() ?? {}) as {
			signSettings?: { researchModeAdvanced?: unknown; isFrozen?: boolean };
		};
		const found = findReplacement({
			paragraph,
			documentId: place.documentId,
			options,
			evidence: evidenceDocs.docs.map((doc) => doc.data() as Statement),
			advanced: resolveResearchModeAdvanced(signSettings?.researchModeAdvanced),
			isFrozen: signSettings?.isFrozen === true,
			now,
		});
		transaction.set(stateRef, nextReplacementState(previous, found));
	});
}
