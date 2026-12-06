import { describe, it, expect } from 'vitest';
import { STUDIO_STAGE_ID_PATTERN, type StudioProcessResolvedRef } from '@freedi/shared-types';
import {
	buildStagePatch,
	checkLinks,
	classifyLinkFailure,
	dateInputToMs,
	draftFromStage,
	emptyDraft,
	firstLine,
	formatDateRange,
	isDraftSavable,
	mintStageId,
	msToDateInput,
	refusalKey,
} from '../stageDraft';
import { makeStage } from './fixtures';

function resolved(overrides: Partial<StudioProcessResolvedRef>): StudioProcessResolvedRef {
	return {
		kind: 'statement',
		activityId: 'a1',
		title: 'Doc',
		tool: 'sign',
		allowed: true,
		...overrides,
	};
}

describe('mintStageId', () => {
	it('matches the stage id pattern and is different every time', () => {
		const ids = Array.from({ length: 50 }, () => mintStageId());

		expect(ids.every((id) => STUDIO_STAGE_ID_PATTERN.test(id))).toBe(true);
		expect(new Set(ids).size).toBe(ids.length);
	});
});

describe('draft', () => {
	it('starts empty with the sources ticked in advance', () => {
		const draft = emptyDraft(['prev']);

		expect(draft.sourceStageIds).toEqual(['prev']);
		expect(isDraftSavable(draft)).toBe(false);
	});

	it('needs a name and at least one tool, nothing more', () => {
		expect(isDraftSavable({ ...emptyDraft([]), name: ' Round ', tools: ['join'] })).toBe(true);
		expect(isDraftSavable({ ...emptyDraft([]), name: 'Round', tools: ['tables', 'join'] })).toBe(
			true,
		);
		expect(isDraftSavable({ ...emptyDraft([]), name: 'Round', tools: [] })).toBe(false);
		expect(isDraftSavable({ ...emptyDraft([]), name: '  ', tools: ['join'] })).toBe(false);
	});

	it('is read back from a stage', () => {
		const draft = draftFromStage(
			makeStage({ name: 'S', purpose: 'decide', audience: 'All', sourceStageIds: ['x'] }),
		);

		expect(draft).toMatchObject({
			name: 'S',
			purpose: 'decide',
			audience: 'All',
			sourceStageIds: ['x'],
		});
	});

	it('round-trips a date through the input format', () => {
		const ms = dateInputToMs('2026-12-06');

		expect(ms).toBeDefined();
		expect(msToDateInput(ms)).toBe('2026-12-06');
		expect(dateInputToMs('')).toBeUndefined();
		expect(msToDateInput(undefined)).toBe('');
	});
});

describe('buildStagePatch', () => {
	const draft = {
		...emptyDraft(['prev']),
		name: ' Round ',
		tools: ['tables' as const, 'join' as const],
	};

	it('on create sends only what was filled in', () => {
		const patch = buildStagePatch(draft, 'create');

		expect(patch).toMatchObject({
			name: 'Round',
			tools: ['tables', 'join'],
			sourceStageIds: ['prev'],
		});
		expect(patch.audience).toBeUndefined();
		expect(patch.startsAt).toBeUndefined();
	});

	it('on edit sends null for an emptied optional field, so the server clears it', () => {
		const patch = buildStagePatch({ ...draft, audience: '' }, 'edit');

		expect(patch.audience).toBeNull();
		expect(patch.startsAt).toBeNull();
	});

	it('leaves the processing note out when no source is ticked', () => {
		const patch = buildStagePatch({ ...draft, sourceStageIds: [], processingNote: 'x' }, 'create');

		expect(patch.processingNote).toBeUndefined();
	});
});

describe('checkLinks', () => {
	it('accepts links of one tool', () => {
		const result = checkLinks([resolved({ activityId: 'a' }), resolved({ activityId: 'b' })]);

		expect(result.tools).toEqual(['sign']);
		expect(result.linkable).toHaveLength(2);
	});

	it('accepts links of several tools: each tool is ticked, nothing is refused', () => {
		const result = checkLinks([
			resolved({ activityId: 'a', tool: 'tables' }),
			resolved({ activityId: 'b', tool: 'join', title: 'Session' }),
		]);

		expect(result.tools).toEqual(['tables', 'join']);
		expect(result.linkable).toHaveLength(2);
		expect(result.refused).toHaveLength(0);
	});

	it('keeps refused links apart', () => {
		const result = checkLinks([resolved({ allowed: false, reason: 'not-found', title: '' })]);

		expect(result.refused).toHaveLength(1);
		expect(result.tools).toEqual([]);
	});
});

describe('refusalKey', () => {
	it.each([
		['not-found', 'process.refuse.notFound'],
		['not-in-organization', 'process.refuse.notInOrganization'],
		['unsupported', 'process.refuse.unsupported'],
		['not-teacher', 'process.refuse.notTeacher'],
		['not-host', 'process.refuse.notHost'],
		['no-questions', 'process.refuse.noQuestions'],
		[undefined, 'process.refuse.generic'],
		['something-new', 'process.refuse.generic'],
	])('%s → %s', (reason, key) => {
		expect(refusalKey(reason)).toBe(key);
	});
});

describe('classifyLinkFailure', () => {
	it('offers a move when the activity sits in another stage', () => {
		const error = { code: 'functions/already-exists', details: { stageId: 's2', activityId: 'a' } };

		expect(classifyLinkFailure(error)).toEqual({
			kind: 'inOtherStage',
			stageId: 's2',
			activityId: 'a',
		});
	});

	it('reads the reason of a refusal', () => {
		expect(
			classifyLinkFailure({
				code: 'functions/permission-denied',
				details: { kind: 'statement', id: 'x', reason: 'not-teacher' },
			}),
		).toEqual({ kind: 'refused', reason: 'not-teacher' });
		expect(
			classifyLinkFailure({
				code: 'functions/failed-precondition',
				details: { reason: 'wrong-tool' },
			}),
		).toEqual({ kind: 'refused', reason: 'wrong-tool' });
		expect(classifyLinkFailure({ code: 'functions/not-found' })).toEqual({
			kind: 'refused',
			reason: 'not-found',
		});
	});

	it('does not guess for anything else', () => {
		expect(classifyLinkFailure(new Error('boom'))).toEqual({ kind: 'unknown' });
	});
});

describe('reading a stage on a row', () => {
	it('takes the first non-empty line', () => {
		expect(firstLine('\n  \nWe learned this\nand that')).toBe('We learned this');
		expect(firstLine(undefined)).toBe('');
	});

	it('formats no dates, one date, or a range', () => {
		const a = new Date(2026, 11, 3).getTime();
		const b = new Date(2026, 11, 10).getTime();

		expect(formatDateRange(undefined, undefined, 'en')).toBe('');
		expect(formatDateRange(a, undefined, 'en')).toContain('3');
		expect(formatDateRange(a, b, 'en')).toContain('–');
	});
});
