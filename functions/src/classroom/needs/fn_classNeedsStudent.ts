import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import { functionConfig } from '@freedi/shared-types';
import type {
	ClassNeedsCheckResponse,
	ClassNeedsResponse,
	ClassNeedsSendOk,
	ClassNeedsSetResponse,
	ClassNeedsStudentRequest,
} from '@freedi/shared-types';
import { db } from '../../db';
import { RATE_BUDGETS } from '../../config/rateBudgets';
import { requireId, requireUid } from '../classroomAccess';
import { ClassroomError, toHttpsError } from '../classroomErrors';
import { enforceClassRateLimit } from '../classroomRateLimit';
import { askReturn } from './actions/askReturn';
import { endTurn, skipTurn, takeFloor } from './actions/floor';
import { lateJoin } from './actions/lateJoin';
import { checkGroupProposal } from './actions/checkProposal';
import { askOwnQuestion, chooseQuestion } from './actions/groupQuestion';
import { claimPen, passPen, releasePen } from './actions/pen';
import { askRatingSet, commentProposal, markMissing, rateProposal } from './actions/rateProposals';
import { joinGroup, leaveGroup, openGroup } from './actions/openGroups';
import { sendNeed } from './actions/sendNeed';
import { sendProposal } from './actions/sendProposal';
import { nudge, requireIndex } from './nudge';

const PEN_ACTIONS = { claimPen, releasePen, passPen };
const FLOOR_ACTIONS = { takeFloor, endTurn, skipTurn };

type StudentResponse =
	| ClassNeedsResponse
	| ClassNeedsCheckResponse
	| ClassNeedsSendOk
	| ClassNeedsSetResponse;

/**
 * A code has four digits, so tries at it get a small budget of their own per student and game:
 * the wide budget of all the phone's calls would let a script walk the codes.
 */
export async function enforceJoinCap(
	request: CallableRequest<ClassNeedsStudentRequest>,
	uid: string,
): Promise<void> {
	if (request.data?.action !== 'joinGroup') return;
	await enforceClassRateLimit(
		request,
		RATE_BUDGETS.classNeedsJoinGroup,
		uid,
		request.data.mainId,
		'mainId',
	);
}

/**
 * `classNeedsStudent`: what a phone asks of a needs game. The nudge needs no membership
 * check: it can move the class only when the server's own clock is over, so an outsider
 * gains nothing by sending it. Every other action checks who asks.
 */
export async function needsStudent(
	firestore: Firestore,
	uid: string,
	req: ClassNeedsStudentRequest,
	now: () => number = Date.now,
): Promise<StudentResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	switch (req.action) {
		case 'nudge':
			return nudge(firestore, mainId, req.expectedSeq, now());
		case 'lateJoin':
			return lateJoin(firestore, { mainId, uid, now: now() }, req);
		case 'askReturn':
			return askReturn(firestore, { mainId, uid, now: now() }, req.name);
		case 'takeFloor':
		case 'endTurn':
		case 'skipTurn':
			return FLOOR_ACTIONS[req.action](firestore, {
				mainId,
				tableId: requireId(req.tableId, 'tableId'),
				uid,
				partIndex: requireIndex(req.partIndex, 'partIndex'),
				now: now(),
			});
		case 'openGroup':
			return openGroup(firestore, { mainId, uid, now: now() });
		case 'joinGroup':
			return joinGroup(firestore, { mainId, uid, now: now() }, req.groupCode);
		case 'leaveGroup':
			return leaveGroup(firestore, { mainId, uid, now: now() });
		case 'sendNeed':
			return sendNeed(firestore, { mainId, uid, now }, req);
		case 'chooseQuestion':
		case 'askOwnQuestion': {
			const press = {
				mainId,
				tableId: requireId(req.tableId, 'tableId'),
				uid,
				round: requireIndex(req.round, 'round'),
				now,
			};

			return req.action === 'chooseQuestion'
				? chooseQuestion(firestore, press, requireId(req.key, 'key'))
				: askOwnQuestion(firestore, press, req.text);
		}
		case 'check':
		case 'send': {
			const press = { mainId, tableId: requireId(req.tableId, 'tableId'), uid, now };

			return (req.action === 'check' ? checkGroupProposal : sendProposal)(
				firestore,
				press,
				req.body,
			);
		}
		case 'rateSet':
			return askRatingSet(firestore, { mainId, uid, now: now() });
		case 'rate':
			return rateProposal(firestore, { mainId, uid, now: now() }, req.key, req.value);
		case 'markMissing':
			return markMissing(firestore, { mainId, uid, now: now() }, req.key, req.needId);
		case 'comment':
			return commentProposal(firestore, { mainId, uid, now: now() }, req);
		case 'claimPen':
		case 'releasePen':
		case 'passPen': {
			const press = { mainId, tableId: requireId(req.tableId, 'tableId'), now: now() };

			return PEN_ACTIONS[req.action](firestore, uid, press);
		}
		default:
			throw new ClassroomError('invalid-argument', 'Unknown game action');
	}
}

export const classNeedsStudent = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<ClassNeedsStudentRequest>): Promise<StudentResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			await enforceClassRateLimit(
				request,
				RATE_BUDGETS.classNeedsStudent,
				uid,
				request.data?.mainId,
				'mainId',
			);
			await enforceJoinCap(request, uid);

			return await needsStudent(db, uid, request.data);
		} catch (error) {
			throw toHttpsError(error, {
				operation: 'classroom.classNeedsStudent',
				userId: uid,
				statementId: request.data?.mainId,
				metadata: { action: request.data?.action },
			});
		}
	},
);
