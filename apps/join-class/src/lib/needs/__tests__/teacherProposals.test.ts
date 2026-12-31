import { describe, expect, it } from 'vitest';
import { textBody } from '@freedi/shared-types';
import type { ClassGroupProposal } from '@freedi/shared-types';
import {
	countLine,
	hasUnsentChanges,
	improvingCounts,
	markCounts,
	proposalCounts,
	proposalStateOf,
} from '../teacherProposals';

const proposal = (
	tableId: string,
	change: Partial<ClassGroupProposal> = {},
): ClassGroupProposal => ({
	mainId: 'main1',
	tableId,
	sent: { body: textBody('We clean on Sunday'), version: 1, sentAt: 1, sentBy: 'x', hash: 'h1' },
	...change,
});
const returned = { entry: { hash: 'h1', state: 'returned', by: 'ai', checkedAt: 2 } };
const changed = { draft: textBody('We clean on Monday') };

describe('the state of a group’s proposal', () => {
	it('is one of five, the most urgent first', () => {
		expect(proposalStateOf(undefined)).toBe('none');
		expect(proposalStateOf(proposal('t1', { sent: undefined, ...changed }))).toBe('none');
		expect(proposalStateOf(proposal('t1'))).toBe('sent');
		expect(proposalStateOf(proposal('t1', changed))).toBe('unsent');
		expect(proposalStateOf(proposal('t1', returned))).toBe('returned');
		expect(proposalStateOf(proposal('t1', { ...returned, hiddenAt: 3 }))).toBe('hidden');
	});

	it('does not call a draft that says the same "changes"', () => {
		expect(hasUnsentChanges(proposal('t1', { draft: textBody(' We clean on Sunday. ') }))).toBe(
			false,
		);
	});

	it('does not call a text the teacher let in "returned"', () => {
		const letIn = { entry: { hash: 'h1', state: 'ok', by: 'teacher', checkedAt: 2 } };

		expect(proposalStateOf(proposal('t1', letIn))).toBe('sent');
	});
});

describe('the class in numbers', () => {
	const groups = [1, 2, 3, 4].map((n) => ({ tableId: `t${n}`, n, nameIndex: n, size: 2 }));

	it('counts what was sent, returned and changed since', () => {
		const all = [
			proposal('t1'),
			proposal('t2', returned),
			proposal('t3', changed),
			proposal('gone'),
		];

		expect(proposalCounts(groups, all)).toEqual({ groups: 4, sent: 3, returned: 1, unsent: 1 });
	});

	it('has a line only for a number above zero, and its own words for one', () => {
		expect(countLine('needs.status.returned', 0)).toBeNull();
		expect(countLine('needs.status.returned', 1)).toEqual({
			key: 'needs.status.returned_one',
			k: 1,
		});
		expect(countLine('needs.status.returned', 3)).toEqual({ key: 'needs.status.returned', k: 3 });
	});
});

describe('the improve part in numbers', () => {
	const game = {
		groups: [1, 2, 3, 4].map((n) => ({ tableId: `t${n}`, n, nameIndex: n, size: 2 })),
		enteredAt: 10,
	};
	const marks = { hash: 'h1', counts: {}, builtAt: 10 };
	const again = { body: textBody('Better'), version: 2, sentAt: 20, sentBy: 'x', hash: 'h2' };

	it('counts a new text the moment it is sent, among the groups the class rated', () => {
		const all = [
			proposal('t1', { marks }),
			proposal('t2', { marks, sent: again }),
			proposal('t3', returned),
			proposal('gone', { marks, sent: again }),
		];

		expect(improvingCounts(game, all)).toEqual({ groups: 2, sentNew: 1 });
	});

	it('counts a group that was out of the rating once it sends a text', () => {
		expect(improvingCounts(game, [proposal('t3', { sent: again })])).toEqual({
			groups: 1,
			sentNew: 1,
		});
	});

	it('does not count a text the class marked before it knows what was marked', () => {
		expect(improvingCounts(game, [proposal('t1')])).toEqual({ groups: 0, sentNew: 0 });
	});
});

describe('what the class marked in one proposal', () => {
	const needs = [1, 2, 3].map((n) => ({ needId: `n${n}`, text: `Need ${n}` }));

	it('is numbers per need, the most marked first, without the unmarked', () => {
		const marks = { hash: 'h1', counts: { n1: 2, n3: 5 }, builtAt: 1 };

		expect(markCounts(proposal('t1', { marks }), needs)).toEqual([
			{ needId: 'n3', text: 'Need 3', students: 5 },
			{ needId: 'n1', text: 'Need 1', students: 2 },
		]);
		expect(markCounts(proposal('t1'), needs)).toEqual([]);
	});
});
