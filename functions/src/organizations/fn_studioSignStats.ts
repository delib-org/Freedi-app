import { onCall, HttpsError, CallableRequest } from 'firebase-functions/v2/https';
import { Collections, OrganizationRole, StatementType, functionConfig } from '@freedi/shared-types';
import { db } from '../db';
import { requireOrgRole } from './orgAuth';
import { getCallerIdentity } from './orgInvites';

/**
 * How many people took part in a Sign document linked to a Studio stage.
 *
 * Studio reads a Sign document as a question and looks for the question
 * funnel (`questionProgress`), which Sign never writes, so a busy document
 * showed 0 / 0 / 0 (Trello TfO0pZap). These are Sign's own numbers, counted
 * the way the Sign app counts them (`useRealtimeSignatureCounts`,
 * `getCommentCountsForDocument`):
 *  - signed / rejected: `signatures` records of the document;
 *  - commenters: distinct authors of the document's visible comments
 *    (`statementType: statement` under the document).
 * A callable, not a client read: comments are statements the consultant may
 * not be allowed to list, and the count must not depend on that.
 */

interface SignStatsRequest {
	organizationId: string;
	documentIds: string[];
}

export interface StudioSignStats {
	signed: number;
	rejected: number;
	commenters: number;
}

type SignStatsResult = Record<string, StudioSignStats>;

/** At most this many documents per call — a stage does not hold more. */
const MAX_DOCUMENTS = 30;

async function countSignatures(
	documentId: string,
): Promise<Pick<StudioSignStats, 'signed' | 'rejected'>> {
	const snap = await db
		.collection(Collections.signatures)
		.where('documentId', '==', documentId)
		.get();
	let signed = 0;
	let rejected = 0;
	snap.docs.forEach((doc) => {
		const state = doc.data().signed;
		if (state === 'signed') signed += 1;
		else if (state === 'rejected') rejected += 1;
	});

	return { signed, rejected };
}

async function countCommenters(documentId: string): Promise<number> {
	const snap = await db
		.collection(Collections.statements)
		.where('topParentId', '==', documentId)
		.where('statementType', '==', StatementType.statement)
		.get();
	const authors = new Set<string>();
	snap.docs.forEach((doc) => {
		const data = doc.data();
		if (data.hide === true) return;
		const author = data.creatorId ?? data.creator?.uid;
		if (typeof author === 'string' && author) authors.add(author);
	});

	return authors.size;
}

export const fn_studioSignStats = onCall(
	{ region: functionConfig.region },
	async (request: CallableRequest<SignStatsRequest>): Promise<SignStatsResult> => {
		const caller = getCallerIdentity(request);
		const { organizationId, documentIds } = request.data ?? {};

		if (!organizationId || typeof organizationId !== 'string') {
			throw new HttpsError('invalid-argument', 'organizationId is required');
		}
		if (!Array.isArray(documentIds) || documentIds.some((id) => typeof id !== 'string')) {
			throw new HttpsError('invalid-argument', 'documentIds must be an array of ids');
		}
		if (documentIds.length > MAX_DOCUMENTS) {
			throw new HttpsError('invalid-argument', 'Too many documents in one request');
		}

		await requireOrgRole(caller.uid, organizationId, [
			OrganizationRole.owner,
			OrganizationRole.admin,
		]);

		const wanted = Array.from(new Set(documentIds)).filter(Boolean);
		if (wanted.length === 0) return {};

		// Only documents this organization linked (a board card or a stage link):
		// the caller may not read the participation of a document by guessing its id.
		const links = await db
			.collection(Collections.organizationActivities)
			.where('organizationId', '==', organizationId)
			.get();
		const allowed = new Set(
			links.docs.map((doc) => doc.data().statementId).filter((id): id is string => Boolean(id)),
		);
		const ids = wanted.filter((id) => allowed.has(id));

		const entries = await Promise.all(
			ids.map(async (id): Promise<[string, StudioSignStats]> => {
				const [signatures, commenters] = await Promise.all([
					countSignatures(id),
					countCommenters(id),
				]);

				return [id, { ...signatures, commenters }];
			}),
		);

		return Object.fromEntries(entries);
	},
);
