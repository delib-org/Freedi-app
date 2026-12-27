import type { Plugin } from 'vite';

/**
 * The number of a release: the date and time it was built, in Israel, "27.12.26-14:05". It is
 * written into the bundle (`__CLASS_VERSION__`) and into `/version.json`, which an open screen reads
 * to learn that a newer release is out (src/lib/appVersion.ts). Nobody has to remember to raise it.
 */

export const DEV_VERSION = 'dev';

export function versionOf(date: Date): string {
	const parts = new Intl.DateTimeFormat('en-GB', {
		timeZone: 'Asia/Jerusalem',
		day: '2-digit',
		month: '2-digit',
		year: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	}).formatToParts(date);
	const part = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';

	return `${part('day')}.${part('month')}.${part('year')}-${part('hour')}:${part('minute')}`;
}

export function appVersion(): Plugin {
	let version = DEV_VERSION;

	return {
		name: 'join-class-app-version',
		config(_config, { command }) {
			if (command === 'build') version = versionOf(new Date());

			return { define: { __CLASS_VERSION__: JSON.stringify(version) } };
		},
		generateBundle() {
			this.emitFile({
				type: 'asset',
				fileName: 'version.json',
				source: JSON.stringify({ version }),
			});
		},
	};
}
