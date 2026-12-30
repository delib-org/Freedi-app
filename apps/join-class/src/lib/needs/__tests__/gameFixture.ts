import {
	CLASS_GAME_KIND,
	LEGACY_DEFAULT_SECONDS,
	NEEDS_DEFAULT_SECONDS,
	NEEDS_PART,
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

/** A game started before 'ownPace': the turns come by the clock. */
export function clockTurns(game: ClassNeedsGame): ClassNeedsGame {
	const rules = { ...game.plan.rules };
	delete rules.ownPace;

	return { ...game, plan: { ...game.plan, rules } };
}

/**
 * The plan of a game started before the rating: step 8 compares, and the two steps that paid
 * for the rating have their old lengths. Such a game must open as it always did.
 */
export function comparePlan(settings: Settings = {}): ClassNeedsGame['plan'] {
	const plan = planOf(settings);
	const secondsOf: Record<string, number> = {
		[NEEDS_PART.write]: LEGACY_DEFAULT_SECONDS.groupWrite,
		[NEEDS_PART.talk]: LEGACY_DEFAULT_SECONDS.results,
	};
	const legacy: readonly string[] = [NEEDS_STEP_KEY.groupProposal, NEEDS_STEP_KEY.results];

	const rules = { ...plan.rules };
	delete rules.ownPace;
	delete rules.teacherCheck;

	return {
		...plan,
		rules,
		steps: plan.steps.map((step) => {
			if (step.key === NEEDS_STEP_KEY.needs) {
				return { ...step, parts: step.parts.filter(({ key }) => key !== NEEDS_PART.explain) };
			}
			if (step.key === NEEDS_STEP_KEY.rate) {
				const of = (key: string) => step.parts.find((part) => part.key === key)!;
				const [dealing, timed] = [of(NEEDS_PART.dealing), of(NEEDS_PART.rate)];
				const place = { ...timed, key: NEEDS_PART.place, seconds: NEEDS_DEFAULT_SECONDS.compare };

				return { ...step, key: NEEDS_STEP_KEY.compare, type: 'compare', parts: [dealing, place] };
			}
			if (!legacy.includes(step.key)) return step;

			return {
				...step,
				parts: step.parts.map((part) => ({
					...part,
					seconds: secondsOf[part.key] ?? part.seconds,
				})),
			};
		}),
	};
}

/** Test helper: a game that compares (started before the rating), at a step and a part. */
export function compareGameAt(
	stepIndex: number,
	partIndex = 0,
	change: Partial<ClassNeedsGame> = {},
): ClassNeedsGame {
	return gameAt(stepIndex, partIndex, { plan: comparePlan(), ...change });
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
