import { describe, expect, it } from 'vitest';
import { textBody } from '@freedi/shared-types';
import type { ClassGroupProposal } from '@freedi/shared-types';
import { gameAt } from './gameFixture';
import {
	classMarks,
	isOutOfRating,
	leftTooLong,
	noteKeys,
	proposalNotes,
	sentNewText,
} from '../proposalNotes';

const game = gameAt(6, 1, {
	enteredAt: 1_000,
	needs: [1, 2, 3].map((n) => ({ needId: `n${n}`, text: `Need ${n}`, sourceCount: 1 })),
});
const LONG = 60_000;
const proposal = (change: Partial<ClassGroupProposal> = {}): ClassGroupProposal => ({
	mainId: 'main1',
	tableId: 't1',
	sent: {
		body: textBody('We clean on Sunday'),
		version: 1,
		sentAt: 2_000,
		sentBy: 'x',
		hash: 'h1',
	},
	approved: { hash: 'h1', at: 2_100, by: 'teacher' },
	...change,
});
const notes = (text: string, change: Partial<ClassGroupProposal> = {}, leftMs = LONG) =>
	proposalNotes({ proposal: proposal(change), text, game, leftMs });

describe('the lines about a group’s text', () => {
	it('says nothing about a text that is sent as it is', () => {
		expect(noteKeys(notes('We clean on Sunday'))).toEqual([]);
	});

	it('says that there are changes that were not sent', () => {
		expect(noteKeys(notes('We clean on Monday'))).toEqual(['needs.ours.unsent']);
	});

	it('says nothing about unsent changes before the first send', () => {
		const first = proposalNotes({ proposal: null, text: 'A start', game, leftMs: LONG });

		expect(noteKeys(first)).toEqual([]);
	});

	it('says "not a proposal yet" about a text the entry check returned, until it changes', () => {
		const entry = { hash: 'h1', state: 'returned', by: 'ai', checkedAt: 3_000 };

		expect(noteKeys(notes('We clean on Sunday', { entry }))).toEqual(['needs.ours.not_proposal']);
		expect(noteKeys(notes('We clean on Monday', { entry }))).toEqual(['needs.ours.unsent']);
	});

	it('says in the last half minute that what is written here is what the class gets', () => {
		expect(noteKeys(notes('We clean on Monday', {}, 20_000))).toEqual(['needs.ours.latest_counts']);
		expect(noteKeys(notes('We clean on Sunday', {}, 20_000))).toEqual([]);
		expect(noteKeys(notes('We clean on Monday', {}, 0))).toEqual(['needs.ours.unsent']);
	});

	it('says that a new text that is too long will not count', () => {
		const long = Array.from({ length: 60 }, () => 'word').join(' ');

		expect(noteKeys(notes(long, {}, 20_000))).toEqual(['needs.ours.latest_too_long']);
	});
});

describe('what happened to the text', () => {
	it('is out of the rating when it was never sent, was returned or is hidden', () => {
		const entry = { hash: 'h1', state: 'returned', by: 'ai', checkedAt: 3_000 };

		expect(isOutOfRating(null)).toBe(true);
		expect(isOutOfRating(proposal({ sent: undefined }))).toBe(true);
		expect(isOutOfRating(proposal({ entry }))).toBe(true);
		expect(isOutOfRating(proposal({ hiddenAt: 5 }))).toBe(true);
		expect(isOutOfRating(proposal())).toBe(false);
	});

	it('knows that what was written after the send was too long to count', () => {
		expect(leftTooLong(proposal({ unsent: { problem: 'too-long', at: 9_000 } }))).toBe(true);
		expect(leftTooLong(proposal({ unsent: { problem: 'too-long', at: 1_500 } }))).toBe(false);
		expect(leftTooLong(proposal({ unsent: { problem: 'language', at: 9_000 } }))).toBe(false);
	});

	it('knows a new text from the one the class marked', () => {
		const marks = { hash: 'h1', counts: {}, builtAt: 1_500 };

		expect(sentNewText(proposal({ marks }), game)).toBe(false);
		expect(sentNewText(proposal({ marks: { ...marks, hash: 'h0' } }), game)).toBe(true);
		expect(sentNewText(proposal({ sent: undefined }), game)).toBe(false);
	});
});

describe('what the class marked as missing', () => {
	const marks = { hash: 'h1', counts: { n3: 8, n1: 2 }, builtAt: 1_500 };

	it('lists the needs that were marked, the most marked first', () => {
		expect(classMarks(proposal({ marks }), game)).toMatchObject({
			pending: false,
			rows: [
				{ need: game.needs[2], students: 8 },
				{ need: game.needs[0], students: 2 },
			],
		});
	});

	it('is pending until the server counted for this pass through the step', () => {
		expect(classMarks(proposal(), game)).toMatchObject({ pending: true, rows: [] });
		expect(classMarks(proposal({ marks: { ...marks, builtAt: 500 } }), game)?.pending).toBe(true);
	});

	it('has no list for a group whose text is not in the rating', () => {
		expect(classMarks(proposal({ hiddenAt: 5 }), game)).toBeNull();
		expect(classMarks(null, game)).toBeNull();
	});

	it('has an empty list when the class marked nothing', () => {
		expect(classMarks(proposal({ marks: { ...marks, counts: {} } }), game)?.rows).toEqual([]);
	});
});
