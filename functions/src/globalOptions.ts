import { setGlobalOptions } from 'firebase-functions/v2/options';

/**
 * Every function loads the whole bundle, about 210 MB before it does any work,
 * so the platform's 256 MiB default leaves no room and functions die mid-request.
 * A function that needs more sets its own `memory`; none should set less.
 *
 * `index.ts` must import this file FIRST: options are read when a function is
 * defined, which happens while its module is being imported.
 */
export const DEFAULT_FUNCTION_MEMORY = '512MiB';

setGlobalOptions({ memory: DEFAULT_FUNCTION_MEMORY });
