import type { Firestore } from 'firebase-admin/firestore';
import { PlatformApp } from '@freedi/shared-types';
import { openedApp, readAppOpens, recordAppOpen } from '../appOpens';

const HOUR = 3_600_000;

describe('openedApp', () => {
	it('knows only the apps counted by openings', () => {
		expect(openedApp('timer')).toBe(PlatformApp.timer);
		expect(openedApp(Buffer.from('qr'))).toBe(PlatformApp.qr);
		expect(openedApp('main')).toBeNull();
		expect(openedApp({ app: 'timer' })).toBeNull();
	});
});

describe('recordAppOpen', () => {
	it('stores the app, the hour and a number, and nothing about who', async () => {
		const set = jest.fn();
		const doc = jest.fn(() => ({ set }));
		await recordAppOpen(
			{ collection: () => ({ doc }) } as unknown as Firestore,
			PlatformApp.timer,
			5 * HOUR + 7,
		);

		expect(doc).toHaveBeenCalledWith(`timer_${5 * HOUR}`);
		expect(Object.keys(set.mock.calls[0][0]).sort()).toEqual([
			'app',
			'hour',
			'lastOpened',
			'opens',
		]);
	});
});

describe('readAppOpens', () => {
	const dbWith = (rows: Record<string, unknown>[]): Firestore => {
		const answer = (docs: Record<string, unknown>[]) => ({
			get: async () => ({
				empty: docs.length === 0,
				docs: docs.map((row) => ({ data: () => row })),
			}),
		});

		return {
			collection: () => ({
				orderBy: () => ({ limit: () => answer(rows.slice(0, 1)) }),
				where: (_f: string, _o: string, from: number) =>
					answer(rows.filter((row) => (row.hour as number) >= from)),
			}),
		} as unknown as Firestore;
	};

	it('says nothing before the first opening was ever counted', async () => {
		await expect(readAppOpens(dbWith([]), 0)).resolves.toEqual([]);
	});

	it('adds up the hours of the period and keeps a silent app at zero', async () => {
		const rows = [
			{ app: 'timer', hour: HOUR, opens: 50, lastOpened: HOUR },
			{ app: 'timer', hour: 8 * HOUR, opens: 2, lastOpened: 8 * HOUR + 1 },
			{ app: 'timer', hour: 9 * HOUR, opens: 3, lastOpened: 9 * HOUR + 5 },
		];
		const opens = await readAppOpens(dbWith(rows), 8 * HOUR + 10);

		expect(opens).toEqual([
			{ app: 'timer', opens: 5, lastOpened: 9 * HOUR + 5, countedSince: HOUR },
			{ app: 'qr', opens: 0, lastOpened: 0, countedSince: HOUR },
		]);
	});
});
