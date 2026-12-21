import { InferOutput, literal, number, object, optional, record, string, variant } from 'valibot';
import { normalizeForHash } from './words';

/**
 * Needs game: what a group writes (architecture 2.4, seam 3). Both members of the
 * union exist from the first build so kind B needs no migration.
 */
export const TextBodySchema = object({ form: literal('text'), text: string() });
export const AllocationBodySchema = object({
	form: literal('allocation'),
	/** needId -> amount of the plan's unit. Kind B only. */
	amounts: record(string(), number()),
	note: optional(string()),
});

export const ProposalBodySchema = variant('form', [TextBodySchema, AllocationBodySchema]);
export type ProposalBody = InferOutput<typeof ProposalBodySchema>;
export type TextBody = InferOutput<typeof TextBodySchema>;
export type AllocationBody = InferOutput<typeof AllocationBodySchema>;

export function textBody(text: string): TextBody {
	return { form: 'text', text };
}

/** The words a language check must read: the text, or an allocation's sentence only. */
export function textToModerate(body: ProposalBody): string {
	return body.form === 'text' ? body.text : (body.note ?? '');
}

/** True when the body says nothing: no words, or no amount above zero. */
export function isEmptyBody(body: ProposalBody): boolean {
	if (body.form === 'text') return body.text.trim() === '';

	return (
		!Object.values(body.amounts).some((amount) => amount > 0) && (body.note ?? '').trim() === ''
	);
}

/**
 * The meaning-bearing content as one string, the key of a check's cache. Text: the
 * text; allocation: needs sorted by id, so the order of keys never changes the key.
 * The server hashes it (the package carries no crypto).
 */
export function bodyKey(body: ProposalBody): string {
	if (body.form === 'text') return `text:${body.text}`;
	const parts = Object.keys(body.amounts)
		.sort()
		.map((needId) => `${needId}=${body.amounts[needId]}`);

	return `allocation:${parts.join(',')}`;
}

/** The body without what changes no meaning (spaces, final punctuation): equal strings are one proposal. */
export function comparableBody(body: ProposalBody): string {
	return body.form === 'text' ? bodyKey(textBody(normalizeForHash(body.text))) : bodyKey(body);
}
