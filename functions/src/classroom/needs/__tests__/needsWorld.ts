import type { Firestore } from 'firebase-admin/firestore';
import { NEEDS_PART, NEEDS_STEP_KEY, PART_UNTIL } from '@freedi/shared-types';
import type { ClassGameSnapshot, ClassNeedsGame, GamePlan } from '@freedi/shared-types';
import { FakeFirestore } from '../../__tests__/fakeFirestore';
import { newGame } from '../engine/newGame';
import { movedTo } from '../engine/position';

/** A lesson with a needs game, for the tests of the needs folder. */

export const MAIN = 'm1';
export const TEACHER = 'teacher';
export const STUDENT = 's1';
export const T0 = 1_800_000_000_000;

export const NEEDS_SNAPSHOT: ClassGameSnapshot = {
	questions: [{ key: 'q', text: 'What should the school do?', order: 0, classRole: 'challenge' }],
	paragraphs: [],
	introVideos: [{ id: 'v1', title: 'Opening', url: 'https://youtu.be/abcdefghijk' }],
	settings: { classGameKind: 'needs', sideQuestion: 'Who is right?' },
	sideNames: { a: 'Dana', b: 'Omer' },
	sideClaims: { a: 'Dana is right', b: 'Omer is right' },
};

/** What step 8 is in the game: the comparison of games started before the rating, or the rating. */
export type StepEight = 'compare' | 'rate';

const LEGACY_SECONDS: Record<string, number> = {
	[NEEDS_PART.write]: 480,
	[NEEDS_PART.place]: 300,
	[NEEDS_PART.talk]: 300,
};

/** The plan a game got before the rating: such games are live and ended in production. */
export function comparePlan(plan: GamePlan): GamePlan {
	const steps = plan.steps.map((step) =>
		step.type === 'rate'
			? {
					key: NEEDS_STEP_KEY.compare,
					type: 'compare',
					parts: [
						{ key: NEEDS_PART.dealing, seconds: 0, until: PART_UNTIL.work },
						{ key: NEEDS_PART.place, seconds: 300 },
					],
				}
			: step,
	);

	return {
		...plan,
		steps: steps.map((step) => ({
			...step,
			parts: step.parts.map((part) => ({
				...part,
				seconds: LEGACY_SECONDS[part.key] ?? part.seconds,
			})),
		})),
	};
}

export class NeedsWorld {
	readonly fake = new FakeFirestore();
	readonly firestore: Firestore = this.fake.asFirestore();

	/** Step 8 is the comparison unless a test asks for the rating: old games must go on working. */
	constructor(lessonPlan: Record<string, unknown> = {}, stepEight: StepEight = 'compare') {
		this.fake.seed(`statements/${MAIN}`, {
			statementId: MAIN,
			parentId: 'jcClass_c1',
			topParentId: 'jcClass_c1',
			parents: ['jcClass_c1'],
			statementType: 'question',
			creatorId: TEACHER,
			creator: { uid: TEACHER, displayName: 'T' },
			statementSettings: {
				classGameKind: 'needs',
				classLesson: { planId: 'p1', gameId: 'g1' },
				lessonPlan: { steps: ['waiting'], stepIndex: 0, ...lessonPlan },
			},
		});
		const game = newGame(MAIN, NEEDS_SNAPSHOT, T0);
		if (!game) throw new Error('expected a needs game');
		this.fake.seed(`classNeedsGames/${MAIN}`, {
			...game,
			plan: stepEight === 'rate' ? game.plan : comparePlan(game.plan),
		});
	}

	game(): ClassNeedsGame {
		return this.fake.read(`classNeedsGames/${MAIN}`) as unknown as ClassNeedsGame;
	}

	setGame(change: Partial<ClassNeedsGame>): void {
		const game = Object.fromEntries(
			Object.entries({ ...this.game(), ...change }).filter(([, value]) => value !== undefined),
		);
		this.fake.seed(`classNeedsGames/${MAIN}`, game);
	}

	/** Puts the class at a part, entered at `now`, as the engine would. */
	enter(stepKey: string, partIndex: number, now: number): void {
		const stepIndex = this.stepOf(stepKey);
		this.setGame(movedTo(this.game(), { stepIndex, partIndex }, now));
	}

	/** Enough groups sent a proposal for the class to compare. */
	proposalsSent(count = 3): void {
		for (let n = 1; n <= count; n++) {
			this.fake.seed(`classGroupProposals/${MAIN}--sent${n}`, {
				mainId: MAIN,
				tableId: `${MAIN}--sent${n}`,
				sent: {
					body: { form: 'text', text: `Plan ${n}` },
					version: 1,
					sentAt: T0,
					sentBy: 'x',
					hash: `h${n}`,
				},
			});
		}
	}

	stepOf(key: string): number {
		return this.game().plan.steps.findIndex((s) => s.key === key);
	}

	/** Where the class stands, as `step.part`. */
	at(): string {
		const { plan, stepIndex, partIndex } = this.game();

		return `${plan.steps[stepIndex].key}.${plan.steps[stepIndex].parts[partIndex].key}`;
	}
}
