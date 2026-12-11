import { describe, it, expect } from 'vitest';
import type { StudioProcessActivityRef } from '@freedi/shared-types';
import { studioHrefsOf } from '../activityHrefs';

const BASE = '/orgs/o/processes/p';

const statementRef: StudioProcessActivityRef = {
	kind: 'statement',
	activityId: 'q1',
	statementId: 'q1',
	title: 'Q',
	addedBy: 'u',
	addedAt: 1,
};
const surveyRef: StudioProcessActivityRef = {
	kind: 'survey',
	activityId: 'h1',
	surveyId: 's1',
	statementId: 'h1',
	questionIds: ['h1'],
	title: 'S',
	addedBy: 'u',
	addedAt: 1,
};
const tableRef: StudioProcessActivityRef = {
	kind: 'tableAssignment',
	activityId: 't1',
	tableAssignmentId: 't1',
	title: 'T',
	addedBy: 'u',
	addedAt: 1,
};

describe('studioHrefsOf', () => {
	it('offers results for a survey', () => {
		expect(studioHrefsOf(surveyRef, 'massConsensus', BASE)).toEqual({
			results: `${BASE}/results/h1`,
		});
	});

	it('offers results for a Freedi or Mass Consensus statement', () => {
		expect(studioHrefsOf(statementRef, 'main', BASE)).toEqual({ results: `${BASE}/results/q1` });
		expect(studioHrefsOf(statementRef, 'massConsensus', BASE)).toEqual({
			results: `${BASE}/results/q1`,
		});
	});

	it('offers both the run view and the results for a Join session', () => {
		expect(studioHrefsOf(statementRef, 'join', BASE)).toEqual({
			run: `${BASE}/run/q1`,
			results: `${BASE}/results/q1`,
		});
	});

	it('offers nothing for Sign, Class, Tables or outside the apps', () => {
		expect(studioHrefsOf(statementRef, 'sign', BASE)).toEqual({});
		expect(studioHrefsOf(statementRef, 'class', BASE)).toEqual({});
		expect(studioHrefsOf(statementRef, 'outside', BASE)).toEqual({});
		expect(studioHrefsOf(tableRef, 'tables', BASE)).toEqual({});
	});
});
