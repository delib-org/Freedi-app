import type { QuestionStatus } from '../statement/StatementSettings';
import type { Statement } from '../statement/StatementTypes';
import { ActivityType, getActivityDef, getActivityType } from './activityRegistry';

/**
 * The universal run-state vocabulary shown to facilitators.
 *
 * Questions never report `queued` (an undefined `questionStatus` is live, see
 * toRunState); Sign documents do — a hidden document is in admin review and
 * not yet open for comment (see toDocumentRunState).
 */
export type ActivityRunState = 'queued' | 'open' | 'frozen' | 'closed';

/**
 * The Sign app's per-document settings, as far as the run state is concerned.
 * A document Statement carries them as an untyped `signSettings` map (the
 * Statement schema does not declare it), so they are read defensively.
 */
export interface SignDocumentRunSettings {
	isHidden?: boolean;
	isFrozen?: boolean;
	enableSuggestions?: boolean;
}

/**
 * Map a question's `statementSettings.questionStatus` onto the run-state pill.
 *
 * An UNDEFINED status means OPEN, not queued: the Join app (and every other
 * engine) treats a question with no `questionStatus` as live — participants
 * can suggest and evaluate the moment it exists, and the field is only
 * written when a facilitator explicitly freezes/closes/re-opens it. Showing
 * such a question as "Queued" would tell the facilitator it is not running
 * while participants are already inside it.
 */
function toRunState(status: QuestionStatus | undefined): ActivityRunState {
	switch (status) {
		case 'frozen':
			return 'frozen';
		case 'closed':
			return 'closed';
		case 'live':
		default:
			return 'open';
	}
}

function readBoolean(map: Record<string, unknown>, key: string): boolean | undefined {
	const value = map[key];

	return typeof value === 'boolean' ? value : undefined;
}

/** Typed accessor over the untyped `signSettings` map of a Sign document. */
export function getSignDocumentSettings(statement: Statement): SignDocumentRunSettings {
	const raw = (statement as unknown as { signSettings?: unknown }).signSettings;
	if (typeof raw !== 'object' || raw === null) return {};
	const map = raw as Record<string, unknown>;

	return {
		isHidden: readBoolean(map, 'isHidden'),
		isFrozen: readBoolean(map, 'isFrozen'),
		enableSuggestions: readBoolean(map, 'enableSuggestions'),
	};
}

/**
 * A Sign document's run state comes from `signSettings`, not `questionStatus`:
 *   hidden (admin-only, in review)      → queued
 *   frozen                              → frozen
 *   suggestions disabled (and visible)  → closed
 *   otherwise                           → open (for comment)
 */
export function toDocumentRunState(settings: SignDocumentRunSettings): ActivityRunState {
	if (settings.isHidden === true) return 'queued';
	if (settings.isFrozen === true) return 'frozen';
	if (settings.enableSuggestions === false) return 'closed';

	return 'open';
}

/** Run state of any statement, classified through the activity registry. */
export function statementRunState(statement: Statement): ActivityRunState {
	const type = getActivityType(statement);

	if (type === ActivityType.signDocument) {
		return toDocumentRunState(getSignDocumentSettings(statement));
	}

	return getActivityDef(type).statusSource === 'questionStatus'
		? toRunState(statement.statementSettings?.questionStatus)
		: 'open';
}
