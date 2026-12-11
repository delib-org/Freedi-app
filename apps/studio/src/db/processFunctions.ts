import { httpsCallable } from 'firebase/functions';
import type {
	StudioActivityExportRequest,
	StudioActivityExportResponse,
	StudioProcessCallableName,
	StudioProcessCreateRequest,
	StudioProcessCreateResponse,
	StudioProcessLinkActivityRequest,
	StudioProcessLinkActivityResponse,
	StudioProcessResolveRefRequest,
	StudioProcessResolveRefResponse,
	StudioProcessStageRemoveRequest,
	StudioProcessStageRemoveResponse,
	StudioProcessStageSaveRequest,
	StudioProcessStageSaveResponse,
	StudioProcessUnlinkActivityRequest,
	StudioProcessUnlinkActivityResponse,
	StudioProcessUpdateRequest,
	StudioProcessUpdateResponse,
} from '@freedi/shared-types';
import { functions } from '@/firebase';

/**
 * Typed `httpsCallable` wrappers for the Studio process callables (me-west1).
 * Request and response types come from `@freedi/shared-types`
 * (`studioProcessCallables.ts`), the same ones the server validates with, so a
 * drift between the two is a compile error. The caller must be an organization
 * `owner` or `admin`; every optional field accepts `null` as "absent", and in a
 * stage patch an absent field is "unchanged" while `null` clears it.
 */

function callable<Req, Res>(name: StudioProcessCallableName): (data: Req) => Promise<Res> {
	const fn = httpsCallable<Req, Res>(functions, name);

	return async (data: Req) => (await fn(data)).data;
}

/** Creates the top Statement and the process document; a retry with the same `processId` returns the existing one. */
export const studioProcessCreate = callable<
	StudioProcessCreateRequest,
	StudioProcessCreateResponse
>('fn_studioProcessCreate');

/** Head edit, end (`goalReached` / `goalNotReached`), reopen (`running`), reorder, archive. */
export const studioProcessUpdate = callable<
	StudioProcessUpdateRequest,
	StudioProcessUpdateResponse
>('fn_studioProcessUpdate');

/** Upsert of one stage; saves keyNumbers, skipReason and outsideLinks too. */
export const studioProcessStageSave = callable<
	StudioProcessStageSaveRequest,
	StudioProcessStageSaveResponse
>('fn_studioProcessStageSave');

export const studioProcessStageRemove = callable<
	StudioProcessStageRemoveRequest,
	StudioProcessStageRemoveResponse
>('fn_studioProcessStageRemove');

/** Read-only dry run of the link check: name, tool and dates of pasted links. */
export const studioProcessResolveRef = callable<
	StudioProcessResolveRefRequest,
	StudioProcessResolveRefResponse
>('fn_studioProcessResolveRef');

/** All or nothing; `already-exists` (with `details.stageId`) means re-call with `move: true`. */
export const studioProcessLinkActivity = callable<
	StudioProcessLinkActivityRequest,
	StudioProcessLinkActivityResponse
>('fn_studioProcessLinkActivity');

export const studioProcessUnlinkActivity = callable<
	StudioProcessUnlinkActivityRequest,
	StudioProcessUnlinkActivityResponse
>('fn_studioProcessUnlinkActivity');

/** One question of an activity, in the Main app's admin-export format. Owner or admin of the organization only. */
export const studioActivityExport = callable<
	StudioActivityExportRequest,
	StudioActivityExportResponse
>('fn_studioActivityExport');
