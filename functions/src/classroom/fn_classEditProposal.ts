import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { CLASS_PROPOSAL_MAX_LENGTH, Collections, functionConfig } from '@freedi/shared-types';
import type {
	ClassEditProposalRequest,
	ClassEditProposalResponse,
	Statement,
} from '@freedi/shared-types';
import { db } from '../db';
import { RATE_BUDGETS } from '../config/rateBudgets';
import { enforceClassRateLimit } from './classroomRateLimit';
import { checkLanguage } from '../fn_profanityChecker';
import type { LanguageVerdict } from '../fn_profanityChecker';
import { loadChallenge, loadMain, requireId, requireUid } from './classroomAccess';
import { loadMembership } from './classroomMembers';
import { toHttpsError } from './classroomErrors';
import { requestImpactEstimate } from '../impactEstimate/request';
import { writeLanguageFlag } from './languageFlags';
import { assertLessonNotEnded, assertLessonRunning } from './lessonStatusGuard';
import { assertBallotNotFrozen, assertEditableProposal, cleanProposalText } from './proposalLogic';

/**
 * `classEditProposal` (IA 24.3): the writer changes the text of their proposal
 * until the vote opens. The same language check as a new proposal runs first
 * (the rules refuse a client text update there): refused words leave the old
 * text as it was, flag the teacher, and answer `{ ok: false, reason: 'language' }`.
 * The ballot and the proposal are checked again inside the transaction that
 * writes, after the (slow) language check.
 *
 * When the lesson has impact estimates on, a saved edit asks for a new one
 * (impactEstimate/request.ts). A failed ask never fails the edit.
 */

export interface EditProposalDeps {
	/**
	 * The language check; never throws (see checkLanguage). `unchecked` saves the
	 * text with `classLanguageUncheckedAt` for the teacher to look at.
	 */
	detect: (text: string) => Promise<LanguageVerdict>;
	now?: () => number;
}

export async function editProposal(
	firestore: Firestore,
	actorUid: string,
	req: ClassEditProposalRequest,
	deps: EditProposalDeps,
): Promise<ClassEditProposalResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	const proposalId = requireId(req?.proposalId, 'proposalId');
	const text = cleanProposalText(req?.text);
	const main = await loadMain(firestore, mainId);
	const { teacher } = await loadMembership(firestore, mainId, actorUid, main);
	if (teacher) assertLessonNotEnded(main);
	else assertLessonRunning(main);

	const challenge = await loadChallenge(firestore, mainId);
	assertBallotNotFrozen(challenge);
	const statements = firestore.collection(Collections.statements);
	const proposalRef = statements.doc(proposalId);
	const challengeRef = statements.doc(challenge.statementId);
	const snap = await proposalRef.get();
	const proposal = snap.exists ? (snap.data() as Statement) : undefined;
	assertEditableProposal(proposal, challenge.statementId, actorUid, teacher);

	const now = (deps.now ?? Date.now)();
	const verdict: LanguageVerdict = teacher ? 'clean' : await deps.detect(text);
	if (verdict === 'offensive') {
		await writeLanguageFlag(firestore, {
			mainId,
			uid: actorUid,
			kind: 'proposal',
			targetId: proposalId,
			text,
			maxLength: CLASS_PROPOSAL_MAX_LENGTH,
			now,
		});

		return { ok: false, reason: 'language' };
	}
	// The language check takes seconds: the teacher may have opened the vote, or
	// hidden the proposal, meanwhile. Check both again in the transaction that
	// writes, so no text changes under a ballot the class is already voting on.
	await firestore.runTransaction(async (tx) => {
		const [freshChallenge, freshProposal] = await Promise.all([
			tx.get(challengeRef),
			tx.get(proposalRef),
		]);
		assertBallotNotFrozen((freshChallenge.data() as Statement | undefined) ?? challenge);
		assertEditableProposal(
			freshProposal.exists ? (freshProposal.data() as Statement) : undefined,
			challenge.statementId,
			actorUid,
			teacher,
		);
		tx.update(proposalRef, {
			statement: text,
			lastUpdate: now,
			classEditedAt: now,
			classLanguageUncheckedAt: verdict === 'unchecked' ? now : FieldValue.delete(),
		});
	});
	// The estimate belongs to the proposal's author, also when the teacher made the edit.
	await requestImpactEstimate(firestore, {
		main,
		mainId,
		proposalId,
		authorId: proposal.creatorId,
		text,
		now,
	});

	return { ok: true, proposalId };
}

export const classEditProposal = onCall(
	{ region: functionConfig.region },
	async (
		request: CallableRequest<ClassEditProposalRequest>,
	): Promise<ClassEditProposalResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			await enforceClassRateLimit(
				request,
				RATE_BUDGETS.classEditProposal,
				uid,
				request.data?.mainId,
				'mainId',
			);

			return await editProposal(db, uid, request.data, { detect: checkLanguage });
		} catch (error) {
			// Never the text: it is a child's words, and this is Cloud Logging.
			throw toHttpsError(error, {
				operation: 'classroom.classEditProposal',
				userId: uid,
				statementId: request.data?.mainId,
				metadata: { proposalId: request.data?.proposalId },
			});
		}
	},
);
