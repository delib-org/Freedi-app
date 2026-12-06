import {
	Collections,
	OrganizationRole,
	Role,
	getStudioProcessDocId,
	type StudioProcess,
	type StudioProcessStage,
} from '@freedi/shared-types';
import type { FakeDb } from '../../__tests__/fakeFirestore';
import { makeRequest } from '../../__tests__/testUtils';

/**
 * Shared fixtures for the Studio process callable tests. The `jest.mock`
 * calls stay in each test file (they must be hoisted there); everything that
 * only seeds the fake database lives here.
 */

export const ORG = 'org1';
export const OTHER_ORG = 'org2';
export const TOP = 'top-question';

export const alice = { uid: 'alice', email: 'alice@example.com', name: 'Alice' };
export const bob = { uid: 'bob', email: 'bob@example.com', name: 'Bob' };
export const viewer = { uid: 'viewer', email: 'viewer@example.com', name: 'Viewer' };
export const stranger = { uid: 'stranger', email: 'stranger@example.com', name: 'Stranger' };

type Caller = typeof alice;

export function call<T>(data: T, caller: Caller | null = alice) {
	return makeRequest(data, caller ?? undefined);
}

export interface StatementSeed {
	statementType?: string;
	parentId?: string;
	parents?: string[];
	creatorId?: string;
	organizationId?: string;
	title?: string;
	isDocument?: boolean;
	order?: number;
	lessonPlan?: boolean;
	classHome?: boolean;
	questionStatus?: string;
}

export function makeKit(db: FakeDb) {
	function seedOrg(organizationId = ORG, questionCount = 0): void {
		db.seed(Collections.organizations, organizationId, {
			organizationId,
			name: organizationId,
			status: 'active',
			createdBy: 'alice',
			createdAt: 1,
			lastUpdate: 1,
			questionCount,
		});
	}

	function seedMember(uid: string, role: OrganizationRole, organizationId = ORG): void {
		db.seed(Collections.organizationMembers, `${organizationId}--${uid}`, {
			memberId: `${organizationId}--${uid}`,
			organizationId,
			userId: uid,
			email: `${uid}@example.com`,
			displayName: uid,
			role,
			addedAt: 1,
			addedBy: 'alice',
			lastUpdate: 1,
		});
	}

	/** Alice owns, bob administers, viewer only reads: the cast most tests need. */
	function seedOrgWithCast(): void {
		seedOrg();
		seedMember('alice', OrganizationRole.owner);
		seedMember('bob', OrganizationRole.admin);
		seedMember('viewer', OrganizationRole.viewer);
	}

	function seedStatement(id: string, seed: StatementSeed = {}): void {
		const creatorId = seed.creatorId ?? 'alice';
		db.seed(Collections.statements, id, {
			statementId: id,
			statement: seed.title ?? `Title of ${id}`,
			statementType: seed.statementType ?? 'question',
			parentId: seed.parentId ?? 'top',
			topParentId: seed.parentId && seed.parentId !== 'top' ? seed.parentId : id,
			...(seed.parents ? { parents: seed.parents } : {}),
			creatorId,
			creator: { uid: creatorId, displayName: creatorId },
			createdAt: 1,
			lastUpdate: 1,
			consensus: 0,
			...(seed.organizationId ? { organizationId: seed.organizationId } : {}),
			...(seed.isDocument ? { isDocument: true } : {}),
			...(seed.order !== undefined ? { order: seed.order } : {}),
			statementSettings: {
				...(seed.questionStatus ? { questionStatus: seed.questionStatus } : {}),
				...(seed.lessonPlan ? { lessonPlan: { steps: [] } } : {}),
				...(seed.classHome ? { classHome: { kind: 'class' } } : {}),
			},
		});
	}

	/** An organization-owned top question with `childCount` activity children. */
	function seedOwnedTop(childCount = 0, id = TOP): string[] {
		seedStatement(id, { organizationId: ORG, title: 'Housing' });
		const children: string[] = [];
		for (let index = 0; index < childCount; index++) {
			const childId = `${id}-child${index}`;
			seedStatement(childId, { parentId: id, order: index, title: `Child ${index}` });
			children.push(childId);
		}

		return children;
	}

	function seedSubscription(uid: string, statementId: string, role: Role): void {
		db.seed(Collections.statementsSubscribe, `${uid}--${statementId}`, {
			statementsSubscribeId: `${uid}--${statementId}`,
			userId: uid,
			statementId,
			role,
			createdAt: 1,
			lastUpdate: 1,
		});
	}

	function seedSurvey(surveyId: string, questionIds: string[], title = 'The survey'): void {
		db.seed(Collections.surveys, surveyId, { surveyId, title, questionIds, creatorId: 'alice' });
	}

	function seedTable(id: string, hostUid: string, title = 'Registration'): void {
		db.seed(Collections.tableAssignments, id, {
			tableAssignmentId: id,
			hostUid,
			title,
			status: 'registrationOpen',
			createdAt: 1,
			lastUpdate: 1,
		});
	}

	function makeStage(
		stageId: string,
		overrides: Partial<StudioProcessStage> = {},
	): StudioProcessStage {
		return {
			stageId,
			name: `Stage ${stageId}`,
			tool: 'outside',
			state: 'planned',
			sourceStageIds: [],
			keyNumbers: [],
			activities: [],
			outsideLinks: [],
			...overrides,
		};
	}

	function seedProcess(
		stages: StudioProcessStage[] = [],
		overrides: Partial<StudioProcess> = {},
		processId = TOP,
	): StudioProcess {
		const process: StudioProcess = {
			processDocId: getStudioProcessDocId(ORG, processId),
			organizationId: ORG,
			processId,
			name: 'Housing',
			goal: 'Agree',
			status: 'planning',
			stages,
			activityIds: stages.flatMap((stage) => stage.activities.map((ref) => ref.activityId)),
			createdBy: 'alice',
			createdAt: 1,
			lastUpdate: 1,
			version: 1,
			...overrides,
		};
		db.seed(
			Collections.studioProcesses,
			process.processDocId,
			process as unknown as Record<string, unknown>,
		);

		return process;
	}

	function readProcess(processId = TOP, organizationId = ORG): StudioProcess {
		return db.read(
			Collections.studioProcesses,
			getStudioProcessDocId(organizationId, processId),
		) as unknown as StudioProcess;
	}

	function readLink(
		statementId: string,
		organizationId = ORG,
	): Record<string, unknown> | undefined {
		return db.read(Collections.organizationActivities, `${organizationId}--${statementId}`);
	}

	function readRole(uid: string, statementId: string): string | undefined {
		return (
			db.read(Collections.statementsSubscribe, `${uid}--${statementId}`) as
				| { role?: string }
				| undefined
		)?.role;
	}

	return {
		seedOrg,
		seedMember,
		seedOrgWithCast,
		seedStatement,
		seedOwnedTop,
		seedSubscription,
		seedSurvey,
		seedTable,
		makeStage,
		seedProcess,
		readProcess,
		readLink,
		readRole,
	};
}

/** The mock of `firebase-functions/v2/https` every process test file declares. */
export class MockHttpsError extends Error {
	code: string;
	details?: unknown;
	constructor(code: string, message: string, details?: unknown) {
		super(message);
		this.code = code;
		this.details = details;
	}
}
