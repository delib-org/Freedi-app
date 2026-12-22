import { describe, expect, it } from 'vitest';
import type { RosterStudent } from '../../classroom/consoleHelpers';
import { whoDid } from '../whoDid';

const student = (uid: string): RosterStudent => ({ uid, name: `Name ${uid}` }) as RosterStudent;

describe('who of the class did the task of the step', () => {
	it('counts the students who did, and names the others', () => {
		expect(whoDid(['a', 'b', 'c'].map(student), ['b'])).toEqual({
			done: 1,
			total: 3,
			missing: ['Name a', 'Name c'],
		});
	});

	it('does not count someone who is not in the class any more', () => {
		expect(whoDid([student('a')], ['a', 'gone']).done).toBe(1);
	});

	it('says only how many did while the class is not read yet', () => {
		expect(whoDid(null, ['a', 'b'])).toEqual({ done: 2, total: null, missing: [] });
	});
});
