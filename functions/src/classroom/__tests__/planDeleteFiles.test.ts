import { deletePlan, type PrefixBucket } from '../deleteRemoved/planDelete';
import { FakeFirestore } from './fakeFirestore';

const PLAN = 'plan1';
const TEACHER = 'teacher';

function seed(): FakeFirestore {
	const fake = new FakeFirestore();
	fake.seed(`classPlans/${PLAN}`, {
		planId: PLAN,
		title: 'The yard',
		ownerUid: TEACHER,
		createdAt: 1,
		lastUpdate: 1,
		removedAt: 2,
		coverUrl: 'https://x/c.webp',
		coverPath: `classPlans/${PLAN}/cover-ai-5.webp`,
	});

	return fake;
}

/** Trello uN2nIiDM: a plan deleted for good takes its AI cover pictures with it. */
describe('deletePlan and its cover files', () => {
	it('deletes every file under the plan prefix after the documents', async () => {
		const fake = seed();
		const deleteFiles = jest.fn(async () => undefined);
		const bucket: PrefixBucket = { deleteFiles };

		await deletePlan(fake.asFirestore(), TEACHER, PLAN, Date.now, () => bucket);

		expect(deleteFiles).toHaveBeenCalledWith({ prefix: `classPlans/${PLAN}/` });
		expect(fake.read(`classPlans/${PLAN}`)).toBeUndefined();
	});

	it('logs a storage error and still finishes the delete', async () => {
		const fake = seed();
		const bucket: PrefixBucket = {
			deleteFiles: jest.fn(async () => {
				throw new Error('storage down');
			}),
		};
		const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);

		await expect(
			deletePlan(fake.asFirestore(), TEACHER, PLAN, Date.now, () => bucket),
		).resolves.toBeUndefined();

		expect(fake.read(`classPlans/${PLAN}`)).toBeUndefined();
		expect(errors).toHaveBeenCalled();
		errors.mockRestore();
	});

	it('does not touch storage when the plan was already gone', async () => {
		const deleteFiles = jest.fn(async () => undefined);

		await deletePlan(new FakeFirestore().asFirestore(), TEACHER, PLAN, Date.now, () => ({
			deleteFiles,
		}));

		expect(deleteFiles).not.toHaveBeenCalled();
	});
});
