import type { CallableRequest, HttpsOptions } from 'firebase-functions/v2/https';
import { functionConfig } from '@freedi/shared-types';
import type { GenericSchema } from 'valibot';
import { getCallerIdentity } from '../orgInvites';
import { authorizeProcessCaller, type ProcessCaller } from './processAccess';
import { parseRequest, runProcessCallable } from './requestHelpers';

/**
 * The shape of every process callable: signed in → request validated against
 * the shared contract → caller is an owner/admin of the organization → body.
 * Anything unexpected is logged with context and answered with a generic
 * `internal` (see `runProcessCallable`).
 */
export async function runProcessCall<TData extends { organizationId: string }, TResult>(
	operation: string,
	request: CallableRequest<unknown>,
	schema: GenericSchema<unknown, TData>,
	body: (data: TData, caller: ProcessCaller) => Promise<TResult>,
): Promise<TResult> {
	const identity = getCallerIdentity(request);

	return runProcessCallable(operation, { userId: identity.uid }, async () => {
		const data = parseRequest(schema, request.data);
		const caller = await authorizeProcessCaller(request, data.organizationId);

		return body(data, caller);
	});
}

/** Region me-west1; 512 MiB because a link call reads several documents. */
export const PROCESS_CALLABLE_OPTIONS: HttpsOptions = {
	region: functionConfig.region,
	memory: '512MiB',
};
