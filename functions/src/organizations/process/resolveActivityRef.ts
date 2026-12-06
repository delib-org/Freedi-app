import { HttpsError } from 'firebase-functions/v2/https';
import {
	Collections,
	STUDIO_PROCESS_MAX_NAME_CHARS,
	type ProcessTool,
	type Statement,
	type StudioProcessRefKind,
	type Survey,
	type TableAssignment,
	isClassHome,
	acceptToolHint,
	isClassLesson,
	toolOfStatement,
} from '@freedi/shared-types';
import { db } from '../../db';
import { isSystemAdmin } from '../../utils/httpAuth';
import { isWorkspaceAdmin } from '../../classroom/classroomAccess';
import {
	assertLinkableByOrg,
	isProcessLinkableStatement,
	resolveSurveyQuestion,
} from '../orgActivities';

/**
 * "May this organization link this activity?" — one answer per pasted or picked
 * reference, shared by the dry run (`fn_studioProcessResolveRef`) and the real
 * link, so the preview and the write can never disagree.
 *
 * Nothing here writes. A refusal is data (`allowed: false` + `reason`), never a
 * thrown error: the client shows it next to the link that caused it.
 */

/** Why a reference is refused. Stable codes: the client words them. */
export type ProcessRefRefusal =
	| 'not-found'
	/** Not created by anyone in the organization's circle of trust. */
	| 'not-in-organization'
	/** A type a stage cannot hold (a plain option, a class home...). */
	| 'unsupported'
	/** A Class lesson whose teacher the caller is not. */
	| 'not-teacher'
	/** A Tables registration hosted by someone outside the organization. */
	| 'not-host'
	/** A survey with no questions yet. */
	| 'no-questions';

/** One reference to resolve: the id, and the tool the pasted link's host named, if any. */
export interface ResolveInput {
	kind: StudioProcessRefKind;
	id: string;
	tool?: ProcessTool | null;
}

/** Who is asking and whom the organization trusts. */
export interface ResolveContext {
	uid: string;
	organizationId: string;
	adminUserIds: ReadonlySet<string>;
}

/** Statements a stage link must put an `organizationActivities` record behind. */
export interface LinkGrantPlan {
	/** The head question first; for a survey, every question it covers. */
	statements: Statement[];
	survey: Survey | null;
}

export interface ResolvedActivity {
	kind: StudioProcessRefKind;
	/** The id the caller gave (statement id, survey id or registration id). */
	inputId: string;
	/** The id used in URLs; equals `inputId` except for a survey (its head question). */
	activityId: string;
	title: string;
	tool: ProcessTool;
	startsAt?: number;
	endsAt?: number;
	allowed: boolean;
	reason?: ProcessRefRefusal;
	/** The stored reference body, set when `allowed`. */
	body?: ResolvedBody;
	/** Set when linking needs a link record (the organization neither owns nor holds it). */
	grant?: LinkGrantPlan;
}

export type ResolvedBody =
	| { kind: 'statement'; statementId: string; title: string }
	| {
			kind: 'survey';
			surveyId: string;
			statementId: string;
			questionIds: string[];
			title: string;
	  }
	| { kind: 'tableAssignment'; tableAssignmentId: string; title: string };

function boundedTitle(text: string | undefined): string {
	return (text ?? '').trim().slice(0, STUDIO_PROCESS_MAX_NAME_CHARS).trim();
}

function refused(
	kind: StudioProcessRefKind,
	inputId: string,
	reason: ProcessRefRefusal,
	tool: ProcessTool = 'outside',
): ResolvedActivity {
	return { kind, inputId, activityId: inputId, title: '', tool, allowed: false, reason };
}

/** Maps what the shared linkability test throws onto a refusal code. */
function refusalOf(error: unknown): ProcessRefRefusal {
	if (error instanceof HttpsError) {
		if (error.code === 'not-found') return 'not-found';
		if (error.code === 'invalid-argument') return 'unsupported';
		if (error.code === 'permission-denied') return 'not-in-organization';
		if (error.code === 'failed-precondition') return 'no-questions';
	}
	throw error;
}

/** The test a statement must pass: ownership, or the circle of trust, then Class rules. */
async function statementRefusal(
	statement: Statement,
	ctx: ResolveContext,
): Promise<ProcessRefRefusal | undefined> {
	if (isClassHome(statement)) return 'unsupported';

	// What the organization already owns needs no trust test.
	if (statement.organizationId !== ctx.organizationId) {
		try {
			await assertLinkableByOrg(statement, ctx, isProcessLinkableStatement);
		} catch (error) {
			return refusalOf(error);
		}
	} else if (!isProcessLinkableStatement(statement)) {
		return 'unsupported';
	}

	// A lesson holds pupils' work: only its own teacher (or a system admin)
	// may put it in a process. Reference only, nothing is granted.
	if (isClassLesson(statement)) {
		const allowed =
			(await isSystemAdmin(ctx.uid)) ||
			(await isWorkspaceAdmin(db, statement.statementId, ctx.uid, statement));
		if (!allowed) return 'not-teacher';
	}

	return undefined;
}

async function readStatement(statementId: string): Promise<Statement | null> {
	const snap = await db.collection(Collections.statements).doc(statementId).get();

	return snap.exists ? (snap.data() as Statement) : null;
}

async function resolveStatement(
	inputId: string,
	ctx: ResolveContext,
	hint: ProcessTool | null | undefined,
): Promise<ResolvedActivity> {
	const statement = await readStatement(inputId);
	if (!statement) return refused('statement', inputId, 'not-found');

	// The link's host decides what an old session with no marker is; the server only
	// accepts a hint that fits the data.
	const tool = acceptToolHint(hint, 'statement', statement) ?? toolOfStatement(statement);
	const title = boundedTitle(statement.statement);
	const base: ResolvedActivity = {
		kind: 'statement',
		inputId,
		activityId: inputId,
		title,
		tool,
		allowed: true,
		body: { kind: 'statement', statementId: inputId, title },
	};
	const reason = await statementRefusal(statement, ctx);
	// A refused statement's title is not revealed: the caller may not be entitled to it.
	if (reason) return { ...base, title: '', allowed: false, reason, body: undefined };

	// A lesson is reference only; an owned statement is already the org's.
	if (!isClassLesson(statement) && statement.organizationId !== ctx.organizationId) {
		return { ...base, grant: { statements: [statement], survey: null } };
	}

	return base;
}

async function resolveSurvey(inputId: string, ctx: ResolveContext): Promise<ResolvedActivity> {
	let survey: Survey;
	try {
		survey = await resolveSurveyQuestion(inputId);
	} catch (error) {
		return refused('survey', inputId, refusalOf(error), 'massConsensus');
	}
	const [headId, ...otherIds] = survey.questionIds;
	const head = await readStatement(headId);
	if (!head) return refused('survey', inputId, 'not-found', 'massConsensus');

	const title = boundedTitle(survey.title || head.statement);
	const reason = await statementRefusal(head, ctx);
	if (reason) {
		return { ...refused('survey', inputId, reason, 'massConsensus'), activityId: headId };
	}
	const others = (await Promise.all(otherIds.map(readStatement))).filter(
		(statement): statement is Statement => statement !== null,
	);
	const statements = [head, ...others];
	const base: ResolvedActivity = {
		kind: 'survey',
		inputId,
		activityId: headId,
		title,
		tool: 'massConsensus',
		allowed: true,
		body: {
			kind: 'survey',
			surveyId: inputId,
			statementId: headId,
			questionIds: statements.map((statement) => statement.statementId),
			title,
		},
	};

	return head.organizationId === ctx.organizationId
		? base
		: { ...base, grant: { statements, survey } };
}

async function resolveTable(inputId: string, ctx: ResolveContext): Promise<ResolvedActivity> {
	const snap = await db.collection(Collections.tableAssignments).doc(inputId).get();
	if (!snap.exists) return refused('tableAssignment', inputId, 'not-found', 'tables');
	const session = snap.data() as TableAssignment;
	const title = boundedTitle(session.title);

	// Tables has host-only authority, so nothing is granted: the registration is
	// the caller's own, or an organization admin's, or a system admin links it.
	const allowed =
		session.hostUid === ctx.uid ||
		ctx.adminUserIds.has(session.hostUid) ||
		(await isSystemAdmin(ctx.uid));
	const resolved: ResolvedActivity = {
		kind: 'tableAssignment',
		inputId,
		activityId: inputId,
		title,
		tool: 'tables',
		allowed,
	};
	if (!allowed) return { ...resolved, title: '', reason: 'not-host' };

	return { ...resolved, body: { kind: 'tableAssignment', tableAssignmentId: inputId, title } };
}

/** Resolves one reference. Never throws for a refusal; throws only for an outage. */
export async function resolveActivityRef(
	ref: ResolveInput,
	ctx: ResolveContext,
): Promise<ResolvedActivity> {
	switch (ref.kind) {
		case 'statement':
			return resolveStatement(ref.id, ctx, ref.tool);
		case 'survey':
			return resolveSurvey(ref.id, ctx);
		case 'tableAssignment':
			return resolveTable(ref.id, ctx);
	}
}

/** Resolves several references in order (reads run together). */
export async function resolveActivityRefs(
	refs: readonly ResolveInput[],
	ctx: ResolveContext,
): Promise<ResolvedActivity[]> {
	return Promise.all(refs.map((ref) => resolveActivityRef(ref, ctx)));
}
