import { onCall, CallableRequest } from 'firebase-functions/v2/https';
import type { Firestore } from 'firebase-admin/firestore';
import {
	CLASS_REPLY_MAX_LENGTH,
	Collections,
	StatementType,
	createStatementObject,
	functionConfig,
	lessonStatusOf,
} from '@freedi/shared-types';
import type {
	ClassPostReplyRequest,
	ClassPostReplyResponse,
	ClassReplyMarker,
	Statement,
	StatementSubscription,
} from '@freedi/shared-types';
import { db } from '../db';
import { logError } from '../utils/errorHandling';
import { RATE_BUDGETS } from '../config/rateBudgets';
import { enforceClassRateLimit } from './classroomRateLimit';
import { checkLanguage } from '../fn_profanityChecker';
import type { LanguageVerdict } from '../fn_profanityChecker';
import { loadMain, requireId, requireUid, subscriptionRef } from './classroomAccess';
import { creatorOf, loadMembership } from './classroomMembers';
import { writeLanguageFlag } from './languageFlags';
import { ClassroomError, toHttpsError } from './classroomErrors';
import { assertLessonNotEnded, assertLessonRunning } from './lessonStatusGuard';
import {
	assertReplyTarget,
	cleanReplyText,
	decideReplyPush,
	replyRoleOf,
	unreadForAuthor,
} from './replyLogic';
import { loadReplyDevices, sendReplyPush } from './replyPush';
import type { ReplyDevice, ReplyPushSender } from './replyPush';

/**
 * `classPostReply` (IA 22): one reply under a proposal of the lesson, written
 * by the server so the AI language check cannot be skipped. A member of the
 * lesson (or its teacher) may reply to any visible proposal at any step: the
 * replies never close while the lesson exists. Students are refused while the
 * lesson is paused or ended (the room stands still); the teacher only once it
 * has ended. The teacher's words skip the language check.
 *
 * One transaction writes the reply and moves the proposal's `replyCount` /
 * `lastReplyAt`, and (when the push rules say so) stamps `replyPushAt` /
 * `replyPushCount`, so two replies in the same second cannot both buzz the
 * author. The push itself is sent after the commit and never fails the call.
 */

export interface PostReplyDeps {
	/**
	 * The language check; never throws (see checkLanguage). `unchecked` publishes
	 * the reply with `classLanguageUncheckedAt` for the teacher to look at.
	 */
	detect: (text: string) => Promise<LanguageVerdict>;
	send?: ReplyPushSender;
	now?: () => number;
}

function statementRef(firestore: Firestore, id: string) {
	return firestore.collection(Collections.statements).doc(id);
}

async function unreadCount(
	firestore: Firestore,
	mainId: string,
	proposalId: string,
	authorUid: string,
): Promise<number> {
	const [authorSub, replies] = await Promise.all([
		subscriptionRef(firestore, mainId, authorUid).get(),
		firestore.collection(Collections.statements).where('parentId', '==', proposalId).get(),
	]);
	const readAt = authorSub.exists
		? (authorSub.data() as StatementSubscription).proposalRepliesReadAt
		: undefined;
	const list = replies.docs
		.map((d) => d.data() as Statement)
		.filter((s) => s.classReply !== undefined);

	return Math.max(1, unreadForAuthor(list, authorUid, readAt));
}

interface PushTarget {
	mainId: string;
	proposalId: string;
	authorUid: string;
	main: Statement;
}

/**
 * The "someone replied" push, after the reply is committed. Never throws: the
 * reply is saved, so a failed unread count or send must not answer the student
 * with an error (they would send it again).
 */
async function pushAfterCommit(
	firestore: Firestore,
	devices: readonly ReplyDevice[],
	{ mainId, proposalId, authorUid, main }: PushTarget,
	deps: PostReplyDeps,
): Promise<void> {
	try {
		const count = await unreadCount(firestore, mainId, proposalId, authorUid);
		await sendReplyPush(
			firestore,
			devices,
			{ mainId, proposalId, lessonTitle: main.statement, count },
			deps.send,
		);
	} catch (error) {
		logError(error, {
			operation: 'classroom.classPostReply.push',
			statementId: proposalId,
			metadata: { mainId, devices: devices.length },
		});
	}
}

export async function postReply(
	firestore: Firestore,
	actorUid: string,
	req: ClassPostReplyRequest,
	deps: PostReplyDeps,
): Promise<ClassPostReplyResponse> {
	const mainId = requireId(req?.mainId, 'mainId');
	const proposalId = requireId(req?.proposalId, 'proposalId');
	const replyId = requireId(req?.replyId, 'replyId');
	const text = cleanReplyText(req?.text);
	const main = await loadMain(firestore, mainId);
	const { teacher, sub } = await loadMembership(firestore, mainId, actorUid, main);
	if (teacher) assertLessonNotEnded(main);
	else assertLessonRunning(main);

	const proposalSnap = await statementRef(firestore, proposalId).get();
	const proposal = proposalSnap.exists ? (proposalSnap.data() as Statement) : undefined;
	const questionSnap = proposal ? await statementRef(firestore, proposal.parentId).get() : null;
	const question = questionSnap?.exists ? (questionSnap.data() as Statement) : undefined;
	assertReplyTarget(proposal, question, mainId);

	const verdict: LanguageVerdict = teacher ? 'clean' : await deps.detect(text);
	if (verdict === 'offensive') {
		// Not published; the teacher is flagged (IA 24.4). The flag never fails the refusal.
		await writeLanguageFlag(firestore, {
			mainId,
			uid: actorUid,
			kind: 'reply',
			targetId: proposalId,
			text,
			maxLength: CLASS_REPLY_MAX_LENGTH,
			now: (deps.now ?? Date.now)(),
		});

		return { ok: false, reason: 'language' };
	}

	const authorUid = proposal.creatorId;
	const devices: ReplyDevice[] =
		authorUid !== actorUid ? await loadReplyDevices(firestore, authorUid) : [];
	const marker: ClassReplyMarker = {
		role: replyRoleOf(actorUid, teacher, proposal),
		proposalCreatorId: authorUid,
	};
	const built = createStatementObject({
		statementId: replyId,
		statement: text,
		statementType: StatementType.statement,
		parentId: proposalId,
		parentAccessScope: proposal.accessScope,
		topParentId: proposal.topParentId || mainId,
		parents: [...(proposal.parents ?? []), proposalId],
		creatorId: actorUid,
		creator: creatorOf(actorUid, sub, main),
	});
	if (!built) throw new ClassroomError('internal', 'The reply could not be built');
	const now = (deps.now ?? Date.now)();

	const push = await firestore.runTransaction(async (tx) => {
		const replyRef = statementRef(firestore, replyId);
		const [existing, fresh] = await Promise.all([
			tx.get(replyRef),
			tx.get(statementRef(firestore, proposalId)),
		]);
		if (existing.exists) {
			// A retry after a dropped answer: only this caller's own reply to this proposal
			// counts. Any other doc at that id is a collision, answered as one (class pentest
			// L-5), so ok:true never confirms a write that did not happen.
			const own = existing.data() as Statement | undefined;
			if (own?.creatorId === actorUid && own.parentId === proposalId && own.classReply)
				return false;
			throw new ClassroomError('already-exists', 'That reply id is taken');
		}
		const current = (fresh.data() as Statement | undefined) ?? proposal;
		const decision = decideReplyPush({
			now,
			lessonStatus: lessonStatusOf(main.statementSettings?.lessonPlan),
			replierUid: actorUid,
			authorUid,
			hasDevice: devices.length > 0,
			lastPushAt: current.replyPushAt,
			pushCount: current.replyPushCount,
		});
		tx.set(replyRef, {
			...built,
			createdAt: now,
			lastUpdate: now,
			classReply: marker,
			...(verdict === 'unchecked' ? { classLanguageUncheckedAt: now } : {}),
		});
		tx.update(statementRef(firestore, proposalId), {
			replyCount: (current.replyCount ?? 0) + 1,
			lastReplyAt: now,
			...(decision.send
				? { replyPushAt: now, replyPushCount: (current.replyPushCount ?? 0) + 1 }
				: {}),
		});

		return decision.send;
	});

	if (push)
		await pushAfterCommit(firestore, devices, { mainId, proposalId, authorUid, main }, deps);

	return { ok: true, replyId };
}

export const classPostReply = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<ClassPostReplyRequest>): Promise<ClassPostReplyResponse> => {
		let uid: string | undefined;
		try {
			uid = requireUid(request);
			await enforceClassRateLimit(
				request,
				RATE_BUDGETS.classPostReply,
				uid,
				request.data?.mainId,
				'mainId',
			);

			return await postReply(db, uid, request.data, { detect: checkLanguage });
		} catch (error) {
			// Never the text: it is a child's words, and this is Cloud Logging.
			throw toHttpsError(error, {
				operation: 'classroom.classPostReply',
				userId: uid,
				statementId: request.data?.proposalId,
				metadata: { mainId: request.data?.mainId },
			});
		}
	},
);
