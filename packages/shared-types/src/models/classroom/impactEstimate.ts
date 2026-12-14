/**
 * Impact estimate (docs/ia/join-class-impact-estimate.md): a short estimate of what
 * would happen if a proposal were carried out. It is a comment on a proposal, never a
 * Statement: one document per proposal, keyed by the proposal's `statementId`, written
 * by the server only.
 *
 * The words: "impact estimate" is the thing, `model` / `hypothesis` are its two kinds.
 * Never "evaluation" (that is the rating).
 */

/** `impactEstimates/{proposalId}`. Older estimates of an edited proposal: `.../history/{createdAt}`. */
export const IMPACT_ESTIMATES_COLLECTION = 'impactEstimates';
export const IMPACT_ESTIMATE_HISTORY_SUBCOLLECTION = 'history';
/** `impactModelGaps/{id}`: proposals no mechanism card could compute (server only). */
export const IMPACT_MODEL_GAPS_COLLECTION = 'impactModelGaps';
/** How long a gap-log entry is kept. */
export const IMPACT_MODEL_GAP_DAYS = 90;
/** The line's two sentences: each at most this long (IA §5). */
export const IMPACT_LINE_SENTENCE_MAX = 80;

/** `model`: computed from a mechanism card. `hypothesis`: an AI's guess, no model behind it. */
export type ImpactEstimateKind = 'model' | 'hypothesis';

/**
 * `pending`: the server was asked and has not answered. `ready`: show it.
 * `failed`: the calculation did not succeed; only the teacher is told.
 */
export type ImpactEstimateStatus = 'pending' | 'ready' | 'failed';

/** One titled block of the explanation page. The title is content (it comes from the pack). */
export interface ImpactEstimateBlock {
	title: string;
	/** A short headline, such as the range "100 עד 705 ₪ בחודש". */
	headline?: string;
	sentences: string[];
}

export interface ImpactEstimatePayer {
	who: string;
	text: string;
}

/** What the teacher chose for the lesson (`statementSettings.impactEstimate` on the main statement). */
export interface ImpactEstimateSettings {
	enabled: boolean;
	/** The model pack; `null` = no model, every proposal gets a hypothesis. */
	packId: string | null;
	/** Do classmates see the line while rating? Off = the author and the teacher only. */
	showToClassmates: boolean;
}

export interface ImpactEstimate {
	/** The proposal's `statementId` (also the document id). */
	proposalId: string;
	/** The lesson (main statement). */
	mainId: string;
	/** The proposal's author: the only student who always may read it. */
	authorId: string;
	status: ImpactEstimateStatus;
	/**
	 * `impactTextKey` of the proposal text this estimate was asked for. A screen shows the
	 * estimate only while it equals the key of the proposal's current text, so an edit
	 * hides the old line by itself.
	 */
	textKey: string;
	createdAt: number;
	lastUpdate: number;

	// ---- set when `ready` ----
	kind?: ImpactEstimateKind;
	/** The pack the lesson used, `null` when it had none. */
	packId?: string | null;
	/** The pack's version the numbers were computed with. */
	modelVersion?: string | null;
	/** The mechanism card that matched, `null` when none did. */
	cardId?: string | null;
	/** "הבנתי שההצעה היא: ..." without the lead-in: one sentence. */
	restatement?: string;
	/** The line: the effect for those who do it. */
	linePersonal?: string;
	/** The line: the effect if many do it, or if the state does it. */
	lineCollective?: string;
	personal?: ImpactEstimateBlock;
	collective?: ImpactEstimateBlock;
	whoPays?: { title: string; rows: ImpactEstimatePayer[] };
	/** The reasoning in plain words (a hypothesis; a model estimate uses the card's own text). */
	reasoning?: string;
	mainAssumption?: string;
	/** What the estimate does not take into account. */
	gaps?: string[];
	/** Experts disagree: the page says so and shows both views. */
	disputed?: boolean;
}

/** One line of the missing-mechanisms log. No name and no uid: only the words and the lesson. */
export interface ImpactModelGap {
	text: string;
	mainId: string;
	/** The lesson's title, to tell classes apart when reading the log. */
	lessonTitle: string;
	packId: string | null;
	/** A card matched but has no formulas (else `null`). */
	cardId: string | null;
	createdAt: number;
	/** `createdAt` + IMPACT_MODEL_GAP_DAYS, for the retention job. */
	expiresAt: number;
}

interface ImpactSettingsHolder {
	statementSettings?: {
		impactEstimate?: {
			enabled?: boolean;
			packId?: string | null;
			showToClassmates?: boolean;
		} | null;
	} | null;
}

/** The lesson's impact-estimate settings, with every default filled in (all off). */
export function impactEstimateSettingsOf(
	main: ImpactSettingsHolder | null | undefined,
): ImpactEstimateSettings {
	const s = main?.statementSettings?.impactEstimate;

	return {
		enabled: s?.enabled === true,
		packId: typeof s?.packId === 'string' && s.packId !== '' ? s.packId : null,
		showToClassmates: s?.showToClassmates === true,
	};
}

/**
 * A short stable key of a proposal's text (FNV-1a, 32 bit, after trimming and collapsing
 * spaces). The same on the phone and on the server, so both can tell whether an
 * estimate still belongs to the text on screen without storing the text twice.
 */
export function impactTextKey(text: string): string {
	const clean = text.trim().replace(/\s+/g, ' ');
	let hash = 0x811c9dc5;
	for (let i = 0; i < clean.length; i++) {
		hash ^= clean.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}

	return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Is this estimate the one to show for a proposal whose text is `text`? */
export function isShownEstimate(
	estimate: Pick<ImpactEstimate, 'status' | 'textKey'> | null | undefined,
	text: string,
): boolean {
	return estimate?.status === 'ready' && estimate.textKey === impactTextKey(text);
}
