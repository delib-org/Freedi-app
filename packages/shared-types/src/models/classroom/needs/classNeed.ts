import { InferOutput, number, object, optional, string } from 'valibot';

/**
 * Needs game: one of the class's needs, after the mix (architecture 2.1).
 * Kind A leaves the numbers empty; kind B fills them (brief section 10). Scoring never
 * reads them: it works on "this proposal answers this need to this degree".
 */
export const ClassNeedSchema = object({
	/** 'n1'..'n12': also the number shown everywhere. */
	needId: string(),
	text: string(),
	/** How many raw needs joined it. Not who. */
	sourceCount: number(),
	/** Set when the pick closes; recomputed on entering Compare. */
	points: optional(number()),
	/** The teacher changed the text. */
	editedAt: optional(number()),
	/** The language check of the text could not answer: the teacher is asked to look. */
	uncheckedAt: optional(number()),
	// Kind B. Kind A leaves all of them absent.
	amount: optional(number()),
	unit: optional(string()),
	perPerson: optional(number()),
	roleId: optional(string()),
});
export type ClassNeed = InferOutput<typeof ClassNeedSchema>;

/** The id of the n-th class need, 1-based: 'n1'. */
export function classNeedId(n: number): string {
	return `n${n}`;
}

/** The mix aims at ten; a sentence the teacher takes out may make it up to this many. */
export const CLASS_NEEDS_MAX = 12;
