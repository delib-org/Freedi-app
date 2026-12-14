import { describe, expect, it } from 'vitest';
import {
	consoleTextsPath,
	estimatePath,
	lessonPath,
	modelPath,
	studentPageKey,
	teacherTwinOf,
} from '../estimateRoutes';
import { EstimateSnapshot } from '../impactEstimateSnapshot';
import { estimateOf } from './estimateFixtures';

describe('estimate routes', () => {
	it('each page has a student route and a teacher twin', () => {
		expect(estimatePath('m', 'm1', 'p1')).toBe('/m/m1/estimate/p1');
		expect(estimatePath('t', 'm1', 'p1')).toBe('/t/m1/estimate/p1');
		expect(modelPath('m', 'm1', 'cost-of-living', 'vat')).toBe('/m/m1/model/cost-of-living/vat');
		expect(modelPath('t', 'm1', 'cost-of-living', 'vat', 'p1')).toBe(
			'/t/m1/model/cost-of-living/vat?from=p1',
		);
	});

	it('the back paths: the lesson for a student, "what they wrote" for the teacher', () => {
		expect(lessonPath('m1')).toBe('/m/m1');
		expect(consoleTextsPath('m1')).toBe('/t/m1?view=texts');
	});

	it('the teacher is sent to the twin of the student path she opened', () => {
		expect(teacherTwinOf('/m/m1/estimate/p1')).toBe('/t/m1/estimate/p1');
		expect(teacherTwinOf('/m/m1/model/a/b?from=p1')).toBe('/t/m1/model/a/b?from=p1');
		expect(teacherTwinOf('/m/m1')).toBe('/t/m1');
		expect(teacherTwinOf('/t/m1')).toBe('/t/m1');
	});

	it('two different pages never share a key', () => {
		expect(studentPageKey({ kind: 'estimate', proposalId: 'p1' })).not.toBe(
			studentPageKey({ kind: 'model', packId: 'p1', cardId: 'c' }),
		);
	});
});

describe('EstimateSnapshot: a line is taken when the list refreshes, never under a finger', () => {
	function source(estimates: Record<string, ReturnType<typeof estimateOf>>, loaded = true) {
		return { loaded, of: (id: string) => estimates[id] ?? null };
	}

	it('holds nothing while the class does not see estimates', () => {
		const snapshot = new EstimateSnapshot();
		snapshot.sync(null, ['p1']);

		expect(snapshot.of('p1')).toBeNull();
	});

	it('an estimate arriving while the same list is on screen is not shown', () => {
		const snapshot = new EstimateSnapshot();
		const estimates: Record<string, ReturnType<typeof estimateOf>> = {};
		snapshot.sync(source(estimates), ['p1', 'p2']);
		estimates.p1 = estimateOf();
		snapshot.sync(source(estimates), ['p1', 'p2']);

		expect(snapshot.of('p1')).toBeNull();
	});

	it("mode 'all': a changed list reads every card again", () => {
		const snapshot = new EstimateSnapshot();
		const estimates: Record<string, ReturnType<typeof estimateOf>> = {};
		snapshot.sync(source(estimates), ['p1']);
		estimates.p1 = estimateOf();
		snapshot.sync(source(estimates), ['p1', 'p2']);

		expect(snapshot.of('p1')?.proposalId).toBe('p1');
	});

	it("mode 'new': a served card keeps what it had; only new cards are read", () => {
		const snapshot = new EstimateSnapshot();
		const estimates: Record<string, ReturnType<typeof estimateOf>> = {};
		snapshot.sync(source(estimates), ['p1'], 'new');
		estimates.p1 = estimateOf();
		estimates.p2 = estimateOf({ proposalId: 'p2' });
		snapshot.sync(source(estimates), ['p1', 'p2'], 'new');

		expect(snapshot.of('p1')).toBeNull();
		expect(snapshot.of('p2')?.proposalId).toBe('p2');
	});

	it('waits for the first load, and keeps only ready estimates', () => {
		const snapshot = new EstimateSnapshot();
		const estimates = { p1: estimateOf(), p2: estimateOf({ proposalId: 'p2', status: 'pending' }) };
		snapshot.sync(source(estimates, false), ['p1', 'p2']);
		expect(snapshot.of('p1')).toBeNull();
		snapshot.sync(source(estimates, true), ['p1', 'p2']);

		expect(snapshot.of('p1')?.proposalId).toBe('p1');
		expect(snapshot.of('p2')).toBeNull();
	});

	it('the switch turned on over cards already on screen: no line until the list changes', () => {
		const snapshot = new EstimateSnapshot();
		const estimates = { p1: estimateOf(), p2: estimateOf({ proposalId: 'p2' }) };
		snapshot.sync(null, ['p1']);
		snapshot.sync(source(estimates, false), ['p1']);
		snapshot.sync(source(estimates), ['p1']);
		expect(snapshot.of('p1')).toBeNull();
		snapshot.sync(source(estimates), ['p1', 'p2']);

		expect(snapshot.of('p1')?.proposalId).toBe('p1');
		expect(snapshot.of('p2')?.proposalId).toBe('p2');
	});

	it("the switch turned on, mode 'new': the served cards stay bare, the next batch has its lines", () => {
		const snapshot = new EstimateSnapshot();
		const estimates = { p1: estimateOf(), p2: estimateOf({ proposalId: 'p2' }) };
		snapshot.sync(null, ['p1'], 'new');
		snapshot.sync(source(estimates), ['p1'], 'new');
		snapshot.sync(source(estimates), ['p1', 'p2'], 'new');

		expect(snapshot.of('p1')).toBeNull();
		expect(snapshot.of('p2')?.proposalId).toBe('p2');
	});

	it('a list first drawn with the switch already on takes its lines when the estimates load', () => {
		const snapshot = new EstimateSnapshot();
		const estimates = { p1: estimateOf() };
		snapshot.sync(null, []);
		snapshot.sync(source(estimates, false), ['p1']);
		snapshot.sync(source(estimates), ['p1']);

		expect(snapshot.of('p1')?.proposalId).toBe('p1');
	});

	it('forgets everything when the class stops seeing estimates', () => {
		const snapshot = new EstimateSnapshot();
		snapshot.sync(source({ p1: estimateOf() }), ['p1']);
		snapshot.sync(null, ['p1']);

		expect(snapshot.of('p1')).toBeNull();
	});
});
