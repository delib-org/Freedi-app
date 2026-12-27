import { describe, expect, it } from 'vitest';
import { buildNeedsPlan, planTotalSeconds } from '@freedi/shared-types';
import { needsSnapshot, setNeedsRules, setStep } from '../needsSnapshotEdit';
import {
	clockText,
	fitOf,
	LENGTH_RANGE,
	SPEAK_RANGE,
	minutesText,
	stepRowsOf,
	timeAfter,
	totalSecondsOf,
} from '../needsPlanTime';

describe('clockText', () => {
	it('writes minutes and seconds', () => {
		expect(clockText(120)).toBe('2:00');
		expect(clockText(90)).toBe('1:30');
		expect(clockText(30)).toBe('0:30');
		expect(clockText(660)).toBe('11:00');
		expect(clockText(-5)).toBe('0:00');
	});
});

describe('the nine rows', () => {
	const rows = stepRowsOf(needsSnapshot());

	it('are the nine steps of the game in their fixed order', () => {
		expect(rows.map((r) => r.key)).toEqual([
			'waiting',
			'opening',
			'side',
			'tables',
			'needs',
			'needsPick',
			'groupProposal',
			'rate',
			'results',
		]);
		expect(rows.map((r) => r.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
	});

	it('start with the suggested lengths', () => {
		const byKey = Object.fromEntries(rows.map((r) => [r.key, r.seconds]));

		expect(byKey.waiting).toBe(120);
		expect(byKey.opening).toBe(240);
		expect(byKey.side).toBe(90);
		expect(byKey.tables).toBe(120);
		expect(byKey.rate).toBe(450);
		expect(byKey.results).toBe(270);
	});

	it('show the speaking round and the writing time apart in the two round steps', () => {
		const needs = rows.find((r) => r.key === 'needs');
		const proposal = rows.find((r) => r.key === 'groupProposal');

		expect(needs).toMatchObject({ roundSeconds: 190, writeSeconds: 90, lengthEditable: false });
		expect(proposal).toMatchObject({ roundSeconds: 190, writeSeconds: 360, lengthEditable: false });
		expect(rows.filter((r) => r.lengthEditable)).toHaveLength(6);
	});

	it('show the three times of the rating, each typed on its own', () => {
		expect(rows.find((r) => r.key === 'rate')).toMatchObject({
			seconds: 450,
			rateSeconds: 150,
			improveSeconds: 120,
			rateAgainSeconds: 180,
			lengthEditable: false,
		});
	});

	it('follow a change of one rating time, and keep the two others', () => {
		const longer = setStep(needsSnapshot(), 'rate', { improveSeconds: 180 });

		expect(stepRowsOf(longer).find((r) => r.key === 'rate')).toMatchObject({
			seconds: 510,
			rateSeconds: 150,
			improveSeconds: 180,
			rateAgainSeconds: 180,
		});
	});

	it('carry the teacher note', () => {
		const noted = setStep(needsSnapshot(), 'opening', { teacherNote: 'שואלים מי ראה' });

		expect(stepRowsOf(noted).find((r) => r.key === 'opening')?.note).toBe('שואלים מי ראה');
	});
});

describe('the total', () => {
	it('is the total of the plan the server will build', () => {
		const snapshot = needsSnapshot();

		expect(totalSecondsOf(snapshot)).toBe(planTotalSeconds(buildNeedsPlan(snapshot)));
		expect(stepRowsOf(snapshot).reduce((sum, r) => sum + r.seconds, 0)).toBe(
			totalSecondsOf(snapshot),
		);
	});

	it('follows a longer step', () => {
		const before = totalSecondsOf(needsSnapshot());
		const after = totalSecondsOf(setStep(needsSnapshot(), 'opening', { seconds: 360 }));

		expect(after - before).toBe(120);
	});

	it('follows the group size and the speaking time in both round steps', () => {
		const before = totalSecondsOf(needsSnapshot());
		const bigger = totalSecondsOf(setNeedsRules(needsSnapshot(), { tableSize: 4 }));
		const slower = totalSecondsOf(setNeedsRules(needsSnapshot(), { speakSeconds: 90 }));

		// one more minute, and one more break of 5 seconds
		expect(bigger - before).toBe(2 * (60 + 5));
		expect(slower - before).toBe(2 * 3 * 30);
	});

	it('follows the writing time of a round step', () => {
		const before = totalSecondsOf(needsSnapshot());
		const after = totalSecondsOf(setStep(needsSnapshot(), 'needs', { writeSeconds: 150 }));

		expect(after - before).toBe(60);
	});
});

describe('the fit line', () => {
	it('fits from 35 to 40 minutes, both ends included', () => {
		expect(fitOf(35 * 60)).toEqual({ kind: 'fits', minutes: 0 });
		expect(fitOf(38 * 60)).toEqual({ kind: 'fits', minutes: 0 });
		expect(fitOf(40 * 60)).toEqual({ kind: 'fits', minutes: 0 });
	});

	it('says how many whole minutes it is over 40', () => {
		expect(fitOf(40 * 60 + 1)).toEqual({ kind: 'long', minutes: 1 });
		expect(fitOf(45 * 60)).toEqual({ kind: 'long', minutes: 5 });
	});

	it('says how many whole minutes it is under 35', () => {
		expect(fitOf(35 * 60 - 1)).toEqual({ kind: 'short', minutes: 1 });
		expect(fitOf(30 * 60)).toEqual({ kind: 'short', minutes: 5 });
	});

	it('is a verdict on the suggested plan: it fits', () => {
		expect(fitOf(totalSecondsOf(needsSnapshot())).kind).toBe('fits');
	});

	it('goes long when a step is made long enough', () => {
		const long = setStep(needsSnapshot(), 'opening', { seconds: 600 });

		expect(fitOf(totalSecondsOf(long)).kind).toBe('long');
	});
});

describe('minutesText', () => {
	it('keeps a half minute and drops a whole one', () => {
		expect(minutesText(38 * 60)).toBe('38');
		expect(minutesText(38 * 60 + 30)).toBe('38.5');
	});
});

describe('timeAfter', () => {
	it('moves by the step of its range', () => {
		expect(timeAfter(60, 1, SPEAK_RANGE)).toBe(75);
		expect(timeAfter(60, -1, SPEAK_RANGE)).toBe(45);
		expect(timeAfter(180, 1, LENGTH_RANGE)).toBe(210);
	});

	it('brings an odd length to the next round one', () => {
		expect(timeAfter(100, 1, LENGTH_RANGE)).toBe(120);
		expect(timeAfter(100, -1, LENGTH_RANGE)).toBe(90);
	});

	it('stops at both ends', () => {
		expect(timeAfter(SPEAK_RANGE.min, -1, SPEAK_RANGE)).toBe(SPEAK_RANGE.min);
		expect(timeAfter(SPEAK_RANGE.max, 1, SPEAK_RANGE)).toBe(SPEAK_RANGE.max);
	});
});

describe('one speaking time for both rounds', () => {
	it('changes the whole round of steps 5 and 7, by the group size', () => {
		const rows = stepRowsOf(setNeedsRules(needsSnapshot(), { speakSeconds: 90, tableSize: 4 }));
		const rounds = rows.flatMap((row) => row.roundSeconds ?? []);

		expect(rounds).toEqual([375, 375]);
	});
});

describe('the investigation questions', () => {
	const twoRounds = setNeedsRules(needsSnapshot(), { questionRounds: 2 });
	const rowOf = (snapshot: typeof twoRounds) =>
		stepRowsOf(snapshot).find(({ key }) => key === 'guiding');

	it('are one row at their place, as long as all their rounds', () => {
		expect(stepRowsOf(twoRounds).map(({ key }) => key)[4]).toBe('guiding');
		expect(rowOf(twoRounds)).toMatchObject({
			number: 5,
			seconds: 2 * (60 + 190),
			askSeconds: 60,
			roundSeconds: 190,
			lengthEditable: false,
		});
	});

	it('move after the choice of needs when the teacher says so', () => {
		const late = setNeedsRules(twoRounds, { questionsPlace: 'beforeProposal' });

		expect(rowOf(late)?.number).toBe(7);
	});

	it('take the time the teacher gave to choose, in every round', () => {
		expect(rowOf(setStep(twoRounds, 'guiding', { seconds: 90 }))?.seconds).toBe(2 * (90 + 190));
	});

	it('have no row without rounds', () => {
		expect(rowOf(setNeedsRules(twoRounds, { questionRounds: 0 }))).toBeUndefined();
	});
});
