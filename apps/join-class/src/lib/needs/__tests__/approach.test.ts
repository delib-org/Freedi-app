import { describe, expect, it } from 'vitest';
import type { ClassNeedsGame, ClassTable } from '@freedi/shared-types';
import { AWAY_AFTER_MS, approachRows } from '../approach';
import type { ApproachInput } from '../approach';
import { FIXTURE_NOW, gameAt } from './gameFixture';

const STUDENTS = [
	{ uid: 'a', name: 'Ada', chosen: true },
	{ uid: 'b', name: 'Ben', chosen: false },
];

/** A part with a length, at `left` of it still to run. */
function timed(step: number, part: number, left: number): ClassNeedsGame {
	const game = gameAt(step, part);
	const seconds = game.plan.steps[step].parts[part].seconds;

	return {
		...game,
		clock: { ...game.clock, state: 'running', endsAt: FIXTURE_NOW + seconds * 1000 * left },
	};
}

const rows = (change: Partial<ApproachInput>) =>
	approachRows({
		game: gameAt(0),
		now: FIXTURE_NOW,
		students: STUDENTS,
		marks: [],
		wroteUids: null,
		pickingUids: null,
		rating: null,
		tables: [],
		...change,
	});

describe('whom to walk over to', () => {
	it('names a phone only after twenty seconds away', () => {
		const mark = (awayAt?: number) => [{ mainId: 'main1', uid: 'b', updatedAt: 1, awayAt }];
		expect(rows({ marks: mark(FIXTURE_NOW - AWAY_AFTER_MS + 1) })).toEqual([]);
		expect(rows({ marks: mark() })).toEqual([]);
		expect(rows({ marks: mark(FIXTURE_NOW - AWAY_AFTER_MS) })).toEqual([
			{ uid: 'b', name: 'Ben', reason: 'away' },
		]);
	});

	it('says "not started" only after half of the part', () => {
		const rating = {
			round: 1,
			studentUids: ['a', 'b'],
			doneUids: [],
			startedUids: ['a'],
			fewestRatings: 0,
			ratingsByTable: {},
			sameFace: 0,
		};
		expect(rows({ game: timed(7, 3, 0.9), rating })).toEqual([]);
		expect(rows({ game: timed(7, 3, 0.4), rating })).toEqual([
			{ uid: 'b', name: 'Ben', reason: 'idle' },
		]);
		// Nothing is known yet: nobody is named.
		expect(rows({ game: timed(7, 3, 0.4) })).toEqual([]);
	});

	it('names the members of a group that sent nothing while groups write', () => {
		const game = gameAt(6);
		const part = game.plan.steps[6].parts.findIndex(({ key }) => key === 'write');
		const tables = [
			{ tableId: 't1', memberUids: ['a'] },
			{ tableId: 't2', memberUids: ['b'] },
		] as ClassTable[];
		const at = { ...timed(6, part, 0.1), sent: { t1: { sentAt: 1, version: 1 } } };

		expect(rows({ game: at, tables })).toEqual([{ uid: 'b', name: 'Ben', reason: 'idle' }]);
	});
});
