import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import type { DocumentSnapshot, Firestore } from 'firebase-admin/firestore';
import {
	CLASS_HOME_PREFIX,
	Collections,
	TEACHER_HOME_PREFIX,
	isClassHome,
} from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import { commitInBatches } from '../classroom/batchedWrites';
import type { BatchedWrite } from '../classroom/batchedWrites';

/**
 * One-off backfill (class pentest H-1): removes `creator.email` from every
 * statement that belongs to Class. Statements of a lesson are readable beyond the
 * teacher, and older code (and clients) copied the teacher's account object onto
 * them, email included. The Class functions no longer write it
 * (classroom/creatorPublic.ts); this clears what is already there.
 *
 * "Belongs to Class": the homes `jcTeacher_*` / `jcClass_*`, every lesson (a
 * statement with a lesson plan, old top-level lessons included) and everything
 * under a home or a lesson (`topParentId` or `parents` names it).
 *
 * Only the `email` key is deleted (and, with `includePhoto`, a non-null
 * `creator.photoURL` is set to null). `lastUpdate` is not touched, so no ordering
 * moves; the update triggers still fire once per statement, hence the pause
 * between batches. Idempotent: a statement without the key is not written.
 * Prints ids and counts, never an email.
 *
 * Dry run unless `execute`. The CLI (scripts/stripClassCreatorEmail.ts) wraps it in
 * backfillRunGuard: --execute to write, and --confirm-prod on production.
 */

/** Statements rewritten per batch: small, so each burst of update triggers stays small. */
export const STRIP_BATCH_SIZE = 100;
/** Pause between batches. */
export const STRIP_PAUSE_MS = 1000;
/** Lessons read per page. */
export const STRIP_PAGE_SIZE = 200;
const STEP_INDEX_FIELD = 'statementSettings.lessonPlan.stepIndex';
const HOME_KIND_FIELD = 'statementSettings.classHome.kind';
const HOME_KINDS = ['teacher', 'class'];
/**
 * U+F8FF, the last code point of the Private Use Area: `prefix + it` sorts after
 * every id that starts with `prefix`, so [prefix, prefix + U+F8FF) is a prefix range.
 */
const PREFIX_RANGE_END = '';

export interface StripOptions {
	execute: boolean;
	/** Also set a non-null `creator.photoURL` to null (a personal picture no Class screen shows). */
	includePhoto?: boolean;
	batchSize?: number;
	pageSize?: number;
	pauseMs?: number;
	sleep?: (ms: number) => Promise<void>;
}

export interface StripFinding {
	statementId: string;
	hadEmail: boolean;
	hadPhoto: boolean;
}

export interface StripReport {
	execute: boolean;
	/** Homes and lessons the descendants were read for. */
	roots: number;
	/** Distinct Class statements looked at. */
	scanned: number;
	/** Statements that carried a `creator.email`. */
	withEmail: number;
	/** Statements written (0 on a dry run). */
	updated: number;
	findings: StripFinding[];
}

const realSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

interface CreatorLike {
	email?: unknown;
	photoURL?: unknown;
}

function creatorOf(statement: Statement): CreatorLike | undefined {
	const creator = (statement as { creator?: unknown }).creator;

	return typeof creator === 'object' && creator !== null ? (creator as CreatorLike) : undefined;
}

/** What a statement needs removed, or null (pure). */
export function stripPatch(
	statement: Statement,
	includePhoto: boolean,
): { patch: Record<string, unknown>; hadEmail: boolean; hadPhoto: boolean } | null {
	const creator = creatorOf(statement);
	if (!creator) return null;
	const hadEmail = Object.prototype.hasOwnProperty.call(creator, 'email');
	const hadPhoto = typeof creator.photoURL === 'string' && creator.photoURL !== '';
	const patch: Record<string, unknown> = {};
	if (hadEmail) patch['creator.email'] = FieldValue.delete();
	if (includePhoto && hadPhoto) patch['creator.photoURL'] = null;

	return Object.keys(patch).length > 0 ? { patch, hadEmail, hadPhoto } : null;
}

/** Every statement id starting with `prefix` (the squats included), and nothing else. */
async function idsWithPrefix(firestore: Firestore, prefix: string): Promise<string[]> {
	const snap = await firestore
		.collection(Collections.statements)
		.where(FieldPath.documentId(), '>=', prefix)
		.where(FieldPath.documentId(), '<', `${prefix}${PREFIX_RANGE_END}`)
		.get();

	return snap.docs.map((d) => d.id);
}

async function homeIds(firestore: Firestore): Promise<string[]> {
	const [classIds, teacherIds, linked] = await Promise.all([
		idsWithPrefix(firestore, CLASS_HOME_PREFIX),
		idsWithPrefix(firestore, TEACHER_HOME_PREFIX),
		firestore
			.collection(Collections.statements)
			.where(HOME_KIND_FIELD, 'in', HOME_KINDS)
			.get()
			.then((snap) => snap.docs.filter((d) => isClassHome(d.data())).map((d) => d.id)),
	]);

	return [...new Set([...classIds, ...teacherIds, ...linked])];
}

/** Every lesson id: a statement with a lesson plan, whether or not it sits under a home. */
async function lessonIds(firestore: Firestore, pageSize: number): Promise<string[]> {
	const ids: string[] = [];
	let after: DocumentSnapshot | undefined;
	for (;;) {
		let query = firestore
			.collection(Collections.statements)
			.where(STEP_INDEX_FIELD, '>=', 0)
			.orderBy(STEP_INDEX_FIELD)
			.limit(pageSize);
		if (after) query = query.startAfter(after);
		const page = await query.get();
		ids.push(...page.docs.map((d) => d.id));
		if (page.size < pageSize) return ids;
		after = page.docs[page.docs.length - 1];
	}
}

async function descendantsOf(firestore: Firestore, rootId: string): Promise<DocumentSnapshot[]> {
	const statements = firestore.collection(Collections.statements);
	const [byTop, byParents] = await Promise.all([
		statements.where('topParentId', '==', rootId).get(),
		statements.where('parents', 'array-contains', rootId).get(),
	]);

	return [...byTop.docs, ...byParents.docs];
}

export async function stripClassCreatorEmail(
	firestore: Firestore,
	options: StripOptions,
): Promise<StripReport> {
	const includePhoto = options.includePhoto === true;
	const sleep = options.sleep ?? realSleep;
	const roots = [
		...new Set([
			...(await homeIds(firestore)),
			...(await lessonIds(firestore, options.pageSize ?? STRIP_PAGE_SIZE)),
		]),
	];
	const seen = new Map<string, DocumentSnapshot>();
	for (const rootId of roots) {
		const root = await firestore.collection(Collections.statements).doc(rootId).get();
		if (root.exists) seen.set(root.id, root);
		for (const doc of await descendantsOf(firestore, rootId)) seen.set(doc.id, doc);
	}

	const findings: StripFinding[] = [];
	const writes: BatchedWrite[] = [];
	for (const [id, doc] of seen) {
		const found = stripPatch(doc.data() as Statement, includePhoto);
		if (!found) continue;
		findings.push({ statementId: id, hadEmail: found.hadEmail, hadPhoto: found.hadPhoto });
		writes.push({ kind: 'update', ref: doc.ref, data: found.patch });
	}

	const size = options.batchSize ?? STRIP_BATCH_SIZE;
	if (options.execute) {
		for (let i = 0; i < writes.length; i += size) {
			await commitInBatches(firestore, writes.slice(i, i + size), size);
			if (i + size < writes.length) await sleep(options.pauseMs ?? STRIP_PAUSE_MS);
		}
	}

	return {
		execute: options.execute,
		roots: roots.length,
		scanned: seen.size,
		withEmail: findings.filter((f) => f.hadEmail).length,
		updated: options.execute ? writes.length : 0,
		findings,
	};
}

export function formatStripReport(report: StripReport): string {
	const lines = report.findings.map(
		(f) => `- ${f.statementId} email=${f.hadEmail} photo=${f.hadPhoto}`,
	);

	return [
		'',
		...lines,
		'',
		`${report.roots} homes and lessons, ${report.scanned} Class statements scanned: ` +
			`${report.withEmail} carried creator.email, ${report.updated} rewritten` +
			(report.execute ? '.' : ' (dry run, nothing written).'),
	].join('\n');
}
