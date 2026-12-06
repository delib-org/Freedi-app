import type { ProcessTool } from '@freedi/shared-types';

/**
 * Which tool a pasted link's HOST names. Older Join sessions carry no Join
 * marker, so the statement alone would read as the main app; the host settles
 * it. Studio and the main app are not listed: their links say nothing, and the
 * statement decides. Hosts are compared with their port (the emulator's).
 */

const DEFAULT_HOSTS: ReadonlyArray<readonly [string, ProcessTool]> = [
	['join.wizcol.com', 'join'],
	['wizcol-join.web.app', 'join'],
	['tables.wizcol.com', 'tables'],
	['class.wizcol.com', 'class'],
	['sign.wizcol.com', 'sign'],
	['mc.wizcol.com', 'massConsensus'],
];

/** The env-configured base URL of an app, as `host[:port]`, or undefined. */
function hostOfBase(base: string | undefined): string | undefined {
	if (!base) return undefined;
	try {
		return new URL(base).host.toLowerCase();
	} catch {
		return undefined;
	}
}

/** The host (with port) of a pasted link or schemeless `host/path`; undefined for a bare id. */
export function hostOfPaste(input: string): string | undefined {
	const match = /^(?:[a-z][a-z0-9+.-]*:\/\/)?([^/?#\s]+)\//i.exec(input.trim());
	if (!match) return undefined;
	const host = match[1].toLowerCase();

	return host.includes('.') || host.includes(':') ? host : undefined;
}

function buildToolOfHost(): Map<string, ProcessTool> {
	const map = new Map<string, ProcessTool>(DEFAULT_HOSTS);
	const env = import.meta.env;
	const configured: ReadonlyArray<readonly [string | undefined, ProcessTool]> = [
		[env.VITE_JOIN_APP_URL, 'join'],
		[env.VITE_TABLES_APP_URL, 'tables'],
		[env.VITE_CLASS_APP_URL, 'class'],
		[env.VITE_SIGN_APP_URL, 'sign'],
		[env.VITE_MASS_CONSENSUS_URL, 'massConsensus'],
	];
	for (const [base, tool] of configured) {
		const host = hostOfBase(base);
		if (host) map.set(host, tool);
	}

	return map;
}

export const TOOL_OF_HOST: ReadonlyMap<string, ProcessTool> = buildToolOfHost();
