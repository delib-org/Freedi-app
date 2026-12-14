import m from 'mithril';
import { IMPACT_ESTIMATES_COLLECTION, impactEstimateSettingsOf } from '@freedi/shared-types';
import type { ImpactEstimate, ImpactEstimateSettings, Statement } from '@freedi/shared-types';
import { collection, db, query, where } from '../firebase';
import type { QueryConstraint, Unsubscribe } from '../firebase';
import { resilientOnSnapshot } from '../resilientListeners';

/**
 * The lesson's impact estimates, live (docs/ia/join-class-impact-estimate.md).
 * Three listeners at most, each with exactly the query the rules allow:
 *
 *   own      the author:     mainId == lesson, authorId == me
 *   class    classmates:     mainId == lesson, status == 'ready'   (only with the classmates switch on)
 *   teacher  the teacher:    mainId == lesson
 *
 * `syncImpactEstimates` is called on every draw and only re-subscribes when its
 * inputs changed. With the feature off no listener runs at all. A listener that
 * fails is logged and retried by `resilientOnSnapshot`; nothing reaches the UI.
 */

type Slot = 'own' | 'class' | 'teacher';

const SLOTS: readonly Slot[] = ['own', 'class', 'teacher'];

const LISTENER_NAME: Record<Slot, string> = {
	own: 'impactEstimatesOwn',
	class: 'impactEstimatesClass',
	teacher: 'impactEstimatesTeacher',
};

/** How long the arrival sentence stays in the live region before it is cleared for the next one. */
export const ARRIVAL_ANNOUNCE_MS = 4000;

const SETTINGS_OFF: ImpactEstimateSettings = {
	enabled: false,
	packId: null,
	showToClassmates: false,
};

interface Watch {
	key: string | null;
	stop: Unsubscribe | null;
	estimates: Map<string, ImpactEstimate>;
	loaded: boolean;
}

function emptyWatch(): Watch {
	return { key: null, stop: null, estimates: new Map(), loaded: false };
}

const watches: Record<Slot, Watch> = {
	own: emptyWatch(),
	class: emptyWatch(),
	teacher: emptyWatch(),
};

let lessonId = '';
let settings: ImpactEstimateSettings = SETTINGS_OFF;
/** Own estimates already announced (or already there when the listener started). */
const announced = new Set<string>();
/** The own listener has heard from the server: what arrives from now on is new. */
let ownPrimed = false;
let arrivalShown = false;
let arrivalTimer: ReturnType<typeof setTimeout> | null = null;

export interface EstimateWatchInput {
	/** The lesson (main statement); null stops everything. */
	main: Statement | null | undefined;
	role: 'student' | 'teacher';
	uid: string | null;
}

function constraintsOf(slot: Slot, mainId: string, uid: string | null): QueryConstraint[] {
	const lesson = where('mainId', '==', mainId);
	if (slot === 'own') return [lesson, where('authorId', '==', uid)];
	if (slot === 'class') return [lesson, where('status', '==', 'ready')];

	return [lesson];
}

function wantedKey(
	slot: Slot,
	input: EstimateWatchInput,
	next: ImpactEstimateSettings,
): string | null {
	const mainId = input.main?.statementId;
	if (!mainId || !next.enabled) return null;
	if (slot === 'teacher') return input.role === 'teacher' ? mainId : null;
	if (input.role !== 'student' || !input.uid) return null;
	if (slot === 'class' && !next.showToClassmates) return null;

	return `${mainId}:${input.uid}`;
}

function arrivalKey(estimate: ImpactEstimate): string {
	return `${estimate.proposalId}:${estimate.textKey}`;
}

function announceArrival(): void {
	arrivalShown = true;
	if (arrivalTimer) clearTimeout(arrivalTimer);
	arrivalTimer = setTimeout(() => {
		arrivalTimer = null;
		arrivalShown = false;
		m.redraw();
	}, ARRIVAL_ANNOUNCE_MS);
}

/** The author's line arrived: say so once per estimate, never for what was there at the start. */
function noteOwnArrivals(estimates: readonly ImpactEstimate[], fromServer: boolean): void {
	const fresh = estimates.filter(
		(estimate) => estimate.status === 'ready' && !announced.has(arrivalKey(estimate)),
	);
	for (const estimate of fresh) announced.add(arrivalKey(estimate));
	if (ownPrimed && fresh.length > 0) announceArrival();
	if (fromServer) ownPrimed = true;
}

function stopSlot(slot: Slot): void {
	const watch = watches[slot];
	watch.stop?.();
	watches[slot] = emptyWatch();
	if (slot === 'own') ownPrimed = false;
}

function startSlot(slot: Slot, key: string, mainId: string, uid: string | null): void {
	const watch = emptyWatch();
	watch.key = key;
	watches[slot] = watch;
	try {
		watch.stop = resilientOnSnapshot(
			LISTENER_NAME[slot],
			query(collection(db, IMPACT_ESTIMATES_COLLECTION), ...constraintsOf(slot, mainId, uid)),
			(snap) => {
				const estimates = snap.docs.map((d) => d.data() as ImpactEstimate);
				watch.estimates = new Map(estimates.map((estimate) => [estimate.proposalId, estimate]));
				watch.loaded = true;
				if (slot === 'own') noteOwnArrivals(estimates, !snap.metadata.fromCache);
				m.redraw();
			},
			(error) => {
				console.error('[impactEstimate] listener error', {
					operation: `impactEstimateStore.${slot}`,
					mainId,
					code: error.code,
				});
			},
		);
	} catch (error) {
		// The estimate is a comment on the lesson: it may be missing, it may never break the screen.
		console.error('[impactEstimate] could not start the listener', {
			operation: `impactEstimateStore.${slot}`,
			mainId,
			error,
		});
	}
}

/** Keep exactly the listeners this viewer needs running. Safe to call on every draw. */
export function syncImpactEstimates(input: EstimateWatchInput): void {
	const next = impactEstimateSettingsOf(input.main);
	const mainId = input.main?.statementId ?? '';
	if (mainId !== lessonId) {
		lessonId = mainId;
		announced.clear();
	}
	settings = mainId ? next : SETTINGS_OFF;
	for (const slot of SLOTS) {
		const key = wantedKey(slot, input, next);
		if (key === watches[slot].key) continue;
		stopSlot(slot);
		if (key !== null) startSlot(slot, key, mainId, input.uid);
	}
}

/** The viewer left the lesson: every listener closes and nothing is shown any more. */
export function stopImpactEstimates(): void {
	for (const slot of SLOTS) stopSlot(slot);
	settings = SETTINGS_OFF;
	lessonId = '';
	announced.clear();
	arrivalShown = false;
	if (arrivalTimer) clearTimeout(arrivalTimer);
	arrivalTimer = null;
}

/** The lesson's settings as the listeners last saw them (all off when nothing is watched). */
export function estimateSettings(): ImpactEstimateSettings {
	return settings;
}

/** The lesson the listeners watch ('' when none). */
export function estimateLessonId(): string {
	return lessonId;
}

/** The estimate of one proposal, from whichever listener this viewer has. */
export function estimateFor(proposalId: string): ImpactEstimate | null {
	return (
		watches.teacher.estimates.get(proposalId) ??
		watches.own.estimates.get(proposalId) ??
		watches.class.estimates.get(proposalId) ??
		null
	);
}

/** The teacher's listener has answered. */
export function teacherEstimatesLoaded(): boolean {
	return watches.teacher.loaded;
}

/** Everything a student may read has answered (their own, and the class's when the switch is on). */
export function studentEstimatesLoaded(): boolean {
	if (!watches.own.loaded) return false;

	return watches.class.key === null || watches.class.loaded;
}

/** A read of the class's estimates for the rating lists, which take them at list refresh only. */
export interface EstimateSource {
	loaded: boolean;
	of: (proposalId: string) => ImpactEstimate | null;
}

/** The class's estimates, or null when classmates do not see them (switch off, feature off). */
export function classmateEstimateSource(): EstimateSource | null {
	const watch = watches.class;
	if (!settings.enabled || !settings.showToClassmates || watch.key === null) return null;

	return { loaded: watch.loaded, of: (proposalId) => watch.estimates.get(proposalId) ?? null };
}

/** True for a few seconds after the author's line arrived: the live region says it once. */
export function estimateArrived(): boolean {
	return arrivalShown;
}
