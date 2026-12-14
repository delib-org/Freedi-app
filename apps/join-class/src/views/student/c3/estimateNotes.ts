import type m from 'mithril';
import type { Statement } from '@freedi/shared-types';
import { estimateNote } from '@/components/EstimateLine';
import { estimatePath } from '@/lib/classroom/estimateRoutes';
import { estimateViewOf } from '@/lib/classroom/impactEstimate';
import type { EstimateSnapshot } from '@/lib/classroom/impactEstimateSnapshot';
import {
	estimateFor,
	estimateLessonId,
	estimateSettings,
} from '@/lib/classroom/impactEstimateStore';

/**
 * The estimate line on the student's cards (IA 4.1). The author's own line is
 * live: it may appear while the card is on screen. A classmate's line comes from
 * the list's snapshot, taken when the list was drawn. Both return undefined when
 * there is nothing to show, so the card is drawn exactly as today.
 */

/** The id of a card's proposal text: it describes the card's "why?" link. */
export function proposalTextId(proposalId: string): string {
	return `proposal-text-${proposalId}`;
}

function hrefOf(proposalId: string): string {
	return estimatePath('m', estimateLessonId(), proposalId);
}

export interface OwnNoteOptions {
	/** Under the write box, outside any card. */
	standalone?: boolean;
	/** The proposal text has `proposalTextId` on this screen. */
	described?: boolean;
}

/** The author's line under their own sent proposal. */
export function ownEstimateNote(
	proposal: Statement,
	options: OwnNoteOptions = {},
): m.Children | undefined {
	const proposalId = proposal.statementId;

	return estimateNote({
		view: estimateViewOf({
			audience: 'author',
			settings: estimateSettings(),
			estimate: estimateFor(proposalId),
			proposal: { text: proposal.statement, hidden: proposal.hide === true },
		}),
		href: hrefOf(proposalId),
		proposalId,
		standalone: options.standalone,
		describedBy: options.described ? proposalTextId(proposalId) : undefined,
	});
}

/** A classmate's line on a rating card: only what the list's snapshot holds. */
export function classmateEstimateNote(
	item: Statement,
	snapshot: EstimateSnapshot,
): m.Children | undefined {
	const proposalId = item.statementId;

	return estimateNote({
		view: estimateViewOf({
			audience: 'classmate',
			settings: estimateSettings(),
			estimate: snapshot.of(proposalId),
			proposal: { text: item.statement, hidden: item.hide === true },
		}),
		href: hrefOf(proposalId),
		proposalId,
		describedBy: proposalTextId(proposalId),
	});
}
