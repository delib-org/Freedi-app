import { registerSW } from 'virtual:pwa-register';
import '@fontsource-variable/fredoka';
import '@fontsource-variable/rubik';
import './styles/main.scss';
import { countAppOpen } from '../../../packages/shared-utils/src/countAppOpen';
import { mountApp } from './app';

registerSW({
	immediate: true,
	onRegisterError(error: unknown) {
		if (import.meta.env.DEV) console.info('timer.registerSW: skipped', error);
	},
});

const host = document.getElementById('app');

if (host) mountApp(host);

countAppOpen('timer');
