/**
 * Phases: a facilitator's ordered list of turn lengths ("Opening 2:00,
 * Discussion 5:00"). There is no server, so the plan travels inside the link
 * the QR code opens: `?p=120:Opening&p=300:Discussion`. Anything in a link is
 * untrusted, so parsing clamps, trims and drops what it cannot read.
 */

import { STEP_SECONDS, clampTurnLength } from './turnLength';

export interface Phase {
	name: string;
	seconds: number;
}

export const MAX_PHASES = 6;
export const MAX_PHASE_NAME = 20;
export const PHASE_PARAM = 'p';

export function cleanName(name: string): string {
	// Control characters never belong in a label.
	// eslint-disable-next-line no-control-regex
	const printable = name.replace(/[\u0000-\u001f\u007f]/g, ' ');

	return printable.replace(/\s+/g, ' ').trim().slice(0, MAX_PHASE_NAME);
}

export function cleanPhase(phase: Phase): Phase {
	// Lengths live on the same 15-second grid as the −/+ buttons.
	const snapped = Math.round(phase.seconds / STEP_SECONDS) * STEP_SECONDS;

	return { name: cleanName(phase.name), seconds: clampTurnLength(snapped) };
}

function parseEntry(entry: string): Phase | null {
	const colon = entry.indexOf(':');
	const secondsText = colon === -1 ? entry : entry.slice(0, colon);
	const name = colon === -1 ? '' : entry.slice(colon + 1);

	if (!/^\d{1,5}$/.test(secondsText.trim())) return null;

	return cleanPhase({ name, seconds: Number(secondsText) });
}

/** The phases in a link, or null when it carries none that can be read. */
export function parsePhases(params: URLSearchParams): Phase[] | null {
	const phases = params
		.getAll(PHASE_PARAM)
		.slice(0, MAX_PHASES)
		.map(parseEntry)
		.filter((phase): phase is Phase => phase !== null);

	return phases.length > 0 ? phases : null;
}

export function encodePhases(phases: readonly Phase[]): URLSearchParams {
	const params = new URLSearchParams();

	for (const phase of phases.slice(0, MAX_PHASES)) {
		const clean = cleanPhase(phase);

		params.append(
			PHASE_PARAM,
			clean.name ? `${clean.seconds}:${clean.name}` : String(clean.seconds),
		);
	}

	return params;
}

export function shareUrl(origin: string, phases: readonly Phase[]): string {
	return `${origin}/?${encodePhases(phases).toString()}`;
}

/** Phases saved on the device, read back defensively. */
export function phasesFromJson(raw: string | null): Phase[] | null {
	if (raw === null) return null;
	try {
		const data: unknown = JSON.parse(raw);

		if (!Array.isArray(data)) return null;
		const phases = data
			.slice(0, MAX_PHASES)
			.filter(
				(item): item is Phase =>
					typeof item === 'object' &&
					item !== null &&
					typeof (item as Phase).name === 'string' &&
					typeof (item as Phase).seconds === 'number',
			)
			.map(cleanPhase);

		return phases.length > 0 ? phases : null;
	} catch {
		return null;
	}
}

export type LinkPhases =
	| { kind: 'none' }
	| { kind: 'loaded'; phases: Phase[] }
	| { kind: 'invalid' };

/** What a link opened by a scan carries: no phases, readable phases, or junk. */
export function readLinkPhases(params: URLSearchParams): LinkPhases {
	if (!params.has(PHASE_PARAM)) return { kind: 'none' };
	const phases = parsePhases(params);

	return phases ? { kind: 'loaded', phases } : { kind: 'invalid' };
}

/** The same address without the phases, so a reload does not load them again. */
export function withoutPhaseParams(href: string): string {
	const url = new URL(href);

	url.searchParams.delete(PHASE_PARAM);

	return url.pathname + url.search + url.hash;
}

/** The phase whose length matches, so the picker shows what is already set. */
export function phaseIndexFor(phases: readonly Phase[] | null, seconds: number): number | null {
	const index = phases?.findIndex((phase) => phase.seconds === seconds) ?? -1;

	return index === -1 ? null : index;
}
