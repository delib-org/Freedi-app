import { onCall, type CallableRequest } from 'firebase-functions/v2/https';
import {
	StudioProcessResolveRefRequestSchema,
	type StudioProcessResolvedRef,
	type StudioProcessResolveRefResponse,
} from '@freedi/shared-types';
import { loadOrgAdmins } from './processAccess';
import { PROCESS_CALLABLE_OPTIONS, runProcessCall } from './processCall';
import { resolveActivityRefs, type ResolvedActivity } from './resolveActivityRef';

function toResponseItem(resolved: ResolvedActivity): StudioProcessResolvedRef {
	const item: StudioProcessResolvedRef = {
		kind: resolved.kind,
		activityId: resolved.activityId,
		title: resolved.title,
		tool: resolved.tool,
		allowed: resolved.allowed,
	};
	if (resolved.startsAt !== undefined) item.startsAt = resolved.startsAt;
	if (resolved.endsAt !== undefined) item.endsAt = resolved.endsAt;
	if (resolved.reason) item.reason = resolved.reason;

	return item;
}

/**
 * Read-only dry run of the link check: what is this pasted link, which tool is
 * it, and may this organization have it. Surveys are not client-readable, so
 * this is the only way Studio learns a survey's title. Writes nothing.
 */
export const fn_studioProcessResolveRef = onCall(
	PROCESS_CALLABLE_OPTIONS,
	async (request: CallableRequest<unknown>): Promise<StudioProcessResolveRefResponse> =>
		runProcessCall(
			'studioProcess.resolveRef',
			request,
			StudioProcessResolveRefRequestSchema,
			async (data, caller) => {
				const admins = await loadOrgAdmins(data.organizationId, caller);
				const resolved = await resolveActivityRefs(data.refs, {
					uid: caller.uid,
					organizationId: data.organizationId,
					adminUserIds: new Set(admins.map((admin) => admin.userId)),
				});

				return { items: resolved.map(toResponseItem) };
			},
		),
);
