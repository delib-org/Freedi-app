import { describe, expect, it } from 'vitest';
import { FILTER_NO_CLASS } from '@/lib/planTree';
import type { SchoolClass, TeacherSchool } from '@/lib/teacherClasses';
import type { ClassGroup } from '@/lib/teacherHomeLists';
import { classCardsOf, newClassErrorOf, schoolForNewClass } from '../classDeskLogic';

const group = (id: string, name: string, count = 1): ClassGroup => ({ id, name, count, lastAt: 5 });
const schoolClass = (classId: string, name: string, archived = false): SchoolClass => ({
	classId,
	name,
	schoolId: 's1',
	archived,
});
const schools: TeacherSchool[] = [
	{ schoolId: 's1', name: 'Alon' },
	{ schoolId: 's2', name: 'Oren' },
];

describe('classCardsOf', () => {
	it('adds a card for a school class that has no game yet', () => {
		const cards = classCardsOf(
			[group('c1', 'ט1')],
			[schoolClass('c1', 'ט1'), schoolClass('c2', 'ט2')],
		);
		expect(cards.map((c) => [c.id, c.count])).toEqual([
			['c1', 1],
			['c2', 0],
		]);
	});

	it('drops an archived class even when it has games', () => {
		const cards = classCardsOf(
			[group('c1', 'ט1'), group('c2', 'ט2')],
			[schoolClass('c1', 'ט1', true)],
		);
		expect(cards.map((c) => c.id)).toEqual(['c2']);
	});

	it('shows a school class by its name today, not the name its last game kept', () => {
		const cards = classCardsOf([group('c1', 'ט1')], [schoolClass('c1', 'ט1 מדעים')]);
		expect(cards[0].name).toBe('ט1 מדעים');
	});

	it('keeps a class of her own and keeps "no class" last', () => {
		const cards = classCardsOf(
			[group('own:x', 'חוג'), group(FILTER_NO_CLASS, '')],
			[schoolClass('c9', 'י2')],
		);
		expect(cards.map((c) => c.id)).toEqual(['own:x', 'c9', FILTER_NO_CLASS]);
	});

	it("with no school classes returns the games' classes as they are", () => {
		const fromGames = [group('own:x', 'חוג')];
		expect(classCardsOf(fromGames, [])).toEqual(fromGames);
	});
});

describe('newClassErrorOf', () => {
	it('asks for a name first', () => {
		expect(newClassErrorOf('   ', 's1', schools)).toBe('name');
	});

	it('asks for the school only when she has more than one', () => {
		expect(newClassErrorOf('ט3', '', schools)).toBe('school');
		expect(newClassErrorOf('ט3', 'other', schools)).toBe('school');
		expect(newClassErrorOf('ט3', '', [schools[0]])).toBeNull();
		expect(newClassErrorOf('ט3', 's2', schools)).toBeNull();
	});
});

describe('schoolForNewClass', () => {
	it('is her only school, or the one she chose', () => {
		expect(schoolForNewClass('', [schools[0]])).toBe('s1');
		expect(schoolForNewClass('s2', schools)).toBe('s2');
		expect(schoolForNewClass('', schools)).toBeUndefined();
	});
});
