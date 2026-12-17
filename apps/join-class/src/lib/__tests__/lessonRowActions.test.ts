import { beforeEach, describe, expect, it, vi } from 'vitest';

const getDoc = vi.fn();
const classSetLessonStatus = vi.fn((_req: unknown) => Promise.resolve({}));
const setMainStatementSetting = vi.fn((_id: string, _patch: unknown) => Promise.resolve());
const setPowerFollowMe = vi.fn((_id: string, _path: string) => Promise.resolve());

vi.mock('../firebase', () => ({
	db: {},
	doc: (_db: unknown, collection: string, id: string) => ({ path: `${collection}/${id}` }),
	getDoc: (ref: unknown) => getDoc(ref),
}));
vi.mock('../classroom/api', () => ({
	classSetLessonStatus: (req: unknown) => classSetLessonStatus(req),
}));
vi.mock('../store', () => ({
	setMainStatementSetting: (id: string, patch: unknown) => setMainStatementSetting(id, patch),
	setPowerFollowMe: (id: string, path: string) => setPowerFollowMe(id, path),
}));

import { lessonRowActionsOf, restartLesson, wakeActionOf } from '../lessonRowActions';
import { LESSON_STEP_KEYS, stepFollowMePath } from '../lessonCore';

function mainWith(plan: Record<string, unknown>): void {
	getDoc.mockResolvedValue({
		exists: () => true,
		data: () => ({ statementId: 'm1', statementSettings: { lessonPlan: plan } }),
	});
}

describe('lessonRowActionsOf', () => {
	it('a lesson that has not started can only be archived', () => {
		expect(lessonRowActionsOf({ status: 'live', stepIndex: 0 })).toEqual(['archive']);
	});

	it('a running lesson can be paused or started again, not archived', () => {
		expect(lessonRowActionsOf({ status: 'live', stepIndex: 3 })).toEqual(['pause', 'restart']);
	});

	it('a paused lesson can be resumed or started again', () => {
		expect(lessonRowActionsOf({ status: 'paused', stepIndex: 3 })).toEqual(['resume', 'restart']);
	});

	it('a lesson left open to students can only be started again', () => {
		expect(lessonRowActionsOf({ status: 'open', stepIndex: 8 })).toEqual(['restart']);
	});

	it('an ended lesson can be started again or archived', () => {
		expect(lessonRowActionsOf({ status: 'ended', stepIndex: 8 })).toEqual(['restart', 'archive']);
	});

	it('an ended lesson that never left step 1 still offers both', () => {
		expect(lessonRowActionsOf({ status: 'ended', stepIndex: 0 })).toEqual(['restart', 'archive']);
	});
});

describe('wakeActionOf', () => {
	it('names the status move a standing lesson needs first', () => {
		expect(wakeActionOf('paused')).toBe('resume');
		expect(wakeActionOf('ended')).toBe('reopen');
		expect(wakeActionOf('live')).toBeNull();
		expect(wakeActionOf('open')).toBeNull();
	});
});

describe('restartLesson', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('moves a running lesson to the first step and sends the class there', async () => {
		mainWith({ steps: [...LESSON_STEP_KEYS], stepIndex: 4, status: 'live' });
		await restartLesson('m1');
		expect(classSetLessonStatus).not.toHaveBeenCalled();
		expect(setMainStatementSetting).toHaveBeenCalledWith('m1', {
			statementSettings: {
				lessonPlan: expect.objectContaining({ stepIndex: 0, steps: [...LESSON_STEP_KEYS] }),
			},
		});
		expect(setPowerFollowMe).toHaveBeenCalledWith(
			'm1',
			stepFollowMePath('m1', LESSON_STEP_KEYS[0]),
		);
	});

	it('resumes a paused lesson before the step moves', async () => {
		mainWith({ steps: [...LESSON_STEP_KEYS], stepIndex: 4, status: 'paused' });
		await restartLesson('m1');
		expect(classSetLessonStatus).toHaveBeenCalledWith({ mainId: 'm1', action: 'resume' });
		expect(classSetLessonStatus.mock.invocationCallOrder[0]).toBeLessThan(
			setMainStatementSetting.mock.invocationCallOrder[0],
		);
	});

	it('reopens an ended lesson before the step moves', async () => {
		mainWith({ steps: [...LESSON_STEP_KEYS], stepIndex: 8, status: 'ended' });
		await restartLesson('m1');
		expect(classSetLessonStatus).toHaveBeenCalledWith({ mainId: 'm1', action: 'reopen' });
	});

	it('a lesson left open becomes live again with the move', async () => {
		mainWith({ steps: [...LESSON_STEP_KEYS], stepIndex: 8, status: 'open' });
		await restartLesson('m1');
		expect(classSetLessonStatus).not.toHaveBeenCalled();
		expect(setMainStatementSetting).toHaveBeenCalledWith('m1', {
			statementSettings: { lessonPlan: expect.objectContaining({ stepIndex: 0, status: 'live' }) },
		});
	});

	it("keeps an old lesson's own shorter list of steps", async () => {
		const old = LESSON_STEP_KEYS.filter((key) => key !== 'allProposals');
		mainWith({ steps: old, stepIndex: 5, status: 'live' });
		await restartLesson('m1');
		expect(setMainStatementSetting).toHaveBeenCalledWith('m1', {
			statementSettings: { lessonPlan: expect.objectContaining({ steps: old, stepIndex: 0 }) },
		});
	});

	it('does not move the step when the status move fails', async () => {
		mainWith({ steps: [...LESSON_STEP_KEYS], stepIndex: 4, status: 'paused' });
		classSetLessonStatus.mockRejectedValueOnce(new Error('offline'));
		await expect(restartLesson('m1')).rejects.toThrow('offline');
		expect(setMainStatementSetting).not.toHaveBeenCalled();
	});

	it('refuses a lesson that is gone', async () => {
		getDoc.mockResolvedValue({ exists: () => false, data: () => undefined });
		await expect(restartLesson('m1')).rejects.toThrow();
		expect(setMainStatementSetting).not.toHaveBeenCalled();
	});
});
