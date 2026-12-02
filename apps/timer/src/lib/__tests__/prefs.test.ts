import { DEFAULT_VOLUME, loadSavedLang, loadTurnSeconds, loadVolume, saveLang, saveTurnSeconds, saveVolume, type StorageLike } from '../prefs';
import { DEFAULT_SECONDS, MAX_SECONDS } from '../../logic/turnLength';

function memoryStorage(): StorageLike {
	const data = new Map<string, string>();

	return {
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => { data.set(key, value); },
	};
}

const blocked: StorageLike = {
	getItem: () => { throw new Error('blocked'); },
	setItem: () => { throw new Error('blocked'); },
};

describe('prefs', () => {
	it('falls back to defaults on a first visit', () => {
		const storage = memoryStorage();

		expect(loadTurnSeconds(storage)).toBe(DEFAULT_SECONDS);
		expect(loadVolume(storage)).toBe(DEFAULT_VOLUME);
		expect(loadSavedLang(storage)).toBeNull();
	});

	it('remembers the last choices', () => {
		const storage = memoryStorage();

		saveTurnSeconds(storage, 180);
		saveVolume(storage, 0.25);
		saveLang(storage, 'en');
		expect(loadTurnSeconds(storage)).toBe(180);
		expect(loadVolume(storage)).toBe(0.25);
		expect(loadSavedLang(storage)).toBe('en');
	});

	it('repairs bad stored values', () => {
		const storage = memoryStorage();

		storage.setItem('timer.turnSeconds', '999999');
		storage.setItem('timer.volume', 'loud');
		expect(loadTurnSeconds(storage)).toBe(MAX_SECONDS);
		expect(loadVolume(storage)).toBe(DEFAULT_VOLUME);
	});

	it('survives blocked or missing storage', () => {
		expect(() => saveVolume(blocked, 0.5)).not.toThrow();
		expect(loadVolume(blocked)).toBe(DEFAULT_VOLUME);
		expect(loadTurnSeconds(null)).toBe(DEFAULT_SECONDS);
	});
});
