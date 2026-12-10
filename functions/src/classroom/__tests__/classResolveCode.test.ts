import { resolveCode } from '../fn_classResolveCode';
import { ClassroomError } from '../classroomErrors';
import { FakeFirestore } from './fakeFirestore';

/** classResolveCode: the lesson behind a six-digit code, for students (audit S9). */
describe('classResolveCode', () => {
	function room(): FakeFirestore {
		const fake = new FakeFirestore();
		fake.seed('classCodes/123456', { mainId: 'lesson1', createdAt: 1 });
		fake.seed('statements/lesson1', {
			statementId: 'lesson1',
			statementSettings: { lessonPlan: { steps: ['waiting'], stepIndex: 0 } },
		});

		return fake;
	}

	it('answers the lesson of a known code', async () => {
		await expect(resolveCode(room().asFirestore(), { code: '123456' })).resolves.toEqual({
			mainId: 'lesson1',
		});
	});

	it('answers null for an unknown code', async () => {
		await expect(resolveCode(room().asFirestore(), { code: '654321' })).resolves.toEqual({
			mainId: null,
		});
	});

	it('refuses anything but six digits before any read', async () => {
		for (const code of ['12345', '1234567', 'abcdef', '12/456', '', undefined]) {
			await expect(
				resolveCode(room().asFirestore(), { code } as unknown as { code: string }),
			).rejects.toBeInstanceOf(ClassroomError);
		}
	});
});
