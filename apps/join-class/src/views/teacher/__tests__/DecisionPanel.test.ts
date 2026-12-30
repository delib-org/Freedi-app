import { describe, expect, it, vi } from 'vitest';
import m from 'mithril';
import type { Decision } from '@/lib/classroom/decision';
import { textOf } from '../../__tests__/vnodeText';

vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/styles/console-decision.scss', () => ({}));

vi.mock('@/lib/firebase', () => ({}));

import { classState } from '@/lib/classroom/classState';
import { DecisionPanel } from '../DecisionPanel';
import { tableWithMembers } from '../tableMembers';

const DECIDED: Decision = {
	kind: 'decided',
	text: 'Phones stay in the bag',
	tableId: 'm--3',
	percent: 58,
	votes: 14,
	top: [
		{
			id: 'a',
			text: 'Phones stay in the bag',
			percent: 58,
			count: 14,
			winner: true,
			tableId: 'm--3',
		},
		{ id: 'b', text: 'A phone box in class', percent: 25, count: 6, winner: false, tableId: null },
	],
	voted: 24,
	present: 26,
	tie: false,
	mostAgreed: false,
	sharedWithClass: false,
};

function draw(decision: Decision): string {
	const vnode = (
		DecisionPanel.view as unknown as (v: { attrs: { decision: Decision } }) => m.Vnode
	)({
		attrs: { decision },
	});

	return textOf(vnode);
}

describe('DecisionPanel', () => {
	it('shows the decision, the winner, its share, the top rows and who voted', () => {
		const text = draw(DECIDED);
		expect(text).toContain('console.decision');
		expect(text).toContain('Phones stay in the bag');
		expect(text).toContain('voting.result_votes');
		expect(text).toContain('A phone box in class');
		expect(text).toContain('summary.turnout');
	});

	it('says whose screen it is: only the teacher, or the class too', () => {
		expect(draw(DECIDED)).toContain('console.support_panel_private');
		expect(draw({ ...DECIDED, sharedWithClass: true })).toContain('console.support_panel_shared');
	});

	it('a skipped vote says so and shows the most agreed proposal', () => {
		const text = draw({
			...DECIDED,
			kind: 'none',
			percent: null,
			votes: null,
			top: [],
			mostAgreed: true,
		});
		expect(text).toContain('summary.no_vote');
		expect(text).toContain('summary.most_agreed');
		expect(text).toContain('Phones stay in the bag');
		expect(text).not.toContain('summary.turnout');
	});

	it('an open vote is not a decision yet', () => {
		const text = draw({ ...DECIDED, kind: 'open', text: null, percent: null, votes: null });
		expect(text).toContain('summary.vote_open');
		expect(text).not.toContain('summary.turnout');
	});

	it('a tie says the ratings decided', () => {
		expect(draw({ ...DECIDED, tie: true })).toContain('summary.tie_by_ratings');
	});

	it('one vote is spoken in the singular', () => {
		expect(draw({ ...DECIDED, votes: 1 })).toContain('voting.result_one_vote');
	});
});

describe('whose decision it is', () => {
	it('names the table, its students and those without a device', () => {
		classState.rosterLoaded = true;
		classState.roster = [
			{ userId: 'd', user: { displayName: 'Dana' } },
		] as unknown as typeof classState.roster;
		classState.tables = [
			{ tableId: 'm--3', n: 3, memberUids: ['d'], noDeviceMembers: [{ id: 'nd-1', name: 'Ron' }] },
		] as unknown as typeof classState.tables;
		expect(tableWithMembers('m--3')).toBe('table.number: Dana, Ron');
		expect(draw(DECIDED)).toContain('Dana, Ron');
		classState.rosterLoaded = false;
		classState.roster = [];
		classState.tables = [];
	});

	it('names the table alone while the class list is not read, and nothing without a table', () => {
		expect(tableWithMembers('m--3')).toBe('table.number');
		expect(tableWithMembers(null)).toBeNull();
	});
});
