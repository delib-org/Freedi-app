import m from 'mithril';
import { registerSW } from 'virtual:pwa-register';
import './styles/app.scss';
import { startInstallListener } from '@/lib/installApp';
import { startA11yPrefs } from '@/lib/a11yPrefs';
import { initSentry } from '@/lib/sentry';
import { initI18n } from '@/lib/i18n';
import { mountRouter } from '@/router';

initSentry();
startA11yPrefs(() => m.redraw());
// Early: the browser fires `beforeinstallprompt` once, soon after load.
startInstallListener(() => m.redraw());

// Registered by hand (not injected) so a browser that refuses service workers
// (crawlers, sandboxes) cannot raise an unhandled rejection. autoUpdate: a new
// deploy takes over on the next load.
registerSW({
	immediate: true,
	onRegisterError(error: unknown) {
		if (import.meta.env.DEV) console.info('Service worker registration skipped:', error);
	},
});

const root = document.getElementById('app');

if (root) {
	// Wait for the dictionary so the first paint is already in the right language and direction.
	void initI18n().then(() => {
		mountRouter(root);
	});
}
