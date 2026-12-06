import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import {
	Collections,
	type OrganizationActivity,
	type OrganizationMember,
	OrganizationRole,
	type Statement,
} from '@freedi/shared-types';
import { db } from '../../db';
import { listOrgAdminMembers, requireOrgRole } from '../orgAuth';
import { getCallerIdentity, type CallerIdentity } from '../orgInvites';
import { activityRef } from '../orgActivities';

/** `parentId` of a statement that sits at the root of the tree. */
const ROOT_PARENT_ID = 'top';

export interface ProcessCaller {
	uid: string;
	identity: CallerIdentity;
	member: OrganizationMember;
}

/**
 * Every process callable starts here: the caller must be signed in and be an
 * owner or admin of the organization (system admins pass, as everywhere in
 * Studio). A viewer never writes a process.
 */
export async function authorizeProcessCaller(
	request: CallableRequest<unknown>,
	organizationId: string,
): Promise<ProcessCaller> {
	const identity = getCallerIdentity(request);
	const member = await requireOrgRole(identity.uid, organizationId, [
		OrganizationRole.owner,
		OrganizationRole.admin,
	]);

	return { uid: identity.uid, identity, member };
}

/** The organization's admins, the caller included (a system admin may not be a member). */
export async function loadOrgAdmins(
	organizationId: string,
	caller: ProcessCaller,
): Promise<OrganizationMember[]> {
	const admins = await listOrgAdminMembers(organizationId);
	if (!admins.some((admin) => admin.userId === caller.uid)) admins.push(caller.member);

	return admins;
}

/** What a process sits over: the top Statement, and how the organization holds it. */
export interface ProcessAnchor {
	organizationId: string;
	processId: string;
	/** The top Statement (for a linked survey: its head question). */
	top: Statement;
	/** Direct children of an owned top; empty for a linked item. */
	children: Statement[];
	/** The board link record when the top is a linked item, else null. */
	link: OrganizationActivity | null;
	/** Whether the organization owns the top (created it under its own tree). */
	owned: boolean;
}

/**
 * Finds the anchor of a process: an organization-owned top question, or an
 * item the organization has linked (its link record is the proof). Anything
 * else is not this organization's process, whatever the id.
 */
export async function loadProcessAnchor(
	organizationId: string,
	processId: string,
): Promise<ProcessAnchor> {
	const snap = await db.collection(Collections.statements).doc(processId).get();
	if (!snap.exists) {
		throw new HttpsError('not-found', 'Process not found');
	}
	const top = snap.data() as Statement;

	if (top.organizationId === organizationId && top.parentId === ROOT_PARENT_ID) {
		const childSnap = await db
			.collection(Collections.statements)
			.where('parentId', '==', processId)
			.get();

		return {
			organizationId,
			processId,
			top,
			children: childSnap.docs.map((doc) => doc.data() as Statement),
			link: null,
			owned: true,
		};
	}

	const linkSnap = await activityRef(organizationId, processId).get();
	if (!linkSnap.exists) {
		throw new HttpsError('permission-denied', 'That is not a process of this organization');
	}

	return {
		organizationId,
		processId,
		top,
		children: [],
		link: linkSnap.data() as OrganizationActivity,
		owned: false,
	};
}

/**
 * Activity ids that belong to the anchor itself: the children of an owned top,
 * or the linked item. Taking one of these out of a stage must not let the
 * reconcile derive it back as a stage, so it goes to `detachedActivityIds`.
 */
export function anchorActivityIds(anchor: ProcessAnchor): Set<string> {
	if (!anchor.owned) return new Set([anchor.processId]);

	return new Set(anchor.children.map((child) => child.statementId));
}
