import {
	absorbedActivityIds,
	reconcileProcess,
	type OrganizationActivity,
	type Statement,
	type StudioProcess,
} from '@freedi/shared-types';

/**
 * Pure selection logic behind the process readers in `@/db/process`: which
 * top questions and link records are processes of an organization, and what
 * "the process you see" is for one of them. No React, no Firestore.
 */

/** One row of the Processes list before it is reconciled into a full process. */
export interface ProcessEntry {
	processId: string;
	/** The top Statement; null until a linked one has loaded. */
	top: Statement | null;
	/** The board link record when the process is a linked item, else null. */
	link: OrganizationActivity | null;
	/** The stored process document, else null (a legacy process). */
	stored: StudioProcess | null;
}

export interface ProcessEntrySources {
	/** Top questions the organization owns (archived ones already left out). */
	ownedTops: readonly Statement[];
	/** The organization's link records (`organizationActivities`). */
	links: readonly OrganizationActivity[];
	/** The statements the board link records point at (those not owned). */
	linkedTops: readonly Statement[];
	/** Every stored process document of the organization. */
	stored: readonly StudioProcess[];
}

/**
 * The Processes list: owned tops plus link records made as board items (not
 * the ones a stage link made, `viaProcess`), minus anything that now sits in a
 * stage of ANOTHER process (IA Q9), minus archived processes.
 */
export function selectProcessEntries(sources: ProcessEntrySources): ProcessEntry[] {
	const { ownedTops, links, linkedTops, stored } = sources;
	const storedById = new Map(stored.map((process) => [process.processId, process]));
	const absorbed = absorbedActivityIds(stored);
	const ownedIds = new Set(ownedTops.map((top) => top.statementId));
	const linkedById = new Map(linkedTops.map((top) => [top.statementId, top]));
	const entries: ProcessEntry[] = [];

	const push = (entry: ProcessEntry) => {
		if (absorbed.has(entry.processId)) return;
		if (entry.stored?.archived) return;
		entries.push(entry);
	};

	for (const top of ownedTops) {
		push({
			processId: top.statementId,
			top,
			link: null,
			stored: storedById.get(top.statementId) ?? null,
		});
	}

	const seenLinked = new Set<string>();
	for (const link of links) {
		if (link.viaProcess) continue;
		if (ownedIds.has(link.statementId) || seenLinked.has(link.statementId)) continue;
		seenLinked.add(link.statementId);
		push({
			processId: link.statementId,
			top: linkedById.get(link.statementId) ?? null,
			link,
			stored: storedById.get(link.statementId) ?? null,
		});
	}

	return entries;
}

export interface ProcessViewInput {
	organizationId: string;
	stored: StudioProcess | null;
	top: Statement | null;
	children: readonly Statement[];
	/** The link record of the top for this organization, if any. */
	link: OrganizationActivity | null;
}

/**
 * "The process you see": stored stages plus one derived stage per activity no
 * stage holds (`reconcileProcess`). Null when the top is not this
 * organization's: neither owned, nor a board item, nor with a stored document.
 * A record a stage link made (`viaProcess`) is not a board item.
 */
export function buildProcessView(input: ProcessViewInput): StudioProcess | null {
	const { organizationId, stored, top, children, link } = input;
	if (!top) return stored;

	const boardLink = link && !link.viaProcess ? link : null;
	const owned = top.organizationId === organizationId;
	if (!owned && !boardLink && !stored) return null;

	return reconcileProcess(stored, { top, children: [...children], link: boardLink });
}

/** Newest activity first; ties by name, so the order is stable. */
export function byRecentActivity(a: StudioProcess, b: StudioProcess): number {
	return b.lastUpdate - a.lastUpdate || a.name.localeCompare(b.name);
}
