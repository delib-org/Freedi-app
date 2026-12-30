import type { ClassTable } from '@freedi/shared-types';
import { paceOfLatecomers } from '../seats/latePace';
import { MAIN, NeedsWorld, T0 } from './needsWorld';

/** A latecomer to a group that already went past its round has spoken, in the same write. */

describe('paceOfLatecomers', () => {
	const world = new NeedsWorld({}, 'rate');
	const { plan } = world.game();
	const stepIndex = plan.steps.findIndex(({ parts }) => parts.some(({ key }) => key === 'round'));
	const partIndex = plan.steps[stepIndex].parts.findIndex(({ key }) => key === 'round');
	const game = {
		...world.game(),
		plan: { ...plan, rules: { ...plan.rules, ownPace: true } },
		stepIndex,
		partIndex,
		stepEnteredAt: T0,
	};
	const table = (spokenUids: string[]): ClassTable =>
		({
			tableId: `${MAIN}--1`,
			memberUids: ['a', 'b'],
			pace: { visit: T0, partIndex, spokenUids, fromMs: 0 },
		}) as unknown as ClassTable;
	const joined = (before: ClassTable): ClassTable => ({
		...before,
		memberUids: [...before.memberUids, 'late'],
	});

	it('adds them to those who spoke when the group is done', () => {
		const before = table(['a', 'b']);
		const [after] = paceOfLatecomers(game, [before], [joined(before)], T0);
		expect(after.pace?.spokenUids).toEqual(['a', 'b', 'late']);
	});

	it('leaves them their turn while the round lasts', () => {
		const before = table(['a']);
		const [after] = paceOfLatecomers(game, [before], [joined(before)], T0);
		expect(after.pace?.spokenUids).toEqual(['a']);
	});

	it('hands back a table nobody joined as it is', () => {
		const before = table(['a', 'b']);
		expect(paceOfLatecomers(game, [before], [before], T0)[0]).toBe(before);
	});
});
