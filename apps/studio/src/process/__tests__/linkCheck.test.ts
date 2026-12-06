import { describe, it, expect } from 'vitest';
import type { StudioProcessResolvedRef, StudioProcessStage } from '@freedi/shared-types';
import { checkLinkSet, linkFailureOf } from '../linkCheck';

function stage(overrides: Partial<StudioProcessStage> = {}): StudioProcessStage {
	return {
		stageId: 'stage-one',
		name: 'One',
		tool: 'join',
		state: 'planned',
		sourceStageIds: [],
		keyNumbers: [],
		activities: [],
		outsideLinks: [],
		...overrides,
	};
}

function resolved(
	activityId: string,
	overrides: Partial<StudioProcessResolvedRef> = {},
): StudioProcessResolvedRef {
	return {
		kind: 'statement',
		activityId,
		title: `Title ${activityId}`,
		tool: 'join',
		allowed: true,
		...overrides,
	};
}

describe('checkLinkSet', () => {
	it('accepts a set of the stage’s own tool', () => {
		const check = checkLinkSet(stage(), [stage()], [resolved('a'), resolved('b')]);

		expect(check).toMatchObject({ ok: true, toolToSet: null, needsMove: [], problems: [] });
	});

	it('names each refusal by its reason and blocks the whole set', () => {
		const check = checkLinkSet(
			stage(),
			[stage()],
			[
				resolved('a'),
				resolved('b', { allowed: false, reason: 'not-found' }),
				resolved('c', { allowed: false, reason: 'not-in-organization' }),
				resolved('d', { allowed: false, reason: 'not-teacher' }),
				resolved('e', { allowed: false, reason: 'not-host' }),
				resolved('f', { allowed: false, reason: 'no-questions' }),
			],
		);

		expect(check.ok).toBe(false);
		expect(check.problems.map((p) => p.index)).toEqual([1, 2, 3, 4, 5]);
		const keys = check.problems.map((p) => (p.kind === 'refused' ? p.reasonKey : ''));
		expect(new Set(keys).size).toBe(5);
		expect(keys[4]).toBe('That survey has no title or questions yet.');
	});

	it('refuses a mixed set and names the odd one out', () => {
		const check = checkLinkSet(
			stage(),
			[stage()],
			[resolved('a'), resolved('b', { tool: 'class' }), resolved('c')],
		);

		expect(check.ok).toBe(false);
		expect(check.problems).toEqual([{ kind: 'mixed', index: 1 }]);
	});

	it('sets the tool first when the stage is empty and the whole set is of one other tool', () => {
		const check = checkLinkSet(stage(), [stage()], [resolved('a', { tool: 'sign' })]);

		expect(check).toMatchObject({ ok: true, toolToSet: 'sign' });
	});

	it('refuses another tool when the stage already holds activities', () => {
		const held = stage({
			activities: [
				{
					kind: 'statement',
					activityId: 'x',
					statementId: 'x',
					title: 'x',
					addedBy: 'u',
					addedAt: 1,
				},
			],
		});
		const check = checkLinkSet(held, [held], [resolved('a', { tool: 'sign' })]);

		expect(check.ok).toBe(false);
		expect(check.toolToSet).toBeNull();
		expect(check.problems).toEqual([{ kind: 'wrongTool', index: 0 }]);
	});

	it('offers a move for an activity that sits in another stage, without blocking', () => {
		const other = stage({
			stageId: 'stage-two',
			name: 'Two',
			activities: [
				{
					kind: 'statement',
					activityId: 'a',
					statementId: 'a',
					title: 'a',
					addedBy: 'u',
					addedAt: 1,
				},
			],
		});
		const check = checkLinkSet(stage(), [stage(), other], [resolved('a')]);

		expect(check.ok).toBe(true);
		expect(check.needsMove).toEqual([0]);
		expect(check.problems[0]).toMatchObject({ kind: 'inOtherStage', stageName: 'Two' });
	});

	it('waits for a lookup that has not answered yet', () => {
		const check = checkLinkSet(stage(), [stage()], [resolved('a'), undefined]);

		expect(check.ok).toBe(true);
	});

	it('checks twelve links from one paste as one set', () => {
		const twelve = Array.from({ length: 12 }, (_, i) => resolved(`t${i}`));

		expect(checkLinkSet(stage(), [stage()], twelve)).toMatchObject({ ok: true, problems: [] });
	});
});

describe('linkFailureOf', () => {
	it('reads already-exists as a move to offer', () => {
		expect(
			linkFailureOf({
				code: 'functions/already-exists',
				details: { stageId: 'stage-two', activityId: 'a' },
			}),
		).toEqual({ kind: 'move', stageId: 'stage-two', activityId: 'a' });
	});

	it('reads a refusal with its reason, and wrong-tool', () => {
		expect(
			linkFailureOf({
				code: 'functions/permission-denied',
				details: { id: 'q', reason: 'not-teacher' },
			}),
		).toEqual({
			kind: 'refused',
			id: 'q',
			reasonKey: 'Only the lesson’s own teacher can link it.',
		});
		expect(
			linkFailureOf({
				code: 'functions/failed-precondition',
				details: { id: 'q', reason: 'wrong-tool' },
			}),
		).toEqual({ kind: 'wrongTool', id: 'q' });
	});

	it('does not guess at anything else', () => {
		expect(linkFailureOf(new Error('boom'))).toEqual({ kind: 'unknown' });
		expect(linkFailureOf(null)).toEqual({ kind: 'unknown' });
	});
});
