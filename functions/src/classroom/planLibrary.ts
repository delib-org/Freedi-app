import type { Firestore } from 'firebase-admin/firestore';
import {
	CLASS_GAMES_SUBCOLLECTION,
	CLASS_PLANS_COLLECTION,
	Collections,
} from '@freedi/shared-types';
import type { ClassGame, ClassLibraryPlan, ClassPlan } from '@freedi/shared-types';
import { gameRef, loadOwnGame, loadOwnPlan, planRef } from './classPlanAccess';
import { ClassroomError } from './classroomErrors';

/**
 * The games library (docs/ia/join-class-plan-library.md): every plan a system admin made is there
 * for every teacher, to start a game from or to copy. There is no "shared" mark: whoever is a
 * system admin now is who the library is read from, and an archived plan leaves it. The plan
 * documents stay readable and writable by their owner alone; teachers get them only from here.
 */

/** Firestore's limit of values in one `in` filter. */
const IN_LIMIT = 30;

const isListed = (item: { removedAt?: number; deletingAt?: number }): boolean =>
	typeof item.removedAt !== 'number' && typeof item.deletingAt !== 'number';

export interface OwnedLibraryPlan {
	ownerUid: string;
	plan: ClassLibraryPlan;
}

async function plansOf(firestore: Firestore, owners: readonly string[]): Promise<ClassPlan[]> {
	const snap = await firestore
		.collection(CLASS_PLANS_COLLECTION)
		.where('ownerUid', 'in', owners)
		.get();

	return snap.docs.map((doc) => doc.data() as ClassPlan).filter(isListed);
}

/** Null for a plan with nothing in it to play or copy. */
async function withGames(firestore: Firestore, plan: ClassPlan): Promise<OwnedLibraryPlan | null> {
	const snap = await planRef(firestore, plan.planId).collection(CLASS_GAMES_SUBCOLLECTION).get();
	const games = snap.docs
		.map((doc) => doc.data() as ClassGame)
		.filter((game) => isListed(game) && game.ownerUid === plan.ownerUid)
		.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
		.map(({ gameId, title, order, snapshot }) => ({ gameId, title, order, snapshot }));
	if (games.length === 0) return null;
	const { planId, title, lastUpdate, coverUrl } = plan;

	return {
		ownerUid: plan.ownerUid,
		plan: { planId, title, lastUpdate, ...(coverUrl ? { coverUrl } : {}), games },
	};
}

/** Every plan of every system admin, the newest change first. The owner is for the server only. */
export async function readPlanLibrary(firestore: Firestore): Promise<OwnedLibraryPlan[]> {
	const admins = await firestore
		.collection(Collections.users)
		.where('systemAdmin', '==', true)
		.get();
	const uids = admins.docs.map((doc) => doc.id);
	const chunks: string[][] = [];
	for (let at = 0; at < uids.length; at += IN_LIMIT) chunks.push(uids.slice(at, at + IN_LIMIT));
	const plans = (await Promise.all(chunks.map((chunk) => plansOf(firestore, chunk)))).flat();
	const read = await Promise.all(plans.map((plan) => withGames(firestore, plan)));

	return read
		.filter((entry): entry is OwnedLibraryPlan => entry !== null)
		.sort((a, b) => b.plan.lastUpdate - a.plan.lastUpdate);
}

/** What one teacher is shown: her own plans are on her own list already. */
export function libraryFor(uid: string, library: readonly OwnedLibraryPlan[]): ClassLibraryPlan[] {
	return library.filter((entry) => entry.ownerUid !== uid).map((entry) => entry.plan);
}

async function isAdmin(firestore: Firestore, uid: string): Promise<boolean> {
	const snap = await firestore.collection(Collections.users).doc(uid).get();

	return snap.exists && snap.data()?.systemAdmin === true;
}

/** The plan and the game a teacher may start: her own, or one that is in the library now. */
export async function loadStartable(
	firestore: Firestore,
	actorUid: string,
	planId: string,
	gameId: string,
): Promise<{ plan: ClassPlan; game: ClassGame }> {
	const snap = await planRef(firestore, planId).get();
	const found = snap.exists ? (snap.data() as ClassPlan) : null;
	const owner =
		found && found.ownerUid !== actorUid && (await isAdmin(firestore, found.ownerUid))
			? found.ownerUid
			: actorUid;
	const plan = await loadOwnPlan(firestore, owner, planId);
	const game = await loadOwnGame(firestore, owner, planId, gameId);
	if (owner !== actorUid && !(isListed(plan) && isListed(game))) {
		throw new ClassroomError('not-found', 'That plan is not in the library any more');
	}

	return { plan, game };
}

/** What a start must find unchanged in its own transaction. */
export const startGuards = (firestore: Firestore, planId: string, gameId: string) => [
	planRef(firestore, planId),
	gameRef(firestore, planId, gameId),
];
