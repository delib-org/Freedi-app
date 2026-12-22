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
	classEnterTableTalk: (req: unknown) => classEnterTableTalk(req),
	classSnapshotGame: (req: unknown) => classSnapshotGame(req),
}));
const classSnapshotGame = vi.fn();
const classEnterTableTalk = vi.fn((_req: unknown) => Promise.resolve({}));
const lockSidesAfterMove = vi.fn((_id: string, _key: string) => Promise.resolve());
vi.mock('../classroom/sideLock', () => ({
	lockSidesAfterMove: (id: string, key: string) => lockSidesAfterMove(id, key),
}));
vi.mock('../sentry', () => ({ captureException: vi.fn() }));
vi.mock('../store', () => ({
	setMainStatementSetting: (id: string, patch: unknown) => setMainStatementSetting(id, patch),
	setPowerFollowMe: (id: string, path: string) => setPowerFollowMe(id, path),
}));

import {
	lessonRowActionsOf,
	planFromOldGame,
	restartLesson,
	wakeActionOf,
} from '../lessonRowActions';
import { LESSON_STEP_KEYS, stepFollowMePath } from '../lessonCore';

function mainWith(plan: Record<string, unknown>): void {
	getDoc.mockResolvedValue({
		exists: () => true,
		data: () => ({ statementId: 'm1', statementSettings: { lessonPlan: plan } }),
	});
}

describe('lessonRowActionsOf', () => {
	it('a lesson that has not started can be paused or archived', () => {
		expect(lessonRowActionsOf({ status: 'live', stepIndex: 0 })).toEqual(['pause', 'archive']);
	});

	it('a running lesson can be paused or started again, not archived', () => {
		expect(lessonRowActionsOf({ status: 'live', stepIndex: 3 })).toEqual(['pause', 'restart']);
	});

	it('a paused lesson that has not started can be activated or started again', () => {
		expect(lessonRowActionsOf({ status: 'paused', stepIndex: 0 })).toEqual(['resume', 'restart']);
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

	it('an old game with no plan can become one', () => {
		expect(lessonRowActionsOf({ status: 'ended', stepIndex: 8, planless: true })).toEqual([
			'restart',
			'plan',
			'archive',
		]);
	});
});

describe('planFromOldGame', () => {
	it('leads to the editor, and a retry asks for the same activity', async () => {
		classSnapshotGame.mockRejectedValueOnce(new Error('offline'));
		classSnapshotGame.mockResolvedValueOnce({ planId: 'old', gameId: 'g1' });
		const old = { id: 'old', title: 'המגרש' };

		await expect(planFromOldGame(old)).rejects.toThrow('offline');
		expect(await planFromOldGame(old)).toBe('/t/plans/old/games/g1');
		const [first, second] = classSnapshotGame.mock.calls;
		expect(second).toEqual(first);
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

	it('moves a paused game to step 1 first, then resumes it', async () => {
		mainWith({ steps: [...LESSON_STEP_KEYS], stepIndex: 4, status: 'paused' });
		await restartLesson('m1');
		expect(classSetLessonStatus).toHaveBeenCalledWith({ mainId: 'm1', action: 'resume' });
		expect(setMainStatementSetting.mock.invocationCallOrder[0]).toBeLessThan(
			classSetLessonStatus.mock.invocationCallOrder[0],
		);
		// the step write leaves the stored status alone: the callable is what wakes the game
		const patch = setMainStatementSetting.mock.calls[0][1] as {
			statementSettings: { lessonPlan: Record<string, unknown> };
		};
		expect(patch.statementSettings.lessonPlan).not.toHaveProperty('status');
	});

	it('moves an ended game to step 1 first, then reopens it', async () => {
		mainWith({ steps: [...LESSON_STEP_KEYS], stepIndex: 8, status: 'ended' });
		await restartLesson('m1');
		expect(classSetLessonStatus).toHaveBeenCalledWith({ mainId: 'm1', action: 'reopen' });
		expect(setMainStatementSetting.mock.invocationCallOrder[0]).toBeLessThan(
			classSetLessonStatus.mock.invocationCallOrder[0],
		);
	});

	it('moves the step the way the console does: follow-me, then the side lock check', async () => {
		mainWith({ steps: [...LESSON_STEP_KEYS], stepIndex: 4, status: 'live' });
		await restartLesson('m1');
		expect(lockSidesAfterMove).toHaveBeenCalledWith('m1', LESSON_STEP_KEYS[0]);
		expect(classEnterTableTalk).not.toHaveBeenCalled();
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

	it('a failed step write leaves a standing game standing: it is never woken at its old step', async () => {
		mainWith({ steps: [...LESSON_STEP_KEYS], stepIndex: 4, status: 'paused' });
		setMainStatementSetting.mockRejectedValueOnce(new Error('offline'));
		await expect(restartLesson('m1')).rejects.toThrow('offline');
		expect(classSetLessonStatus).not.toHaveBeenCalled();
		expect(setPowerFollowMe).not.toHaveBeenCalled();
	});

	it('a failed wake reports the failure; the game stands at step 1, not live at its old step', async () => {
		mainWith({ steps: [...LESSON_STEP_KEYS], stepIndex: 4, status: 'ended' });
		classSetLessonStatus.mockRejectedValueOnce(new Error('offline'));
		await expect(restartLesson('m1')).rejects.toThrow('offline');
		expect(setMainStatementSetting).toHaveBeenCalledWith('m1', {
			statementSettings: { lessonPlan: expect.objectContaining({ stepIndex: 0 }) },
		});
	});

	it('refuses a lesson that is gone', async () => {
		getDoc.mockResolvedValue({ exists: () => false, data: () => undefined });
		await expect(restartLesson('m1')).rejects.toThrow();
		expect(setMainStatementSetting).not.toHaveBeenCalled();
	});
});
