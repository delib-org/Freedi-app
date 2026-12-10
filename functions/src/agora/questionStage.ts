/**
 * The question stage: creating its question Statement when a plan is set,
 * and closing it when the admin moves on — the moment its answers are
 * ranked, the admin's cutoff applied, and an AI record written, so the
 * later stages can show "here is what the room said".
 *
 * Answers are ordinary option Statements under the item's own question
 * Statement, rated through the shared evaluation pipeline, so both figures
 * read here are the statement's own: `evaluation.averageEvaluation` for the
 * net agreement the cards showed while rating, and `consensus` (C_p) for the
 * record — no synthetic raters ever touch a question stage.
 *
 * The record is banded, not flat. The AI is asked for one line per C_p band
 * (see `models/agora/questionSummary`), so the room reads what it is firmly
 * behind apart from what it merely leaned toward, and a proposal three
 * friends loved cannot pass itself off as the class's position.
 */

import { db } from '../db';
import {
	Collections,
	AgoraCarriedAnswer,
	AgoraCpBandSummary,
	AgoraSession,
	AgoraStagePlanItem,
	AgoraStageOutcome,
	AgoraTopicPackage,
	Statement,
	StatementType,
	SourceApp,
	createStatementObject,
	resolveQuestionSelection,
	rankCarriedAnswers,
	selectCarriedAnswers,
	roundSpecOf,
	cpOf,
	countRaters,
	groupByCpBand,
	rankByCp,
	isAgoraHidden,
	OPEN_ACCESS_SCOPE,
} from '@freedi/shared-types';
import { logError } from '../utils/errorHandling';
import { callLLM, extractJson, WORKER_MODEL } from '../config/openai-chat';
import { closeRoundStage } from './roundStage';
import { buildQuestionRecordPrompt } from './questionRecordPrompt';
import { toCarriedAnswer, writeOutcome } from './carryOutcome';

export { toCarriedAnswer, writeOutcome } from './carryOutcome';

interface Creator {
	uid: string;
	displayName: string;
	email: string | null;
	photoURL: string | null;
	isAnonymous: boolean;
}

/**
 * The question Statement a question item hangs its answers off. A round
 * rarely has a title — the phones render its prompt in the student's own
 * language — so its text falls back to the kind; nothing student-facing
 * reads it.
 */
export function buildQuestionStatement(params: {
	item: AgoraStagePlanItem;
	sessionId: string;
	rootStatementId: string;
	creatorId: string;
	creator: Creator;
}): Statement | undefined {
	const built = createStatementObject({
		statement: (params.item.title ?? '').trim() || (roundSpecOf(params.item)?.kind ?? ''),
		statementType: StatementType.question,
		parentId: params.rootStatementId,
		parentAccessScope: OPEN_ACCESS_SCOPE,
		topParentId: params.rootStatementId,
		parents: [params.rootStatementId],
		creatorId: params.creatorId,
		creator: params.creator,
		sourceApp: SourceApp.AGORA,
		agoraSessionId: params.sessionId,
	});
	if (!built) return undefined;

	const explanation = (params.item.explanation ?? '').trim();

	return explanation ? { ...built, description: explanation } : built;
}

/** Who the record is written for, and how many of them there are */
interface RecordAudience {
	language: string;
	/** Distinct students who rated at least one answer; absent on an older question doc */
	questionRaters?: number;
	/** Students who joined the session */
	sessionStudents: number;
}

function toRatedAnswers(rows: readonly AgoraCarriedAnswer[]): { numberOfEvaluators: number }[] {
	return rows.map((row) => ({ numberOfEvaluators: row.raters }));
}

interface BandedSummary {
	/** The one-line overall record, for the folded carried-context card */
	summary: string;
	bands: AgoraCpBandSummary[];
}

/** Mean C_p of a band, for the one figure its panel prints */
function bandConsensus(rows: readonly AgoraCarriedAnswer[]): number {
	const rated = rows.filter((row) => row.raters > 0);
	if (rated.length === 0) return 0;

	return rated.reduce((sum, row) => sum + cpOf(row), 0) / rated.length;
}

/**
 * Read the answers that travel forward, band by band. Deterministic without
 * a model: each band's own answers, joined — honest, and enough for the
 * outcome card to be readable in a fixture run.
 */
async function summariseAnswers(
	question: string,
	selected: AgoraCarriedAnswer[],
	audience: RecordAudience,
): Promise<BandedSummary> {
	if (selected.length === 0) return { summary: '', bands: [] };

	const groups = groupByCpBand(rankByCp(selected));
	const skeleton: AgoraCpBandSummary[] = groups.map((group) => ({
		band: group.band,
		text: group.rows.map((row) => row.statement).join(' · '),
		statementIds: group.rows.map((row) => row.statementId),
		consensus: bandConsensus(group.rows),
	}));
	const fixture: BandedSummary = {
		summary: selected.map((row) => row.statement).join(' · '),
		bands: skeleton,
	};
	if (!process.env.OPENAI_API_KEY) return fixture;

	const { system, user } = buildQuestionRecordPrompt({
		question,
		groups,
		raters: countRaters(audience.questionRaters, toRatedAnswers(selected)),
		sessionStudents: audience.sessionStudents,
		language: audience.language,
	});

	try {
		const raw = await callLLM({
			model: WORKER_MODEL,
			system,
			user,
			maxTokens: 700,
			temperature: 0.3,
			jsonMode: true,
		});
		const parsed = JSON.parse(extractJson(raw)) as {
			summary?: unknown;
			bands?: unknown;
		};

		const byBand = new Map<string, string>();
		if (Array.isArray(parsed.bands)) {
			parsed.bands.forEach((entry) => {
				const row = entry as { band?: unknown; text?: unknown };
				if (typeof row.band === 'string' && typeof row.text === 'string' && row.text.trim()) {
					byBand.set(row.band, row.text.trim());
				}
			});
		}

		return {
			summary:
				typeof parsed.summary === 'string' && parsed.summary.trim()
					? parsed.summary.trim()
					: fixture.summary,
			// The bands themselves are ours — the model only supplies their prose,
			// so a hallucinated or missing band cannot change what was carried.
			bands: skeleton.map((band) => ({ ...band, text: byBand.get(band.band) ?? band.text })),
		};
	} catch (error) {
		logError(error, { operation: 'agora.questionStage.summarise' });

		return fixture;
	}
}

/**
 * Close a question item: rank its answers, apply the cutoff, write the AI
 * record (overall line + one line per C_p band), and stamp the outcome onto
 * `stageState[itemId]`. Also marks the selected answers `isChosen` and
 * writes `results` on the question
 * Statement, so the main app reads the same choice off the statement tree.
 * Idempotent: a second close (a redelivered advance) rewrites the same
 * outcome from the same data.
 */
export async function closeQuestionStage(
	sessionId: string,
	item: AgoraStagePlanItem,
): Promise<void> {
	if (!item.statementId) return;
	// A round is a question item with a different scale — it has its own close
	if (roundSpecOf(item)) {
		await closeRoundStage(sessionId, item);

		return;
	}
	try {
		const sessionRef = db.collection(Collections.agoraSessions).doc(sessionId);
		const [sessionSnap, answersSnap, questionSnap] = await Promise.all([
			sessionRef.get(),
			db
				.collection(Collections.statements)
				.where('agoraSessionId', '==', sessionId)
				.where('statementType', '==', StatementType.option)
				.get(),
			// One read: the question's own count of distinct raters, for the record
			db.collection(Collections.statements).doc(item.statementId).get(),
		]);
		if (!sessionSnap.exists) return;
		const session = sessionSnap.data() as AgoraSession;
		const named = session.identity === 'named';

		const answers = answersSnap.docs
			.map((docSnap) => docSnap.data() as Statement)
			.filter((statement) => statement.parentId === item.statementId && !isAgoraHidden(statement));

		const rows = rankCarriedAnswers(answers.map((statement) => toCarriedAnswer(statement, named)));
		const selected = selectCarriedAnswers(rows, resolveQuestionSelection(item));

		const topicSnap = await db
			.collection(Collections.agoraTopicPackages)
			.doc(session.topicPackageId)
			.get();
		const language = (topicSnap.data() as AgoraTopicPackage | undefined)?.language ?? 'he';
		const question = questionSnap.data() as Statement | undefined;
		const { summary, bands } = await summariseAnswers(item.title ?? '', selected, {
			language,
			questionRaters: question?.evaluation?.asParentTotalEvaluators,
			sessionStudents: session.participantCount,
		});

		const outcome: AgoraStageOutcome = {
			selected,
			...(summary ? { summary } : {}),
			...(bands.length > 0 ? { bands } : {}),
			computedAt: Date.now(),
		};

		await writeOutcome({ sessionId, item, answers, outcome });
	} catch (error) {
		logError(error, {
			operation: 'agora.closeQuestionStage',
			metadata: { sessionId, itemId: item.itemId },
		});
	}
}
