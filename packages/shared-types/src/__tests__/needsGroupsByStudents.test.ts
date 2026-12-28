import { lessonFromSnapshot, snapshotFromLesson } from '../models/classroom/classGameSnapshot';
import { ClassGameSnapshotSchema } from '../models/classroom/classPlanModel';
import {
	GROUPS_BY,
	NEEDS_DEFAULT_RULES,
	WORK_STATUS,
	buildNeedsPlan,
	groupsAreClosed,
	needsRulesOf,
	opensGroups,
	seatsLatecomers,
} from '../models/classroom/needs';
import type { ClassNeedsGame } from '../models/classroom/needs';
import { parse } from 'valibot';

const snapshot = (groupsBy?: string) =>
	parse(ClassGameSnapshotSchema, {
		questions: [],
		paragraphs: [],
		introVideos: [],
		settings: { classGameKind: 'needs', ...(groupsBy ? { groupsBy } : {}) },
	});

const plan = (groupsBy?: string) => buildNeedsPlan(snapshot(groupsBy));
const stepOf = (type: string): number => plan().steps.findIndex((step) => step.type === type);

type Seating = Parameters<typeof seatsLatecomers>[0];
const at = (type: string, change: Partial<Seating> = {}): Seating => ({
	plan: plan(GROUPS_BY.students),
	stepIndex: stepOf(type),
	groups: [{ tableId: 'm--1', n: 1, nameIndex: 0, size: 1 }],
	...change,
});

describe('who divides the class', () => {
	it('keeps the rule from the settings to the plan of the game', () => {
		expect(plan(GROUPS_BY.students).rules.groupsBy).toBe('students');
		expect(opensGroups(plan(GROUPS_BY.students))).toBe(true);
	});

	it.each([undefined, 'computer', 'somebody'])('is the computer for %s', (value) => {
		expect(needsRulesOf(snapshot(value).settings)).toEqual(NEEDS_DEFAULT_RULES);
		expect(opensGroups(plan(value))).toBe(false);
	});

	it('travels to the lesson and back, field by field', () => {
		expect(snapshot(GROUPS_BY.students).settings.groupsBy).toBe('students');
		let id = 0;
		const built = lessonFromSnapshot({
			snapshot: snapshot(GROUPS_BY.students),
			homeId: 'jcClass_c1',
			lessonId: 'm1',
			title: 'Game',
			creator: { uid: 't', displayName: 'T' },
			classCode: '123456',
			now: 1,
			newId: () => `id${++id}`,
		});
		if (!built) throw new Error('no lesson');
		expect(
			snapshotFromLesson(built.main, [...built.questions, ...built.paragraphs]).settings.groupsBy,
		).toBe('students');
	});

	it('calls nobody late while the students still open groups', () => {
		expect(seatsLatecomers(at('seating'))).toBe(false);
		expect(seatsLatecomers(at('mixKeyInput'))).toBe(false);
		expect(seatsLatecomers(at('needsInput'))).toBe(true);
	});

	it('waits for the server to close the step before anyone is late', () => {
		const work = {
			key: 'k',
			status: WORK_STATUS.running,
			startedAt: 1,
			attempt: 1,
			closesSteps: [stepOf('seating')],
		};
		expect(seatsLatecomers(at('needsInput', { work }))).toBe(false);
		// a close that failed leaves the ordinary late path
		expect(
			seatsLatecomers(at('needsInput', { work: { ...work, status: WORK_STATUS.failed } })),
		).toBe(true);
	});

	it('is late at the dividing step once a group sent its proposal', () => {
		const sent: ClassNeedsGame['sent'] = { 'm--1': { sentAt: 1, version: 1 } };
		expect(seatsLatecomers(at('seating', { sent }))).toBe(true);
	});

	it('is late at the dividing step once a group took the pen, with nothing sent', () => {
		expect(seatsLatecomers(at('seating', { groupsWrote: true }))).toBe(true);
		expect(groupsAreClosed({ groupsWrote: true })).toBe(true);
		expect(groupsAreClosed({})).toBe(false);
	});

	it('leaves a game the computer divides as it was', () => {
		expect(seatsLatecomers(at('seating', { plan: plan() }))).toBe(true);
		expect(seatsLatecomers(at('seating', { plan: plan(), groups: [] }))).toBe(false);
	});
});
