import type {
	ClassProposalRatings,
	ClassRatingCounts,
	ClassRatingPool,
	RatingCard,
} from '@freedi/shared-types';
import { callLLM } from '../../../config/openai-chat';
import { ENTRY_MARK_SYSTEM_PROMPT, ENTRY_SYSTEM_PROMPT } from '../ai/entryPrompt';
import { GroupsWorld, membersOf, tableOf } from './groupsWorld';
import { MAIN, T0 } from './needsWorld';

/** A class whose step 8 is the rating: groups of three, each sent "Plan n". */

/** Long after a set came: every proposal of it could have been read. */
export const READ = 60_000;

const COVERS_FIRST = JSON.stringify({ n1: true, n2: false, n3: false, n4: false });

/** The model answers two questions here: the entry check, and which needs a text answers. */
export function modelSays(hasStep: (text: string) => boolean | 'broken' | 'look'): void {
	jest.mocked(callLLM).mockImplementation(async ({ system, user }) => {
		const marks = system === ENTRY_MARK_SYSTEM_PROMPT;
		if (!marks && system !== ENTRY_SYSTEM_PROMPT) return COVERS_FIRST;
		const answer = hasStep((JSON.parse(user) as { text: string }).text);
		if (answer === 'broken') throw new Error('model is down');
		if (!marks) return JSON.stringify({ step: answer !== false });

		return JSON.stringify({ mark: answer === 'look' ? 'look' : answer ? 'ok' : 'no-step' });
	});
}

export class RatingWorld extends GroupsWorld {
	constructor(groupCount: number) {
		super(groupCount, 'rate');
	}

	/** Every group sent "Plan n" and the teacher opened the rating. */
	static async rating(groups: number, now = T0): Promise<RatingWorld> {
		const world = new RatingWorld(groups);
		world.enter('groupProposal', 1, T0);
		for (let n = 1; n <= groups; n++) await world.sends(n, `Plan ${n}`);
		await world.go('rate', now);

		return world;
	}

	/** Going to the rating, her press also lets the proposals through the check, as she must. */
	override async go(stepKey: string, now = T0) {
		const moved = await super.go(stepKey, now);
		if (moved.ok && this.at() === 'rate.teacherRead') await this.press(now);

		return moved;
	}

	students(): string[] {
		return Array.from({ length: this.groupCount }, (_, i) => membersOf(i + 1)).flat();
	}

	hand(uid: string): ClassProposalRatings | undefined {
		return this.fake.read(`classProposalRatings/${MAIN}--${uid}`) as unknown as
			| ClassProposalRatings
			| undefined;
	}

	cards(uid: string): RatingCard[] {
		return this.hand(uid)?.cards ?? [];
	}

	keys(uid: string): string[] {
		return this.cards(uid).map(({ key }) => key);
	}

	pool(): ClassRatingPool {
		return this.fake.read(
			`classNeedsGames/${MAIN}/server/ratingPool`,
		) as unknown as ClassRatingPool;
	}

	counts(): ClassRatingCounts {
		return this.fake.read(
			`classNeedsGames/${MAIN}/server/ratingCounts`,
		) as unknown as ClassRatingCounts;
	}

	/** The key of group n's text in play. */
	ratingKey(n: number): string {
		return (
			this.pool().proposals.find(({ tableId, active }) => active && tableId === tableOf(n))?.key ??
			''
		);
	}

	rates(uid: string, key: string, value: number, now = T0 + READ) {
		return this.student(uid, { action: 'rate', key, value }, now);
	}

	/** Everyone who holds group n's proposal gives it this face. */
	async allRate(n: number, value: number, now = T0 + READ): Promise<number> {
		const key = this.ratingKey(n);
		const holders = this.students().filter((uid) => this.keys(uid).includes(key));
		for (const uid of holders) await this.rates(uid, key, value, now);

		return holders.length;
	}

	/** Every student gives every proposal in hand this face. */
	async everyoneRates(value: (n: number) => number, now = T0 + READ): Promise<void> {
		for (let n = 1; n <= this.groupCount; n++) await this.allRate(n, value(n), now);
	}

	/** The bar's press: what passed the check is approved, and the rating opens. */
	press(now = T0) {
		return this.teacher({ action: 'approveProposals', passed: true }, now);
	}

	/** She approves group n's text as she reads it now. */
	approves(n: number, now = T0) {
		const items = [{ tableId: tableOf(n), hash: this.proposal(n)?.sent?.hash ?? '' }];

		return this.teacher({ action: 'approveProposals', items }, now);
	}

	/**
	 * Out of the improve part she also lets the new versions in: what was sent, and, once the
	 * next part took them, the texts left on the groups' screens.
	 */
	async openPart(now = T0 + READ) {
		const improving = this.at() === 'rate.improve';
		if (improving) await this.press(now);
		const moved = await this.teacher({ action: 'openPart', expectedSeq: this.game().seq }, now);
		if (improving && this.at() === 'rate.rateAgain') await this.press(now);

		return moved;
	}
}
