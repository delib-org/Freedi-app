import { beforeEach, describe, expect, it, vi } from 'vitest';

const setCustomDisplayName = vi.fn();
const classSaveName = vi.fn(async (req: { name: string }) => ({ name: req.name }));
const ensureMemberSubscription = vi.fn(async (): Promise<void> => undefined);

vi.mock('@/lib/store', () => ({ setCustomDisplayName }));
vi.mock('@/lib/classroom/api', () => ({
	classSaveName,
	isNameTaken: (error: Error) => error.message === 'taken',
}));
vi.mock('@/lib/classroom/studentWrites', () => ({ ensureMemberSubscription }));

const { saveMyName } = await import('../saveName');

/** Trello dZQmKXRY: a failed save must not leave a stored name that closes the form. */
describe('saveMyName', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
	});

	it('joins the lesson, asks the server, and keeps the saved name on the device', async () => {
		await saveMyName('main', '  Dana ');
		expect(ensureMemberSubscription).toHaveBeenCalledWith('main');
		expect(classSaveName).toHaveBeenCalledWith({ mainId: 'main', name: 'Dana' });
		expect(setCustomDisplayName).toHaveBeenCalledWith('Dana');
	});

	it('a failed or refused save rejects and stores no device name, so the form stays up', async () => {
		for (const reason of ['offline', 'taken']) {
			classSaveName.mockRejectedValueOnce(new Error(reason));
			await expect(saveMyName('main', 'Dana')).rejects.toThrow(reason);
		}
		expect(setCustomDisplayName).not.toHaveBeenCalled();
	});
});
