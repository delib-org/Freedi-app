import type {
	ClassComparison,
	ClassGroupProposal,
	ClassNeedsFinals,
	ClassNeedsStudentRequest,
	ClassNeedsTeacherRequest,
	ProposalBody,
} from '@freedi/shared-types';
import { Role, textBody } from '@freedi/shared-types';
import { subscriptionDocId } from '../../classroomAccess';
import { needsStudent } from '../fn_classNeedsStudent';
import { needsTeacher } from '../fn_classNeedsTeacher';
import { MAIN, NeedsWorld, T0, TEACHER } from './needsWorld';
import type { StepEight } from './needsWorld';

/** A class that sits in groups of three and has three needs, before it writes its proposals. */

type Without<R> = R extends { mainId: string } ? Omit<R, 'mainId'> : never;

export const tableOf = (n: number): string => `${MAIN}--${n}`;
/** The students of group n: `g1a`, `g1b`, `g1c`. */
export const membersOf = (n: number): string[] => ['a', 'b', 'c'].map((letter) => `g${n}${letter}`);

export class GroupsWorld extends NeedsWorld {
	constructor(
		readonly groupCount: number,
		stepEight: StepEight = 'compare',
	) {
		super({}, stepEight);
		this.fake.serializeTransactions = true;
		const numbers = Array.from({ length: groupCount }, (_, i) => i + 1);
		this.setGame({
			groups: numbers.map((n) => ({ tableId: tableOf(n), n, nameIndex: n - 1, size: 3 })),
			needs: ['n1', 'n2', 'n3', 'n4'].map((needId) => ({
				needId,
				text: `Need ${needId}`,
				sourceCount: 1,
			})),
			needsState: 'frozen',
			needsVersion: 1,
		});
		for (const n of numbers) {
			this.fake.seed(`classTables/${tableOf(n)}`, {
				tableId: tableOf(n),
				mainId: MAIN,
				n,
				nameIndex: n - 1,
				memberUids: membersOf(n),
				spokenUids: [],
				seatedAt: {},
				createdAt: T0,
				updatedAt: T0,
			});
			for (const uid of membersOf(n)) this.join(uid, tableOf(n));
		}
	}

	join(uid: string, tableId?: string): void {
		this.fake.seed(`statementsSubscribe/${subscriptionDocId(MAIN, uid)}`, {
			userId: uid,
			statementId: MAIN,
			role: Role.member,
			user: { uid, displayName: `Student ${uid}` },
			...(tableId ? { tableId } : {}),
		});
	}

	proposal(n: number): ClassGroupProposal | undefined {
		return this.fake.read(`classGroupProposals/${tableOf(n)}`) as unknown as
			| ClassGroupProposal
			| undefined;
	}

	/** What a phone that holds the pen saves. */
	drafts(n: number, body: ProposalBody, change: Partial<ClassGroupProposal> = {}): void {
		this.fake.seed(`classGroupProposals/${tableOf(n)}`, {
			mainId: MAIN,
			tableId: tableOf(n),
			...this.proposal(n),
			draft: body,
			draftAt: T0,
			draftBy: `g${n}a`,
			...change,
		});
	}

	set(uid: string): ClassComparison | undefined {
		return this.fake.read(`classComparisons/${MAIN}--${uid}`) as unknown as
			| ClassComparison
			| undefined;
	}

	sets(): ClassComparison[] {
		return this.fake.list('classComparisons') as unknown as ClassComparison[];
	}

	finals(): ClassNeedsFinals {
		return this.fake.read(`classNeedsGames/${MAIN}/server/finals`) as unknown as ClassNeedsFinals;
	}

	keyOf(n: number): string {
		return this.finals().proposals.find(({ tableId }) => tableId === tableOf(n))?.key ?? '';
	}

	places(uid: string, placements: Record<string, string>): void {
		this.fake.seed(`classComparisons/${MAIN}--${uid}`, { ...this.set(uid), placements });
	}

	picks(uid: string, ranked: string[]): void {
		this.fake.seed(`classNeedChoices/${MAIN}--${uid}`, {
			mainId: MAIN,
			uid,
			ranked,
			needsVersion: this.game().needsVersion,
			updatedAt: T0,
		});
	}

	teacher(req: Without<ClassNeedsTeacherRequest>, now = T0) {
		return needsTeacher(
			this.firestore,
			TEACHER,
			{ ...req, mainId: MAIN } as ClassNeedsTeacherRequest,
			() => now,
		);
	}

	student(uid: string, req: Without<ClassNeedsStudentRequest>, now = T0) {
		return needsStudent(
			this.firestore,
			uid,
			{ ...req, mainId: MAIN } as ClassNeedsStudentRequest,
			() => now,
		);
	}

	sends(n: number, text: string, now = T0) {
		return this.student(
			`g${n}a`,
			{ action: 'send', tableId: tableOf(n), body: textBody(text) },
			now,
		);
	}

	go(stepKey: string, now = T0) {
		return this.teacher(
			{ action: 'goTo', stepIndex: this.stepOf(stepKey), expectedSeq: this.game().seq },
			now,
		);
	}
}
