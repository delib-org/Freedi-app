/**
 * Turns a seeded lesson into a needs game with short parts, on an emulator. For the browser tests:
 *   FIRESTORE_EMULATOR_HOST=localhost:8091 GCLOUD_PROJECT=freedi-test \
 *     npx tsx scripts/needsGame/seedGame.ts <mainId> '{"waiting.countdown":4}' "The question?"
 * A fourth argument plans investigation questions:
 *   '{"settings":{"questionRounds":2,"questionsPlace":"beforeProposal"},"questions":["One?","Two?"]}'
 * A part that is not named in the JSON gets DEFAULT_SECONDS; a part with no time keeps none.
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { ClassGameSnapshot } from '@freedi/shared-types';
import { newGame } from '../../src/classroom/needs/engine/newGame';

const DEFAULT_SECONDS = 4;

interface Extra {
	settings?: ClassGameSnapshot['settings'];
	/** The teacher's investigation questions, in order. */
	questions?: string[];
}

async function seedGame(
	mainId: string,
	seconds: Record<string, number>,
	text: string,
	{ settings = {}, questions = [] }: Extra,
): Promise<void> {
	if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run this against an emulator only');
	const snapshot: ClassGameSnapshot = {
		questions: [
			{ key: 'q', text, order: 0, classRole: 'challenge' },
			...questions.map((question, i) => ({
				key: `guiding${i + 1}`,
				text: question,
				order: i,
				classRole: 'guiding' as const,
			})),
		],
		paragraphs: [],
		introVideos: [],
		settings: { ...settings, classGameKind: 'needs' },
	};
	const game = newGame(mainId, snapshot, Date.now());
	if (!game) throw new Error('no game');
	for (const step of game.plan.steps) {
		// New parts: the two round steps share one part object.
		step.parts = step.parts.map((part) => ({
			...part,
			seconds:
				part.seconds > 0 ? (seconds[`${step.key}.${part.key}`] ?? DEFAULT_SECONDS) : part.seconds,
		}));
	}
	const db = getFirestore(initializeApp({ projectId: process.env.GCLOUD_PROJECT }));
	await db.doc(`statements/${mainId}`).update({ 'statementSettings.classGameKind': 'needs' });
	await db.doc(`classNeedsGames/${mainId}`).set(game);
}

const [mainId, json = '{}', text = 'What should we do?', extra = '{}'] = process.argv.slice(2);
seedGame(
	mainId,
	JSON.parse(json) as Record<string, number>,
	text,
	JSON.parse(extra) as Extra,
).catch((error: unknown) => {
	console.info(error);
	process.exit(1);
});
