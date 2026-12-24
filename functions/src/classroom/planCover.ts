import { randomUUID } from 'node:crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import {
	CLASS_GAMES_SUBCOLLECTION,
	CLASS_PLAN_COVERS_PER_DAY,
	type ClassGame,
	type ClassPlan,
	type ClassPlanCoverRequest,
	type ClassPlanCoverResponse,
} from '@freedi/shared-types';
import { coverDownloadUrl, COVER_IMAGE, type CoverSource } from '../agora/libraryCover';
import type { CoverProvider } from '../agora/libraryCoverProvider';
import { runCover } from '../agora/libraryCoverRun';
import { logError } from '../utils/errorHandling';
import { loadOwnPlan, planRef } from './classPlanAccess';
import { ClassroomError } from './classroomErrors';

/**
 * An AI picture for the cover of a plan's card on the teacher's screens. Built only from what the
 * teacher wrote (the plan's title and its games' questions): never a student's word. The Agora
 * library's pipeline (brief, moderation, painting) is reused as it is.
 */

const MAX_QUESTIONS = 3;
const MAX_QUESTION_LENGTH = 240;
const MAX_TITLE_LENGTH = 120;
const COVER_FILE_PREFIX = 'cover-ai-';

/** The slice of a Storage bucket this module uses (the real bucket, or a stub in tests). */
export interface CoverBucket {
	name: string;
	file: (path: string) => {
		save: (bytes: Buffer, options: object) => Promise<unknown>;
		delete: () => Promise<unknown>;
	};
}

export interface PlanCoverDeps {
	provider: CoverProvider;
	bucket: CoverBucket;
	emulatorHost: string | undefined;
	now: () => number;
}

const clip = (text: string | undefined, max: number): string =>
	(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** The plan's question: each game's challenge question, else its first question. */
export function questionsOf(games: readonly ClassGame[]): string[] {
	const found: string[] = [];
	for (const game of games) {
		if (game.removedAt !== undefined || game.deletingAt !== undefined) continue;
		const questions = game.snapshot?.questions ?? [];
		const pick = questions.find((q) => q.classRole === 'challenge' && q.text.trim() !== '');
		const text = clip(
			(pick ?? questions.find((q) => q.text.trim() !== ''))?.text,
			MAX_QUESTION_LENGTH,
		);
		if (text !== '' && !found.includes(text)) found.push(text);
	}

	return found.slice(0, MAX_QUESTIONS);
}

export function coverSourceOfPlan(
	plan: Pick<ClassPlan, 'title'>,
	games: readonly ClassGame[],
): CoverSource {
	const questions = questionsOf(games);

	return {
		title: clip(plan.title, MAX_TITLE_LENGTH),
		summary: '',
		framingText: '',
		challengeQuestion: questions.join(' / '),
		characters: [],
		scenes: [],
	};
}

/** UTC calendar day of a time, the key the day's counter is kept under. */
export function dayOf(now: number): string {
	return new Date(now).toISOString().slice(0, 10);
}

/** The counter after one more picture, or null when today's pictures are used up. */
export function countPlanCover(
	plan: Pick<ClassPlan, 'coversDay' | 'coversToday'>,
	now: number,
): { coversDay: string; coversToday: number } | null {
	const today = dayOf(now);
	const used = plan.coversDay === today ? (plan.coversToday ?? 0) : 0;
	if (used >= CLASS_PLAN_COVERS_PER_DAY) return null;

	return { coversDay: today, coversToday: used + 1 };
}

export function planCoverObjectPath(planId: string, now: number): string {
	return `classPlans/${planId}/${COVER_FILE_PREFIX}${now}.webp`;
}

/** A plan that was taken off the lists gets no new picture. */
function assertOnLists(plan: ClassPlan): void {
	if (typeof plan.removedAt === 'number') {
		throw new ClassroomError('failed-precondition', 'The lesson plan is archived');
	}
}

/** Best effort: a file that cannot be deleted must not fail the teacher's request. */
async function deleteFile(
	bucket: CoverBucket,
	path: string | undefined,
	uid: string,
	planId: string,
) {
	if (!path) return;
	try {
		await bucket.file(path).delete();
	} catch (error) {
		logError(error, {
			operation: 'classroom.planCover.deleteFile',
			userId: uid,
			metadata: { planId, path },
		});
	}
}

async function gamesOfPlan(firestore: Firestore, planId: string): Promise<ClassGame[]> {
	const snap = await planRef(firestore, planId).collection(CLASS_GAMES_SUBCOLLECTION).get();

	return snap.docs.map((doc) => doc.data() as ClassGame);
}

/** Take one of today's pictures, or say the day is used up. Returns how many are left. */
async function reserve(
	firestore: Firestore,
	uid: string,
	planId: string,
	now: number,
): Promise<number> {
	return firestore.runTransaction(async (tx) => {
		const ref = planRef(firestore, planId);
		const plan = (await tx.get(ref)).data() as ClassPlan | undefined;
		if (!plan || plan.ownerUid !== uid) {
			throw new ClassroomError('permission-denied', 'That lesson plan is not yours');
		}
		const next = countPlanCover(plan, now);
		if (!next) {
			throw new ClassroomError(
				'resource-exhausted',
				'Picture limit reached for today',
				'cover-limit',
			);
		}
		tx.update(ref, next);

		return CLASS_PLAN_COVERS_PER_DAY - next.coversToday;
	});
}

/** Give the picture back when nothing was painted. */
async function release(firestore: Firestore, planId: string): Promise<void> {
	await firestore.runTransaction(async (tx) => {
		const ref = planRef(firestore, planId);
		const plan = (await tx.get(ref)).data() as ClassPlan | undefined;
		if (!plan?.coversToday) return;
		tx.update(ref, { coversToday: plan.coversToday - 1 });
	});
}

async function removeCover(
	firestore: Firestore,
	deps: PlanCoverDeps,
	uid: string,
	plan: ClassPlan,
): Promise<ClassPlanCoverResponse> {
	if (!plan.coverUrl && !plan.coverPath) return {};
	await planRef(firestore, plan.planId).update({
		coverUrl: FieldValue.delete(),
		coverPath: FieldValue.delete(),
		lastUpdate: deps.now(),
	});
	await deleteFile(deps.bucket, plan.coverPath, uid, plan.planId);

	return {};
}

async function paintCover(
	firestore: Firestore,
	deps: PlanCoverDeps,
	uid: string,
	plan: ClassPlan,
): Promise<ClassPlanCoverResponse> {
	const { planId } = plan;
	const games = await gamesOfPlan(firestore, planId);
	const remaining = await reserve(firestore, uid, planId, deps.now());
	try {
		const outcome = await runCover(coverSourceOfPlan(plan, games), deps.provider, (error) =>
			logError(error, { operation: 'classroom.planCover.step', userId: uid, metadata: { planId } }),
		);
		if (outcome.kind === 'refused') {
			await release(firestore, planId);
			throw new ClassroomError(
				'invalid-argument',
				'This question cannot be illustrated',
				'cover-refused',
			);
		}
		const at = deps.now();
		const coverPath = planCoverObjectPath(planId, at);
		const token = randomUUID();
		await deps.bucket.file(coverPath).save(outcome.bytes, {
			contentType: 'image/webp',
			metadata: {
				cacheControl: 'public, max-age=31536000',
				metadata: { firebaseStorageDownloadTokens: token },
			},
		});
		const coverUrl = coverDownloadUrl(deps.bucket.name, coverPath, token, deps.emulatorHost);
		// The old file is whatever the plan holds now: a second paint may have landed meanwhile.
		const oldPath = await firestore.runTransaction(async (tx) => {
			const ref = planRef(firestore, planId);
			const current = (await tx.get(ref)).data() as ClassPlan | undefined;
			tx.update(ref, { coverUrl, coverPath, lastUpdate: at });

			return current?.coverPath;
		});
		await deleteFile(deps.bucket, oldPath, uid, planId);
		console.info('[classPlanCover]', {
			uid,
			planId,
			model: COVER_IMAGE.MODEL,
			approxCostUsd: COVER_IMAGE.APPROX_COST_USD,
		});

		return { coverUrl, remainingToday: remaining };
	} catch (error) {
		if (error instanceof ClassroomError) throw error;
		await release(firestore, planId).catch(() => undefined);
		throw error;
	}
}

/** The callable's body: the owner paints a new picture for the plan's card, or removes it. */
export async function runPlanCover(
	firestore: Firestore,
	deps: PlanCoverDeps,
	uid: string,
	req: ClassPlanCoverRequest,
): Promise<ClassPlanCoverResponse> {
	if (typeof req?.planId !== 'string' || req.planId === '' || req.planId.includes('/')) {
		throw new ClassroomError('invalid-argument', 'planId is required');
	}
	if (req.action !== 'paint' && req.action !== 'remove') {
		throw new ClassroomError('invalid-argument', 'action must be paint or remove');
	}
	const plan = await loadOwnPlan(firestore, uid, req.planId);
	if (req.action === 'remove') return removeCover(firestore, deps, uid, plan);
	assertOnLists(plan);

	return paintCover(firestore, deps, uid, plan);
}
