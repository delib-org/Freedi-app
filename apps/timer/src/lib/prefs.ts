/**
 * What the device remembers between visits: the last turn length, the gong
 * volume and the language. Storage can be blocked (private mode), so every
 * read falls back to a default and every write is best effort.
 */

import { DEFAULT_SECONDS, clampTurnLength } from '../logic/turnLength';
import { isLang, type Lang } from './i18n';
import { phasesFromJson, type Phase } from '../logic/phases';

export const DEFAULT_VOLUME = 0.7;

const KEYS = {
	turnSeconds: 'timer.turnSeconds',
	volume: 'timer.volume',
	lang: 'timer.lang',
	phases: 'timer.phases',
} as const;

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

function read(storage: StorageLike | null, key: string): string | null {
	try {
		return storage?.getItem(key) ?? null;
	} catch {
		return null;
	}
}

function write(storage: StorageLike | null, key: string, value: string | null): void {
	try {
		if (value === null) storage?.removeItem(key);
		else storage?.setItem(key, value);
	} catch {
		// Storage blocked: the choice holds for this visit only.
	}
}

export function defaultStorage(): StorageLike | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

export function loadTurnSeconds(storage: StorageLike | null): number {
	const raw = read(storage, KEYS.turnSeconds);

	return raw === null ? DEFAULT_SECONDS : clampTurnLength(Number(raw));
}

export function saveTurnSeconds(storage: StorageLike | null, seconds: number): void {
	write(storage, KEYS.turnSeconds, String(clampTurnLength(seconds)));
}

export function clampVolume(value: number): number {
	if (!Number.isFinite(value)) return DEFAULT_VOLUME;

	return Math.min(1, Math.max(0, value));
}

export function loadVolume(storage: StorageLike | null): number {
	const raw = read(storage, KEYS.volume);

	return raw === null ? DEFAULT_VOLUME : clampVolume(Number(raw));
}

export function saveVolume(storage: StorageLike | null, volume: number): void {
	write(storage, KEYS.volume, String(clampVolume(volume)));
}

export function loadSavedLang(storage: StorageLike | null): string | null {
	return read(storage, KEYS.lang);
}

export function saveLang(storage: StorageLike | null, lang: Lang): void {
	if (isLang(lang)) write(storage, KEYS.lang, lang);
}

export function loadPhases(storage: StorageLike | null): Phase[] | null {
	return phasesFromJson(read(storage, KEYS.phases));
}

/** Saves the phases, or forgets them when given null or an empty list. */
export function savePhases(storage: StorageLike | null, phases: readonly Phase[] | null): void {
	write(storage, KEYS.phases, phases && phases.length > 0 ? JSON.stringify(phases) : null);
}
