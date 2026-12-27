import m from 'mithril';
import { NEEDS_REFUSAL } from '@freedi/shared-types';
import type { ClassNeedsStudentRequest, NeedsRefusal } from '@freedi/shared-types';
import { captureException } from '../sentry';
import { classNeedsStudent } from './api';

/**
 * The presses of a student in a game where they open the groups, and the one line that answers
 * them. The line never says anything of a side.
 */

/** Long enough to read, then the screen is the class's again. */
export const NOTICE_MS = 10_000;

export type GroupAct = 'openGroup' | 'joinGroup' | 'leaveGroup';

export const groupPress: { busy: GroupAct | null; notice: string | null } = {
	busy: null,
	notice: null,
};

let timer: ReturnType<typeof setTimeout> | undefined;

/** A key of the words, or null to clear the line. */
export function sayOfGroups(key: string | null): void {
	clearTimeout(timer);
	groupPress.notice = key;
	if (!key) return;
	timer = setTimeout(() => {
		groupPress.notice = null;
		m.redraw();
	}, NOTICE_MS);
}

const REFUSAL_KEYS: Record<NeedsRefusal, string> = {
	[NEEDS_REFUSAL.groupFull]: 'needs.group.refused_full',
	[NEEDS_REFUSAL.groupNotFound]: 'needs.group.refused_not_found',
	[NEEDS_REFUSAL.notNow]: 'needs.group.refused_over',
	[NEEDS_REFUSAL.groupsWrite]: 'needs.group.refused_over',
};

export type GroupRequest = Extract<ClassNeedsStudentRequest, { action: GroupAct }>;

/** 'done': the server answered, yes or no. 'failed': no answer. 'busy': another press runs. */
export async function pressGroup(req: GroupRequest): Promise<'done' | 'failed' | 'busy'> {
	if (groupPress.busy) return 'busy';
	groupPress.busy = req.action;
	sayOfGroups(null);
	try {
		const answer = await classNeedsStudent(req);
		// A paused game says so on a screen of its own, and the press is made again after it.
		if (!answer.ok && answer.reason !== NEEDS_REFUSAL.notLive) {
			sayOfGroups(REFUSAL_KEYS[answer.reason] ?? 'turn.action_failed');
		}

		return !answer.ok && answer.reason === NEEDS_REFUSAL.notLive ? 'failed' : 'done';
	} catch (error) {
		captureException(error, { operation: 'needs.groupPress' });
		sayOfGroups('turn.action_failed');

		return 'failed';
	} finally {
		groupPress.busy = null;
		m.redraw();
	}
}
