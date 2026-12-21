import m from 'mithril';
import { captureException } from '@/lib/sentry';
import { loadDoorWords, t } from '@/lib/i18n';
import { isGoogleSignedIn, waitForAuthReady } from '@/lib/user';
import { requestServiceWorker } from '@/lib/serviceWorker';
import { warmGooglePopup } from '@/lib/firebase';

/**
 * The routes of the two doors. Their screens, styles and words are fetched on
 * demand (`doorScreens.ts`): most students scan a QR, open `/c/:code` and never
 * see a door, so the entry bundle carries none of it.
 */

interface DoorRoutes {
	/** Called at boot on `/`, so the door is on its way while auth and the language settle. */
	startDoorScreens: () => void;
	frontDoorRoute: m.RouteResolver;
	loginRoute: m.RouteResolver;
}

export type DoorScreens = typeof import('@/views/doorScreens');

/**
 * What a door shows when its chunk did not arrive (offline, or a file name from
 * before a deploy). Reloading fetches the current index.html, which names the
 * current chunks; routing again would ask for the same missing file.
 */
export const DoorUnavailable: m.Component = {
	view() {
		return m('main.door', [
			m('h1.door__title', { role: 'alert' }, t('lesson.code.offline')),
			m(
				'button.btn.btn--primary.door__enter',
				{ type: 'button', onclick: () => window.location.reload() },
				t('entry.retry'),
			),
		]);
	},
};

/** The routes over one way of fetching the screens (the tests pass their own). */
export function createDoorRoutes(fetchScreens: () => Promise<DoorScreens>): DoorRoutes {
	let request: Promise<DoorScreens> | null = null;

	/** One fetch, shared by both doors. A failed one is forgotten, so the next visit asks again. */
	function loadDoorScreens(): Promise<DoorScreens> {
		request ??= Promise.all([fetchScreens(), loadDoorWords()])
			.then(([screens]) => screens)
			.catch((error: unknown) => {
				request = null;
				throw error;
			});

		return request;
	}

	function doorScreen(pick: (screens: DoorScreens) => m.Component): Promise<m.Component> {
		return loadDoorScreens().then(pick, (error: unknown) => {
			captureException(error, { operation: 'doorRoutes.loadDoorScreens' });

			return DoorUnavailable;
		});
	}

	return {
		startDoorScreens() {
			loadDoorScreens().catch(() => {
				// Reported, and answered with the retry screen, when the route asks for the door.
			});
		},

		/** A Google-signed-in teacher never sees the front door (`/` -> `/t`);
		 *  everyone else, students (anonymous) included, gets the code box. */
		frontDoorRoute: {
			onmatch() {
				// Asked for before auth answers, so the two waits overlap.
				const door = doorScreen((screens) => screens.FrontDoor);

				return waitForAuthReady().then(() => {
					if (isGoogleSignedIn()) {
						requestServiceWorker();
						m.route.set('/t', undefined, { replace: true });

						return { view: () => null };
					}

					return door;
				});
			},
		},

		/** Teacher sign-in. The Google popup is warmed while the screen is fetched. */
		loginRoute: {
			onmatch() {
				warmGooglePopup();

				return doorScreen((screens) => screens.Login);
			},
		},
	};
}

export const { startDoorScreens, frontDoorRoute, loginRoute } = createDoorRoutes(
	() => import('@/views/doorScreens'),
);
