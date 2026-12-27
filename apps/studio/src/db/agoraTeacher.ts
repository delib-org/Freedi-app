import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { onAuthStateChanged } from 'firebase/auth';
import type {
	TeacherConsoleDashboard,
	TeacherConsoleRequest,
	TeacherConsoleResponse,
} from '@freedi/shared-types';
import { auth, functions } from '@/firebase';
import { createRequestCache } from '@/lib/requestCache';
import { logError } from '@/utils/logError';

/**
 * The signed-in person's own `dashboard` view (`agoraTeacherConsole`, me-west1):
 * my classes, my schools, and the schools I coordinate. Identity is always the
 * caller, so nobody can read someone else's.
 */

const CACHE_TTL_MS = 60_000;
const CACHE_KEY = 'own|dashboard';

const cache = createRequestCache<TeacherConsoleDashboard>({ ttlMs: CACHE_TTL_MS });

let watchingAuth = false;
function watchAuth(): void {
	if (watchingAuth) return;
	watchingAuth = true;
	onAuthStateChanged(auth, () => cache.invalidate());
}

export async function callOwnDashboard(): Promise<TeacherConsoleDashboard> {
	const call = httpsCallable<TeacherConsoleRequest, TeacherConsoleResponse>(
		functions,
		'agoraTeacherConsole',
	);
	const result = await call({ view: 'dashboard' });

	// The callable discriminates on `view`; this is the client's statement
	// of that contract.
	return result.data as TeacherConsoleDashboard;
}

export interface OwnDashboardState {
	data: TeacherConsoleDashboard | null;
	loading: boolean;
	error: Error | null;
	refresh: () => void;
}

function asError(error: unknown): Error {
	return error instanceof Error ? error : new Error(String(error));
}

/** The caller's own dashboard, cached for a minute. `enabled: false` asks for nothing. */
export function useOwnDashboard(enabled = true): OwnDashboardState {
	const [state, setState] = useState<{
		data: TeacherConsoleDashboard | null;
		loading: boolean;
		error: Error | null;
	}>({ data: null, loading: enabled, error: null });
	const [bypassTick, setBypassTick] = useState(0);

	useEffect(watchAuth, []);

	useEffect(() => {
		if (!enabled) {
			setState({ data: null, loading: false, error: null });

			return;
		}
		let alive = true;
		const bypass = bypassTick > 0;
		setState((prev) => ({ data: prev.data, loading: true, error: null }));
		cache
			.get(CACHE_KEY, () => callOwnDashboard(), { bypass })
			.then((data) => {
				if (alive) setState({ data, loading: false, error: null });
			})
			.catch((error: unknown) => {
				if (!alive) return;
				logError(error, { operation: 'agoraTeacher.useOwnDashboard' });
				setState({ data: null, loading: false, error: asError(error) });
			});

		return () => {
			alive = false;
		};
	}, [enabled, bypassTick]);

	const refresh = useCallback(() => setBypassTick((n) => n + 1), []);

	// The render in which `enabled` turns on comes before the effect that asks, so
	// "no answer yet" must already read as loading: `/` redirects on this answer.
	const unanswered = state.data === null && state.error === null;

	return { ...state, loading: enabled && (state.loading || unanswered), refresh };
}
