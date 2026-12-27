import m from 'mithril';
import { warmGooglePopup } from '@/lib/firebase';
import { loadTeacherWords } from '@/lib/i18n';
import { captureException } from '@/lib/sentry';
import { requestServiceWorker } from '@/lib/serviceWorker';
import { isGoogleSignedIn, waitForAuthReady } from '@/lib/user';
import { ScreenUnavailable } from '@/views/ScreenUnavailable';

/** Teacher routes: Google-signed-in only (anonymous goes to /login, which comes
 *  back to the requested path), and the screen's code is fetched only when a
 *  teacher opens it, so the student's first screen carries none of it. */
export function teacherRoute(load: () => Promise<m.ComponentTypes>): m.RouteResolver {
	/** Never rejects: Mithril answers a rejected route with `/`, and `/` sends a teacher back to
	 *  `/t`, so a file that is gone since a release would be asked for again without end. */
	async function loadScreen(): Promise<m.ComponentTypes> {
		try {
			const [screen] = await Promise.all([load(), loadTeacherWords()]);

			return screen;
		} catch (error) {
			captureException(error, { operation: 'teacherRoute.loadScreen' });

			return ScreenUnavailable;
		}
	}

	return {
		onmatch(_args, requestedPath: string) {
			// A teacher: the worker and the popup warm-up are wanted from here on, and a link from the front door arrives with no reload.
			requestServiceWorker();
			warmGooglePopup();

			return waitForAuthReady().then(() => {
				if (!isGoogleSignedIn()) {
					m.route.set('/login', { next: requestedPath }, { replace: true });

					return { view: () => null };
				}

				return loadScreen();
			});
		},
	};
}
