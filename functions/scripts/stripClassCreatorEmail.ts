/**
 * Class pentest H-1: remove `creator.email` from every statement that belongs to Class
 * (homes `jcTeacher_*` / `jcClass_*`, lessons, and everything under them). Logic and
 * report live in src/migrations/stripClassCreatorEmail.ts.
 *
 * Dry run by default: lists the statements that carry an email (ids only, never the
 * address) and writes nothing. Run it on the project you mean, read the list, then
 * add --execute.
 *
 * USAGE (from functions/):
 *   # dry run (no writes):
 *   GCLOUD_PROJECT=<proj> npx tsx scripts/stripClassCreatorEmail.ts
 *   # write:
 *   GCLOUD_PROJECT=<proj> npx tsx scripts/stripClassCreatorEmail.ts --execute
 *   # also null a non-null creator.photoURL:
 *   GCLOUD_PROJECT=<proj> npx tsx scripts/stripClassCreatorEmail.ts --execute --photo
 *   # production additionally needs --confirm-prod:
 *   GCLOUD_PROJECT=<prod> npx tsx scripts/stripClassCreatorEmail.ts --execute --confirm-prod
 *   # against an emulator:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:<port> GCLOUD_PROJECT=freedi-test npx tsx scripts/stripClassCreatorEmail.ts
 */
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
	formatStripReport,
	stripClassCreatorEmail,
} from '../src/migrations/stripClassCreatorEmail';
import { checkBackfillRun } from '../src/migrations/backfillRunGuard';

async function main(): Promise<void> {
	const guard = checkBackfillRun({
		project: process.env.GCLOUD_PROJECT,
		emulatorHost: process.env.FIRESTORE_EMULATOR_HOST,
		argv: process.argv,
	});
	if (!guard.ok) {
		console.error(guard.reason);
		process.exit(1);
	}
	if (getApps().length === 0) initializeApp({ projectId: guard.project });

	const report = await stripClassCreatorEmail(getFirestore(), {
		execute: guard.execute,
		includePhoto: process.argv.includes('--photo'),
	});
	console.info(
		`# strip class creator email — project=${guard.project} ` +
			`${guard.execute ? '(EXECUTE)' : '(DRY-RUN)'}` +
			formatStripReport(report),
	);
}

main().catch((error: unknown) => {
	console.error('stripClassCreatorEmail failed:', error);
	process.exit(1);
});
