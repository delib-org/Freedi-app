import { describe, expect, it, vi } from 'vitest';
import { NEEDS_REFUSAL, textBody } from '@freedi/shared-types';
import type { ClassGroupProposal, ClassNeedsGame, ProposalEntry } from '@freedi/shared-types';

vi.mock('@/lib/firebase', () => ({}));
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }));

import { primaryOf, refusalKey, skipToResultsOf } from '../teacherMoves';
import {
	checkCounts,
	checkStateOf,
	enteringCount,
	newVersionWaits,
	passedCount,
} from '../teacherCheck';
import { compareGameAt, gameAt } from './gameFixture';

const entry = (state: string, by = 'ai'): ProposalEntry =>
	({ hash: 'h1', state, by, checkedAt: 2 }) as ProposalEntry;
const proposal = (change: Partial<ClassGroupProposal> = {}): ClassGroupProposal => ({
	mainId: 'main1',
	tableId: 't1',
	sent: { body: textBody('Plan'), version: 1, sentAt: 1, sentBy: 'x', hash: 'h1' },
	entry: entry('ok'),
	...change,
});
const approved = (hash = 'h1') => ({ hash, at: 3, by: 'teacher' });
const CLASS = [
	proposal(),
	proposal({ entry: entry('look') }),
	proposal({ entry: entry('unchecked') }),
	proposal({ entry: entry('returned') }),
	proposal({ entry: entry('returned', 'teacher') }),
	proposal({ approved: approved() }),
	proposal({ hiddenAt: 4 }),
	proposal({ sent: undefined }),
];

describe('where a text stands before the teacher', () => {
	it('tells every state apart', () => {
		expect(CLASS.map(checkStateOf)).toEqual([
			'passed',
			'look',
			'unchecked',
			'notYet',
			'returned',
			'approved',
			'hidden',
			null,
		]);
	});

	it('never counts a text as passed when the check did not answer for it', () => {
		expect(checkStateOf(proposal({ uncheckedAt: 5 }))).toBe('unchecked');
		expect(checkStateOf(proposal({ entry: undefined }))).toBe('unchecked');
	});

	it('gives the bar numbers only', () => {
		expect(checkCounts(CLASS)).toEqual({ n: 6, k: 3 });
		expect(passedCount(CLASS)).toBe(1);
		expect(enteringCount(CLASS)).toBe(2);
	});

	it('says a new version waits only where an earlier one is in play', () => {
		const game = gameAt(7, 5);
		expect(newVersionWaits(proposal({ approved: approved('h0') }), game)).toBe(true);
		expect(newVersionWaits(proposal({ approved: approved() }), game)).toBe(false);
		expect(newVersionWaits(proposal(), game)).toBe(false);
		expect(newVersionWaits(proposal({ approved: approved('h0') }), compareGameAt(7))).toBe(false);
	});
});

describe('the bar at the check', () => {
	const failed = { work: { status: 'failed' } } as Partial<ClassNeedsGame>;

	it('offers the approving press, also when collecting failed', () => {
		const labelKey = 'needs.bar.approve_and_rate';
		expect(primaryOf(gameAt(7, 1))).toEqual({ move: 'openPart', labelKey });
		expect(primaryOf(gameAt(7, 0, failed))).toEqual({ move: 'openPart', labelKey });
	});

	it('goes on to the results when too few were let in', () => {
		expect(skipToResultsOf(gameAt(7, 1), NEEDS_REFUSAL.tooFewProposals)).toBe(8);
		expect(skipToResultsOf(gameAt(7, 3), NEEDS_REFUSAL.tooFewProposals)).toBeNull();
	});

	it('has words for a late press and a changed text', () => {
		expect(refusalKey(NEEDS_REFUSAL.tooLate)).toBe('needs.refusal.too_late');
		expect(refusalKey(NEEDS_REFUSAL.textChanged)).toBe('needs.ours.stale');
	});
});
