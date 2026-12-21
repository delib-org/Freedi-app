/**
 * A needs game to try by hand, with the real step times: turns a seeded lesson into the game and
 * gives it to `ownerUid`, who then finds it on the teacher's home. Emulator only.
 *   npx tsx scripts/needsGame/demoGame.ts <mainId> <ownerUid>
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { ClassGameSnapshot } from '@freedi/shared-types';
import { newGame } from '../../src/classroom/needs/engine/newGame';

const TITLE = 'פיצוח הצרכים: המגרש בהפסקות';
const QUESTION = 'איך נחלק את המגרש בהפסקות?';
const NAMES =
	'נועה אבי דנה עומר תמר יואב מאיה איתי שירה עידו ליאן רון יעל אורי הילה גיא מיכל נדב אלה תום רוני אסף'.split(
		' ',
	);

async function demoGame(mainId: string, ownerUid: string): Promise<void> {
	if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run this against an emulator only');
	const snapshot: ClassGameSnapshot = {
		questions: [{ key: 'q', text: QUESTION, order: 0, classRole: 'challenge' }],
		paragraphs: [],
		introVideos: [],
		settings: { classGameKind: 'needs' },
	};
	const game = newGame(mainId, snapshot, Date.now());
	if (!game) throw new Error('no game');
	const db = getFirestore(initializeApp({ projectId: process.env.GCLOUD_PROJECT }));
	const lesson = db.doc(`statements/${mainId}`);
	await lesson.update({
		statement: TITLE,
		creatorId: ownerUid,
		'creator.uid': ownerUid,
		defaultLanguage: 'he',
		'statementSettings.classGameKind': 'needs',
	});
	await db.doc(`classNeedsGames/${mainId}`).set(game);

	const main = (await lesson.get()).data();
	const subs = await db
		.collection('statementsSubscribe')
		.where('statementId', '==', mainId)
		.get();
	let student = 0;
	for (const sub of subs.docs) {
		const data = sub.data();
		if (data.role === 'admin') {
			const id = `${ownerUid}--${mainId}`;
			await db.doc(`statementsSubscribe/${id}`).set({
				...data,
				statement: main,
				statementsSubscribeId: id,
				userId: ownerUid,
				user: { ...data.user, uid: ownerUid },
			});
		} else {
			const displayName = NAMES[student++ % NAMES.length];
			await sub.ref.update({ 'user.displayName': displayName });
		}
	}
	console.info(JSON.stringify({ mainId, students: student }));
}

const [mainId, ownerUid] = process.argv.slice(2);
demoGame(mainId, ownerUid).catch((error: unknown) => {
	console.info(error);
	process.exit(1);
});
