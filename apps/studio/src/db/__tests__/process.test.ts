import { describe, it, expect } from 'vitest';
import {
	StatementType,
	type OrganizationActivity,
	type Statement,
	type StudioProcess,
} from '@freedi/shared-types';
import {
	buildProcessView,
	byRecentActivity,
	selectProcessEntries,
} from '@/process/processSelectors';

const ORG = 'org-1';

function top(id: string, organizationId: string = ORG): Statement {
	return {
		statementId: id,
		statement: `Question ${id}`,
		statementType: StatementType.question,
		parentId: 'top',
		topParentId: id,
		organizationId,
		createdAt: 1,
		lastUpdate: 1,
	} as Statement;
}

function link(statementId: string, viaProcess?: string): OrganizationActivity {
	return {
		activityId: `${ORG}--${statementId}`,
		organizationId: ORG,
		statementId,
		statementTitle: `Question ${statementId}`,
		addedBy: 'a',
		addedByDisplayName: 'A',
		addedAt: 1,
		lastUpdate: 1,
		...(viaProcess ? { viaProcess } : {}),
	} as OrganizationActivity;
}

function stageHolding(activityId: string): StudioProcess['stages'][number] {
	return {
		stageId: `s_${activityId}`,
		name: 'S',
		tool: 'sign',
		state: 'open',
		sourceStageIds: [],
		keyNumbers: [],
		outsideLinks: [],
		activities: [
			{
				kind: 'statement',
				activityId,
				statementId: activityId,
				title: 'T',
				addedBy: 'a',
				addedAt: 1,
			},
		],
	};
}

function stored(
	processId: string,
	extra: Partial<StudioProcess> = {},
	activityIds: string[] = [],
): StudioProcess {
	return {
		processDocId: `${ORG}--${processId}`,
		organizationId: ORG,
		processId,
		name: `Process ${processId}`,
		status: 'running',
		stages: activityIds.map(stageHolding),
		activityIds,
		createdBy: 'a',
		createdAt: 1,
		lastUpdate: 1,
		version: 1,
		...extra,
	};
}

const ids = (entries: ReturnType<typeof selectProcessEntries>) =>
	entries.map((entry) => entry.processId);

describe('selectProcessEntries (the useProcessList filter)', () => {
	it('lists owned tops and link records made as board items', () => {
		const entries = selectProcessEntries({
			ownedTops: [top('q1')],
			links: [link('q2')],
			linkedTops: [top('q2', 'other-org')],
			stored: [],
		});

		expect(ids(entries)).toEqual(['q1', 'q2']);
		expect(entries[1].link?.statementId).toBe('q2');
	});

	it('leaves out link records a stage link made (viaProcess)', () => {
		const entries = selectProcessEntries({
			ownedTops: [],
			links: [link('q2', 'q1'), link('q3')],
			linkedTops: [top('q2', 'other-org'), top('q3', 'other-org')],
			stored: [],
		});

		expect(ids(entries)).toEqual(['q3']);
	});

	it('does not list an owned top twice when it also has a link record', () => {
		const entries = selectProcessEntries({
			ownedTops: [top('q1')],
			links: [link('q1'), link('q1')],
			linkedTops: [],
			stored: [],
		});

		expect(ids(entries)).toEqual(['q1']);
	});

	it('leaves out ids that sit inside a stage of ANOTHER process', () => {
		const holder = stored('p1', {}, ['q2']);
		const entries = selectProcessEntries({
			ownedTops: [top('p1'), top('q2')],
			links: [link('q3')],
			linkedTops: [top('q3', 'other-org')],
			stored: [holder, stored('q3', {}, ['q3'])],
		});

		// q2 is absorbed by p1; q3 holds itself, which does not count.
		expect(ids(entries)).toEqual(['p1', 'q3']);
	});

	it('leaves out archived processes', () => {
		const entries = selectProcessEntries({
			ownedTops: [top('q1'), top('q2')],
			links: [],
			linkedTops: [],
			stored: [stored('q2', { archived: true })],
		});

		expect(ids(entries)).toEqual(['q1']);
	});

	it('attaches the stored document to its entry', () => {
		const doc = stored('q1', { name: 'Given name' });
		const [entry] = selectProcessEntries({
			ownedTops: [top('q1')],
			links: [],
			linkedTops: [],
			stored: [doc],
		});

		expect(entry.stored).toBe(doc);
	});

	it('keeps a linked entry whose statement has not loaded yet, with top null', () => {
		const entries = selectProcessEntries({
			ownedTops: [],
			links: [link('q2')],
			linkedTops: [],
			stored: [],
		});

		expect(entries[0].top).toBeNull();
	});
});

describe('buildProcessView', () => {
	it("returns null when the top is not the organization's", () => {
		const view = buildProcessView({
			organizationId: ORG,
			stored: null,
			top: top('q1', 'other-org'),
			children: [],
			link: null,
		});

		expect(view).toBeNull();
	});

	it('does not count a stage-link record as a board item', () => {
		const view = buildProcessView({
			organizationId: ORG,
			stored: null,
			top: top('q1', 'other-org'),
			children: [],
			link: link('q1', 'p1'),
		});

		expect(view).toBeNull();
	});

	it('shows an owned top with no document as a derived process', () => {
		const view = buildProcessView({
			organizationId: ORG,
			stored: null,
			top: top('q1'),
			children: [],
			link: null,
		});

		expect(view?.processId).toBe('q1');
		expect(view?.organizationId).toBe(ORG);
	});

	it('shows a linked board item', () => {
		const view = buildProcessView({
			organizationId: ORG,
			stored: null,
			top: top('q1', 'other-org'),
			children: [],
			link: link('q1'),
		});

		expect(view?.processId).toBe('q1');
	});

	it('returns the stored document while the top has not loaded', () => {
		const doc = stored('q1');

		expect(
			buildProcessView({ organizationId: ORG, stored: doc, top: null, children: [], link: null }),
		).toBe(doc);
	});
});

describe('byRecentActivity', () => {
	it('puts the most recently updated first, ties by name', () => {
		const a = stored('a', { name: 'A', lastUpdate: 5 });
		const b = stored('b', { name: 'B', lastUpdate: 9 });
		const c = stored('c', { name: 'C', lastUpdate: 5 });

		expect([c, b, a].sort(byRecentActivity).map((p) => p.processId)).toEqual(['b', 'a', 'c']);
	});
});
