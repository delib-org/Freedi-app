import {
	CLASS_GAME_KIND,
	NEEDS_STEP_KEY,
	buildNeedsPlan,
	clockForPart,
} from '@freedi/shared-types';
import type { ClassGameSnapshot, ClassNeedsGame } from '@freedi/shared-types';

export const FIXTURE_NOW = 1_800_000_000_000;

type Settings = ClassGameSnapshot['settings'];

const planOf = (settings: Settings = {}): ClassNeedsGame['plan'] =>
	buildNeedsPlan({
		settings: { classGameKind: CLASS_GAME_KIND.needs, ...settings },
	} as unknown as ClassGameSnapshot);

/** Test helper: the default nine-step game standing at a step and a part. */
export function gameAt(
	stepIndex: number,
	partIndex = 0,
	change: Partial<ClassNeedsGame> = {},
): ClassNeedsGame {
	const plan = change.plan ?? planOf();
	const part = plan.steps[stepIndex]?.parts[partIndex];

	return {
		mainId: 'main1',
		kind: CLASS_GAME_KIND.needs,
		plan,
		question: 'How should we share the field?',
		stepIndex,
		partIndex,
		seq: 1,
		clock: clockForPart(part ?? { key: 'none', seconds: 0 }, FIXTURE_NOW),
		status: 'live',
		groups: [],
		needs: [],
		needsState: 'none',
		needsVersion: 0,
		startedAt: FIXTURE_NOW,
		updatedAt: FIXTURE_NOW,
		...change,
	};
}

export const FIXTURE_QUESTIONS = [
	{ key: 'q1', text: 'What is fair?' },
	{ key: 'q2', text: 'Who decides?' },
];

/** Test helper: a game with rounds of investigation questions, standing at a part of that step. */
export function questionsGameAt(
	partIndex: number,
	settings: Settings = { questionRounds: 2 },
	change: Partial<ClassNeedsGame> = {},
): ClassNeedsGame {
	const plan = planOf(settings);
	const stepIndex = plan.steps.findIndex(({ key }) => key === NEEDS_STEP_KEY.guiding);

	return gameAt(stepIndex, partIndex, {
		plan,
		guiding: { questions: FIXTURE_QUESTIONS, allowOwn: true, visit: 1 },
		...change,
	});
}
