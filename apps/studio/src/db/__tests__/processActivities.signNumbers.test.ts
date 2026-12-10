import { describe, it, expect, vi } from 'vitest';
import { StatementType, type Statement, type StudioProcessActivityRef } from '@freedi/shared-types';

vi.mock('@/firebase', () => ({ db: {}, functions: {} }));

import { signNumbers, statementTool } from '@/db/processActivities';

function ref(extra: Partial<StudioProcessActivityRef> = {}): StudioProcessActivityRef {
	return {
		kind: 'statement',
		activityId: 'a1',
		statementId: 'doc1',
		title: 'A document',
		...extra,
	} as StudioProcessActivityRef;
}

const signDocument = {
	statementId: 'doc1',
	statement: 'Rules',
	statementType: StatementType.question,
	isDocument: true,
} as Statement;

describe('signNumbers', () => {
	it('shows who signed, rejected and commented, as live Sign numbers', () => {
		expect(signNumbers({ signed: 12, rejected: 3, commenters: 5 })).toEqual([
			{ value: 12, caption: 'Signed it', source: 'live', tool: 'sign' },
			{ value: 3, caption: 'Rejected it', source: 'live', tool: 'sign' },
			{ value: 5, caption: 'Commented', source: 'live', tool: 'sign' },
		]);
	});

	it('shows nothing until the numbers arrive (no false zeroes)', () => {
		expect(signNumbers(undefined)).toEqual([]);
	});
});

describe('statementTool', () => {
	it('reads a Sign document as Sign', () => {
		expect(statementTool(ref(), signDocument, 'main')).toBe('sign');
	});

	it("lets the link's own tool win", () => {
		expect(statementTool(ref({ tool: 'join' }), signDocument, 'main')).toBe('join');
	});

	it("falls back to the stage's tool while the statement loads", () => {
		expect(statementTool(ref(), undefined, 'outside')).toBe('outside');
	});
});
