/**
 * The missing-mechanisms log of the Class impact estimate: a read-only report.
 *
 * Every proposal no mechanism card could compute is logged in `impactModelGaps`
 * (functions/src/impactEstimate/gapLog.ts) with its words and its lesson, and
 * nothing that says who wrote it. This prints them, newest first, grouped by
 * lesson, so the model's authors see which mechanisms to add next.
 * It WRITES NOTHING.
 *
 * USAGE
 *   # production (read-only; application-default credentials)
 *   npx tsx scripts/impact-model-gaps.ts wizcol-app
 *
 *   # emulator: the project, then the Firestore emulator host
 *   npx tsx scripts/impact-model-gaps.ts freedi-test localhost:8081
 *
 *   # only the last N days (default: everything still kept, 90 days)
 *   npx tsx scripts/impact-model-gaps.ts wizcol-app --days=14
 */

import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
	IMPACT_MODEL_GAPS_COLLECTION,
	type ImpactModelGap,
} from '../packages/shared-types/src/models/classroom/impactEstimate';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DAYS_FLAG = '--days=';

interface Options {
	project: string;
	emulatorHost?: string;
	days?: number;
}

function readOptions(argv: string[]): Options {
	const positional = argv.filter((arg) => !arg.startsWith('--'));
	const daysArg = argv.find((arg) => arg.startsWith(DAYS_FLAG));
	const days = daysArg ? Number(daysArg.slice(DAYS_FLAG.length)) : undefined;
	const [project, emulatorHost] = positional;
	if (!project || (days !== undefined && !(days > 0))) {
		console.error(
			'Usage: npx tsx scripts/impact-model-gaps.ts <project> [emulatorHost] [--days=N]',
		);
		process.exit(1);
	}

	return { project, emulatorHost, days };
}

interface LessonGaps {
	mainId: string;
	lessonTitle: string;
	gaps: ImpactModelGap[];
}

/** Newest first inside a lesson; lessons ordered by their newest gap. */
function groupByLesson(gaps: ImpactModelGap[]): LessonGaps[] {
	const lessons = new Map<string, LessonGaps>();
	for (const gap of [...gaps].sort((a, b) => b.createdAt - a.createdAt)) {
		const lesson = lessons.get(gap.mainId) ?? {
			mainId: gap.mainId,
			lessonTitle: gap.lessonTitle,
			gaps: [],
		};
		lesson.gaps.push(gap);
		lessons.set(gap.mainId, lesson);
	}

	return [...lessons.values()];
}

function dateOf(ms: number): string {
	return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
}

function printLesson(lesson: LessonGaps): void {
	console.info(
		`\n${lesson.lessonTitle || '(no title)'}  [${lesson.mainId}]  ${lesson.gaps.length}`,
	);
	for (const gap of lesson.gaps) {
		const card = gap.cardId ? `card without formulas: ${gap.cardId}` : 'no card';
		console.info(`  ${dateOf(gap.createdAt)}  (${gap.packId ?? 'no pack'}, ${card})`);
		console.info(`    ${gap.text}`);
	}
}

async function main(): Promise<void> {
	const options = readOptions(process.argv.slice(2));
	if (options.emulatorHost) process.env.FIRESTORE_EMULATOR_HOST = options.emulatorHost;
	if (getApps().length === 0) initializeApp({ projectId: options.project });
	const collection = getFirestore().collection(IMPACT_MODEL_GAPS_COLLECTION);
	const snapshot = await (options.days
		? collection.where('createdAt', '>=', Date.now() - options.days * MS_PER_DAY).get()
		: collection.get());
	const lessons = groupByLesson(snapshot.docs.map((doc) => doc.data() as ImpactModelGap));

	console.info(
		`${snapshot.size} proposals without a mechanism, in ${lessons.length} lessons (${options.project}${
			options.emulatorHost ? `, emulator ${options.emulatorHost}` : ''
		})`,
	);
	lessons.forEach(printLesson);
}

main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
});
