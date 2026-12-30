import { tableAssignmentNameKey } from '@freedi/shared-types';

/** Pure: matching the name a returning student asks for against the names in the game. */

export interface NamedStudent {
	uid: string;
	name: string;
	joinedAt?: number;
}

/** Of two identities of one student, the one who came in first stays; null when unknown. */
export function whoStays(one: NamedStudent, other: NamedStudent): NamedStudent | null {
	const [a, b] = [one.joinedAt, other.joinedAt];
	if (a === undefined || b === undefined || a === b) return null;

	return a < b ? one : other;
}

/** The one student who has exactly this name, or null when none or several do. */
export function onlyMatch(students: readonly NamedStudent[], name: string): NamedStudent | null {
	const key = tableAssignmentNameKey(name);
	const found = students.filter((student) => tableAssignmentNameKey(student.name) === key);

	return found.length === 1 ? found[0] : null;
}

const SAME = 0;
const CONTAINS = 1;
const SHARES_A_WORD = 2;
const OTHER = 3;

function distance(key: string, other: string): number {
	if (key === other) return SAME;
	if (key.includes(other) || other.includes(key)) return CONTAINS;
	const words = new Set(key.split(' '));

	return other.split(' ').some((word) => words.has(word)) ? SHARES_A_WORD : OTHER;
}

/** The names that look most like the one asked for, first; then all by name. */
export function closestFirst(students: readonly NamedStudent[], name: string): NamedStudent[] {
	const key = tableAssignmentNameKey(name);
	const near = ({ name: other }: NamedStudent): number =>
		distance(key, tableAssignmentNameKey(other));

	return [...students].sort((a, b) => near(a) - near(b) || a.name.localeCompare(b.name));
}
