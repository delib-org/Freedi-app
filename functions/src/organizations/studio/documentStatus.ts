import { randomUUID } from 'node:crypto';
import {
	Collections,
	isResearchModeOn,
	QuestionStatus,
	ResearchModeJob,
	Statement,
	StatementType,
} from '@freedi/shared-types';
import { db } from '../../db';

/**
 * A Sign document's run state lives in the ad-hoc `signSettings` map the Sign
 * app reads (not in `statementSettings.questionStatus`):
 *   open   → visible + suggestions enabled
 *   frozen → visible, read-only
 *   closed → visible, suggestions off, read-only
 *   review (not yet open) → `isHidden: true` (admins only)
 */
export interface SignSettingsPatch {
	isHidden?: boolean;
	isFrozen?: boolean;
	enableSuggestions?: boolean;
	isPublic?: boolean;
}

/** The review state a freshly built document starts in. */
export const SIGN_REVIEW_SETTINGS: SignSettingsPatch = {
	isHidden: true,
	isPublic: true,
	isFrozen: false,
	enableSuggestions: false,
};

export function isSignDocument(
	statement: Pick<Statement, 'statementType' | 'isDocument'>,
): boolean {
	return statement.statementType === StatementType.document || statement.isDocument === true;
}

export function signSettingsForStatus(status: QuestionStatus): SignSettingsPatch {
	switch (status) {
		case 'frozen':
			return { isHidden: false, isFrozen: true };
		case 'closed':
			return { isHidden: false, isFrozen: true, enableSuggestions: false };
		case 'live':
		default:
			return { isHidden: false, isFrozen: false, enableSuggestions: true };
	}
}

export async function setDocumentStatus(
	statementId: string,
	status: QuestionStatus,
	now: number,
): Promise<void> {
	const patch = signSettingsForStatus(status);
	const update: Record<string, unknown> = { lastUpdate: now };
	Object.entries(patch).forEach(([key, value]) => {
		update[`signSettings.${key}`] = value;
	});
	// Mirror onto questionStatus too so Studio's generic readers agree.
	update['statementSettings.questionStatus'] = status;
	const ref = db.collection(Collections.statements).doc(statementId);
	await ref.update(update);

	// Research Mode: a paused document pauses its waiting periods
	const { signSettings } = ((await ref.get()).data() ?? {}) as { signSettings?: unknown };
	if (!isResearchModeOn(signSettings)) return;
	const job: ResearchModeJob = {
		kind: 'document',
		targetId: statementId,
		requestedAt: now,
		requestId: randomUUID(),
	};
	await db.collection(Collections.researchModeJobs).doc(`document--${statementId}`).set(job);
}
