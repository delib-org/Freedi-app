import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { functionConfig } from '@freedi/shared-types';
import type { ClassNeedsResponse, ClassNeedsTeacherRequest } from '@freedi/shared-types';
import { db } from '../../db';
import { RATE_BUDGETS } from '../../config/rateBudgets';
import { assertWorkspaceAdmin, requireId, requireUid } from '../classroomAccess';
import { ClassroomError, toHttpsError } from '../classroomErrors';
import { enforceClassRateLimit } from '../classroomRateLimit';
import { assertNotBeingDeleted } from '../deleteRemoved/lessonGate';
import { approveProposals } from './actions/approveProposals';
import { hideQuestion } from './actions/groupQuestion';
import { hideProposal } from './actions/hideProposal';
import { joinIdentities } from './actions/joinIdentities';
import { mixAgain, pickNeedsByHand, writeMore } from './actions/makeNeedsAnew';
import { moveStudent } from './actions/moveStudent';
import { freePen } from './actions/pen';
import { renameStudent } from './actions/renameStudent';
import { returnProposal } from './actions/returnProposal';
import { revealPlace } from './actions/revealPlace';
import { editNeed, splitNeed } from './actions/reviewNeeds';
import { goToStep, openPart, pressClock, startGame } from './engine/teacherMoves';
import type { MoveResult } from './engine/teacherMoves';
import { runOwedWork } from './engine/work';
import { nudge, requireIndex } from './nudge';
import { seatAgain } from './seats/seatClass';

/**
 * `classNeedsTeacher`: everything the teacher does to a needs game (architecture 3.3).
 * Lesson admins only. A thin router: one engine function per action.
 */

/** What the teacher changes while the class stays where it is. Null = another kind of action. */
function performInPlace(
	firestore: Firestore,
	mainId: string,
	req: ClassNeedsTeacherRequest,
	now: number,
): Promise<ClassNeedsResponse> | null {
	switch (req.action) {
		case 'renameStudent':
			return renameStudent(
				firestore,
				{ mainId, now },
				{ uid: requireId(req.uid, 'uid'), name: req.name },
			);
		case 'joinIdentities':
			return joinIdentities(
				firestore,
				{ mainId, now },
				{
					fromUid: requireId(req.fromUid, 'fromUid'),
					heldUid: requireId(req.heldUid, 'heldUid'),
				},
			);
		case 'approveProposals':
			return approveProposals(firestore, { mainId, now }, req);
		case 'returnProposal':
			return returnProposal(
				firestore,
				{ mainId, tableId: requireId(req.tableId, 'tableId'), now },
				requireId(req.hash, 'hash'),
			);
		case 'seatAgain':
			return seatAgain(firestore, mainId, now);
		case 'moveStudent':
			return moveStudent(
				firestore,
				mainId,
				{ uid: requireId(req.uid, 'uid'), toTableId: requireId(req.toTableId, 'toTableId') },
				now,
			);
		case 'freePen':
			return freePen(firestore, { mainId, tableId: requireId(req.tableId, 'tableId'), now });
		case 'hideProposal':
			return hideProposal(
				firestore,
				{ mainId, tableId: requireId(req.tableId, 'tableId'), now },
				req.hidden === true,
			);
		case 'revealPlace':
			return revealPlace(firestore, { mainId, now }, requireIndex(req.place, 'place'));
		case 'hideQuestion':
			return hideQuestion(
				firestore,
				{ mainId, tableId: requireId(req.tableId, 'tableId'), now },
				requireId(req.questionId, 'questionId'),
			);
		case 'editNeed': {
			const change = { needId: requireId(req.needId, 'needId'), text: req.text };

			return editNeed(firestore, { mainId, now }, change);
		}
		case 'splitNeed':
			return splitNeed(firestore, { mainId, now }, requireId(req.rawNeedId, 'rawNeedId'));
		default:
			return null;
	}
}

async function perform(
	firestore: Firestore,
	mainId: string,
	req: ClassNeedsTeacherRequest,
	now: number,
): Promise<MoveResult> {
	switch (req.action) {
		case 'start':
			return startGame(firestore, mainId, now);
		case 'stopClock':
		case 'runClock':
		case 'addMinute':
			return pressClock(firestore, mainId, req.action, now);
		case 'goTo':
			return goToStep(
				firestore,
				mainId,
				requireIndex(req.stepIndex, 'stepIndex'),
				requireIndex(req.expectedSeq, 'expectedSeq'),
				now,
			);
		case 'openPart':
			return openPart(firestore, mainId, requireIndex(req.expectedSeq, 'expectedSeq'), now);
		case 'mixAgain':
			return mixAgain(firestore, mainId, now);
		case 'writeMore':
			return writeMore(firestore, mainId, now);
		case 'pickNeedsByHand':
			return pickNeedsByHand(firestore, mainId, req.rawNeedIds, now);
		default:
			throw new ClassroomError('invalid-argument', 'Unknown game action');
	}
}

export async function needsTeacher(
	firestore: Firestore,
	uid: string,
	req: ClassNeedsTeacherRequest,
	now: () => number = Date.now,
): Promise<ClassNeedsResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	assertNotBeingDeleted(await assertWorkspaceAdmin(firestore, mainId, uid));
	if (req.action === 'nudge') return nudge(firestore, mainId, req.expectedSeq, now());

	const inPlace = performInPlace(firestore, mainId, req, now());
	if (inPlace) return inPlace;

	const result = await perform(firestore, mainId, req, now());
	if (result.ok) {
		if (result.entered) await runOwedWork(firestore, result.game, { now });

		return { ok: true, seq: result.game.seq };
	}
	if (result.reason === 'no-game') throw new ClassroomError('not-found', 'Game not found');

	return { ok: false, reason: result.reason };
}

export const classNeedsTeacher = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<ClassNeedsTeacherRequest>): Promise<ClassNeedsResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			await enforceClassRateLimit(
				request,
				RATE_BUDGETS.classNeedsTeacher,
				uid,
				request.data?.mainId,
				'mainId',
			);

			return await needsTeacher(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classNeedsTeacher',
				userId: uid,
				statementId: request.data?.mainId,
				metadata: { action: request.data?.action },
			});
		}
	},
);
