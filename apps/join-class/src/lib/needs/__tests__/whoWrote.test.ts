import { describe, expect, it } from 'vitest';
import type { RosterStudent } from '../../classroom/consoleHelpers';
import type { RawNeed } from '../rawNeeds';
import { whoWrote } from '../whoWrote';

const student = (uid: string): RosterStudent => ({ uid, name: `Name ${uid}` }) as RosterStudent;
const wrote = (uid: string): RawNeed => ({ need: { uid } }) as RawNeed;

describe('who of the class wrote a need', () => {
	it('counts the students who wrote, and names the others', () => {
		expect(whoWrote(['a', 'b', 'c'].map(student), [wrote('b')])).toEqual({
			sent: 1,
			total: 3,
			missing: ['Name a', 'Name c'],
		});
	});

	it('does not count a need of someone who is not in the class any more', () => {
		expect(whoWrote([student('a')], [wrote('a'), wrote('gone')]).sent).toBe(1);
	});

	it('says only how many came while the class is not read yet', () => {
		expect(whoWrote(null, [wrote('a'), wrote('b')])).toEqual({ sent: 2, total: null, missing: [] });
	});
});
