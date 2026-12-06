import { createActivityUrlResolver, type ActivityUrlResolver } from '@freedi/event-core';

/** Base URL of the main WizCol app (deliberation / mind-map / admin screens). */
export const MAIN_APP_URL: string = import.meta.env.VITE_MAIN_APP_URL || 'https://app.wizcol.com';

/** Base URL of the Mass-Consensus app (crowd surveys and their admin screens). */
export const MASS_CONSENSUS_URL: string =
	import.meta.env.VITE_MASS_CONSENSUS_URL || 'https://mc.wizcol.com';

/** Base URL of the Agora classroom app (teacher sign-up links point here). */
export const AGORA_APP_URL: string =
	import.meta.env.VITE_AGORA_APP_URL || 'https://agora.wizcol.com';

/** Base URL of the Tables app (table registrations; host and participant links). */
export const TABLES_APP_URL: string =
	import.meta.env.VITE_TABLES_APP_URL || 'https://tables.wizcol.com';

/** Base URL of the Class app (lessons; teacher and student links). */
export const CLASS_APP_URL: string =
	import.meta.env.VITE_CLASS_APP_URL || 'https://class.wizcol.com';

/** Studio's activity URL resolver, built from its env-configured base URLs. */
export const activityUrlResolver: ActivityUrlResolver = createActivityUrlResolver({
	mainAppBaseUrl: MAIN_APP_URL,
	massConsensusBaseUrl: MASS_CONSENSUS_URL,
	signBaseUrl: import.meta.env.VITE_SIGN_APP_URL || 'https://sign.wizcol.com',
	// wizcol-join.web.app is the live hosting site; join.wizcol.com does not
	// resolve (same default as the main app's getJoinAppUrl).
	joinBaseUrl: import.meta.env.VITE_JOIN_APP_URL || 'https://wizcol-join.web.app',
});
