/**
 * Opposed evaluators inside synthesis groups: a read-only report.
 *
 * For every visible synthesis group of one question, counts the participants
 * who rated one member above +T and another member below -T (the same
 * computation the live recompute stores on the cluster document), then prints
 * a summary. It WRITES NOTHING and prints no user ids.
 *
 * USAGE
 *   # emulator
 *   FIRESTORE_EMULATOR_HOST=localhost:8081 GCLOUD_PROJECT=freedi-test \
 *     npx tsx scripts/reportOpposedEvaluators.ts <questionId>
 *
 *   # production (read-only; application-default credentials)
 *   GCLOUD_PROJECT=wizcol-app npx tsx scripts/reportOpposedEvaluators.ts <questionId>
 */

import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
	computeOpposedEvaluators,
	OPPOSED_EVALUATION_THRESHOLD,
	type OpposedEvaluatorsSummary,
} from '../functions/src/synthesis/liveSynth/opposedEvaluators';

const QUESTION_ID = process.argv[2];
if (!QUESTION_ID) {
	console.error('Usage: npx tsx scripts/reportOpposedEvaluators.ts <questionId>');
	process.exit(1);
}

if (getApps().length === 0) {
	initializeApp({ projectId: process.env.GCLOUD_PROJECT ?? 'freedi-test' });
}
const db = getFirestore();

const IN_QUERY_LIMIT = 30;

interface GroupDoc {
	statementId: string;
	statement?: string;
	integratedOptions?: string[];
	derivedByPipeline?: string;
	hide?: boolean;
}

interface EvalDoc {
	evaluatorId?: string;
	statementId: string;
	evaluation: number;
}

async function loadEvaluations(statementIds: string[]): Promise<EvalDoc[]> {
	const out: EvalDoc[] = [];
	for (let i = 0; i < statementIds.length; i += IN_QUERY_LIMIT) {
		const batch = statementIds.slice(i, i + IN_QUERY_LIMIT);
		const snap = await db.collection('evaluations').where('statementId', 'in', batch).get();
		snap.docs.forEach((d) => out.push(d.data() as EvalDoc));
	}

	return out;
}

async function main(): Promise<void> {
	const snap = await db.collection('statements').where('parentId', '==', QUESTION_ID).get();
	const groups = snap.docs
		.map((d) => d.data() as GroupDoc)
		.filter(
			(s) =>
				s.derivedByPipeline === 'synthesis' &&
				s.hide !== true &&
				Array.isArray(s.integratedOptions) &&
				s.integratedOptions.length >= 2,
		);

	console.info(
		`Question ${QUESTION_ID}: ${groups.length} visible synthesis groups (T=${OPPOSED_EVALUATION_THRESHOLD})`,
	);

	let groupsWithOpposition = 0;
	let totalOpposed = 0;
	let totalMultiVote = 0;
	const rows: Array<{ id: string; title: string; summary: OpposedEvaluatorsSummary }> = [];

	for (const group of groups) {
		const memberIds = group.integratedOptions ?? [];
		const evaluations = await loadEvaluations(memberIds);
		const summary = computeOpposedEvaluators(evaluations, memberIds);
		totalOpposed += summary.count;
		totalMultiVote += summary.evaluatorsWithTwoOrMoreMemberVotes;
		if (summary.count > 0) groupsWithOpposition += 1;
		rows.push({ id: group.statementId, title: (group.statement ?? '').slice(0, 60), summary });
	}

	rows
		.filter((r) => r.summary.count > 0)
		.sort((a, b) => b.summary.count - a.summary.count)
		.forEach((r) => {
			console.info(
				`  ${r.id}  opposed=${r.summary.count}/${r.summary.evaluatorsWithTwoOrMoreMemberVotes}  "${r.title}"`,
			);
		});

	const share = totalMultiVote > 0 ? ((100 * totalOpposed) / totalMultiVote).toFixed(1) : 'n/a';
	console.info('---');
	console.info(
		`Groups with at least one opposed evaluator: ${groupsWithOpposition}/${groups.length}`,
	);
	console.info(
		`Opposed evaluators / evaluators with 2+ member votes (summed over groups): ${totalOpposed}/${totalMultiVote} (${share}%)`,
	);
}

main().catch((error) => {
	console.error('reportOpposedEvaluators failed', error);
	process.exit(1);
});
