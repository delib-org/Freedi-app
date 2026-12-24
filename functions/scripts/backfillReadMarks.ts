/**
 * Copies how far people have read from `statementsSubscribe.seenMessageCount`
 * to `readMarks/{uid}--{topParentId}`, one document per person and space. Marks
 * on a space itself stay where they are: Home reads them from the subscription.
 *
 * Default is a DRY RUN (counts only). Pass --execute to write. A mark is never
 * lowered, nothing is deleted, and a second run writes only what is missing.
 *
 * USAGE (from functions/):
 *   GCLOUD_PROJECT=<proj> npx tsx scripts/backfillReadMarks.ts
 *   GCLOUD_PROJECT=<proj> npx tsx scripts/backfillReadMarks.ts --execute
 */
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, type Firestore, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import {
	Collections,
	getReadMarksId,
	MAX_READ_MARKS,
	readMarksSpaceOf,
	type ReadMark,
	type ReadMarks,
} from '@freedi/shared-types';

/** Subscriptions read per page. */
export const SUBSCRIPTION_PAGE_SIZE = 1000;

export interface ReadMarksReport {
	execute: boolean;
	subscriptionsWithMark: number;
	onSpaces: number;
	withoutSpace: number;
	documents: number;
	marksToWrite: number;
	documentsWritten: number;
	failed: number;
}

type Seen = Record<string, ReadMark>;
type SpaceMarks = Pick<ReadMarks, 'userId' | 'topParentId' | 'seen'>;

/** The higher count wins; at the cap the most recently read stay. */
export function mergeMarks(stored: Seen, found: Seen): { seen: Seen; changed: number } {
	const merged: Seen = { ...stored };
	for (const [statementId, mark] of Object.entries(found)) {
		if (!merged[statementId] || merged[statementId].count < mark.count) merged[statementId] = mark;
	}
	const kept = Object.entries(merged)
		.sort(([, a], [, b]) => b.at - a.at)
		.slice(0, MAX_READ_MARKS);
	const changed = kept.filter(([statementId, mark]) => stored[statementId] !== mark).length;

	return { seen: Object.fromEntries(kept), changed };
}

function collectMark(
	doc: QueryDocumentSnapshot,
	spaces: Map<string, SpaceMarks>,
	report: ReadMarksReport,
): void {
	report.subscriptionsWithMark++;
	const userId = (doc.get('userId') || doc.get('user.uid')) as string | undefined;
	const statementId = doc.get('statementId') as string | undefined;
	const parentId = (doc.get('parentId') || doc.get('statement.parentId')) as string | undefined;
	const topParentId = (doc.get('topParentId') || doc.get('statement.topParentId')) as
		| string
		| undefined;
	if (!userId || !statementId || (!topParentId && parentId !== 'top')) {
		report.withoutSpace++;

		return;
	}
	const spaceId = readMarksSpaceOf({ statementId, parentId, topParentId });
	if (!spaceId) {
		report.onSpaces++;

		return;
	}

	const marksId = getReadMarksId(userId, spaceId);
	const space = spaces.get(marksId) ?? { userId, topParentId: spaceId, seen: {} };
	const at = Number(doc.get('lastReadTimestamp') || doc.get('lastUpdate')) || 0;
	space.seen[statementId] = { count: Number(doc.get('seenMessageCount')), at };
	spaces.set(marksId, space);
}

async function scanSubscriptions(
	db: Firestore,
	report: ReadMarksReport,
): Promise<Map<string, SpaceMarks>> {
	const spaces = new Map<string, SpaceMarks>();
	// 0 is left out: it says the same as no mark on what the person wrote.
	const query = db
		.collection(Collections.statementsSubscribe)
		.where('seenMessageCount', '>', 0)
		.orderBy('seenMessageCount')
		.limit(SUBSCRIPTION_PAGE_SIZE);
	let last: QueryDocumentSnapshot | undefined;
	for (;;) {
		const page = await (last ? query.startAfter(last) : query).get();
		page.docs.forEach((doc) => collectMark(doc, spaces, report));
		if (page.docs.length < SUBSCRIPTION_PAGE_SIZE) return spaces;
		last = page.docs[page.docs.length - 1];
	}
}

/** Merges one person's marks for one space; returns how many marks are new or higher. */
async function mergeSpace(
	db: Firestore,
	marksId: string,
	{ userId, topParentId, seen }: SpaceMarks,
	execute: boolean,
	now: number,
): Promise<number> {
	const ref = db.collection(Collections.readMarks).doc(marksId);

	return db.runTransaction(async (transaction) => {
		const stored = ((await transaction.get(ref)).data() as ReadMarks | undefined)?.seen ?? {};
		const merged = mergeMarks(stored, seen);
		if (execute && merged.changed > 0) {
			const marks: ReadMarks = { userId, topParentId, seen: merged.seen, lastUpdate: now };
			transaction.set(ref, marks);
		}

		return merged.changed;
	});
}

/** Runs the backfill. Writes only when `execute` is true. */
export async function backfillReadMarks(
	db: Firestore,
	execute: boolean,
	now: number = Date.now(),
): Promise<ReadMarksReport> {
	const report: ReadMarksReport = {
		execute,
		subscriptionsWithMark: 0,
		onSpaces: 0,
		withoutSpace: 0,
		documents: 0,
		marksToWrite: 0,
		documentsWritten: 0,
		failed: 0,
	};
	const spaces = await scanSubscriptions(db, report);
	report.documents = spaces.size;

	for (const [marksId, space] of spaces) {
		try {
			const changed = await mergeSpace(db, marksId, space, execute, now);
			report.marksToWrite += changed;
			if (execute && changed > 0) report.documentsWritten++;
		} catch (error) {
			report.failed++;
			console.error(`backfillReadMarks: one document failed: ${(error as Error)?.message}`);
		}
	}

	return report;
}

async function main(): Promise<void> {
	const project = process.env.GCLOUD_PROJECT;
	if (!project) {
		console.error('Usage: GCLOUD_PROJECT=<proj> npx tsx scripts/backfillReadMarks.ts [--execute]');
		process.exit(1);
	}
	if (getApps().length === 0) initializeApp({ projectId: project });

	const execute = process.argv.includes('--execute');
	const report = await backfillReadMarks(getFirestore(), execute);
	console.info(
		`# backfillReadMarks - project=${project} ${execute ? '(EXECUTE)' : '(DRY-RUN)'}\n` +
			JSON.stringify(report, null, 2),
	);
}

if (require.main === module) {
	main().catch((error: unknown) => {
		console.error('backfillReadMarks failed:', (error as Error)?.message);
		process.exit(1);
	});
}
