/** Whether a Research Mode email may still be sent. Written by the Sign server, checked again here. */
import type { Firestore } from 'firebase-admin/firestore';
import {
	Collections,
	isResearchModeOn,
	NotificationFrequency,
	NotificationTriggerType,
	researchFollowerId,
	Role,
	SourceApp,
	type NotificationQueueItem,
	type NotificationSettings,
	type ResearchFollower,
} from '@freedi/shared-types';

const MEMBER_ROLES: readonly unknown[] = [Role.member, Role.admin, Role.creator];

export function isResearchEmail({ triggerType }: NotificationQueueItem): boolean {
	return (
		triggerType === NotificationTriggerType.RESEARCH_UPDATE ||
		triggerType === NotificationTriggerType.RESEARCH_DIGEST
	);
}

/** Still wanted, still allowed, and the mode is still on. */
export async function mayStillReceive(
	firestore: Firestore,
	{ userId, statementId: documentId = '' }: NotificationQueueItem,
): Promise<boolean> {
	if (!documentId) return false;
	const read = async (...path: string[]) => (await firestore.doc(path.join('/')).get()).data();
	const [document, follower, blocked, collaborator, subscription, settingsDoc] = await Promise.all([
		read(Collections.statements, documentId),
		read(Collections.researchFollowers, researchFollowerId(documentId, userId)),
		read('signBlocklist', documentId, 'users', userId),
		read(Collections.documentCollaborators, documentId, 'collaborators', userId),
		read(Collections.statementsSubscribe, `${userId}--${documentId}`),
		read(Collections.notificationSettings, userId),
	]);
	const settings = document?.signSettings as
		| { isPublic?: boolean; isHidden?: boolean; researchMode?: boolean }
		| undefined;
	const frequency = (follower as ResearchFollower | undefined)?.frequency;
	const own = settingsDoc as NotificationSettings | undefined;
	const sign = own?.perApp?.[SourceApp.SIGN];
	if (own?.muted === true || sign?.muted === true || sign?.channels?.email === false) return false;
	if (!document || !isResearchModeOn(settings) || blocked) return false;
	if (!frequency || frequency === NotificationFrequency.NONE) return false;
	const isInvited =
		document.creatorId === userId || document.creator?.uid === userId || Boolean(collaborator);
	if ((follower as ResearchFollower).isAutomatic && !isInvited) return false;
	// The rules of Sign's canAccessDocument
	if (isInvited) return true;
	if (settings?.isHidden === true) return false;

	return settings?.isPublic !== false || MEMBER_ROLES.includes(subscription?.role);
}
