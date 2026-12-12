import type { Firestore, Query, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { Collections, Statement, StatementType } from '@freedi/shared-types';

const PAGE_SIZE = 500;
/** Firestore 'in' queries are limited to 30 items. */
const IN_QUERY_BATCH_SIZE = 30;
/** Questions read at the same time, so a wide tree does not open hundreds of queries at once. */
const PARALLEL_QUESTIONS = 10;

/** One question of the tree with everything directly under it. */
export interface QuestionTreeNode {
	question: Statement;
	/** 0 for the exported statement itself, 1 for its sub-questions, and so on. */
	depth: number;
	/** Every direct child, hidden ones included. */
	children: Statement[];
}

async function readAllPages(query: Query): Promise<Statement[]> {
	const statements: Statement[] = [];
	let last: QueryDocumentSnapshot | undefined;

	for (;;) {
		const page = query.orderBy('__name__').limit(PAGE_SIZE);
		const snapshot = await (last ? page.startAfter(last) : page).get();

		snapshot.docs.forEach((doc) => statements.push(doc.data() as Statement));
		if (snapshot.docs.length < PAGE_SIZE) return statements;
		last = snapshot.docs[snapshot.docs.length - 1];
	}
}

function isAnswer(statement: Statement): boolean {
	return (
		statement.statementType === StatementType.option ||
		statement.statementType === StatementType.synthesis
	);
}

/** Questions opened under answers: an answer can hold a question, never another answer. */
async function readQuestionsUnderAnswers(
	firestore: Firestore,
	answers: Statement[],
): Promise<Statement[]> {
	const ids = answers.map((answer) => answer.statementId);
	const batches: string[][] = [];
	for (let i = 0; i < ids.length; i += IN_QUERY_BATCH_SIZE) {
		batches.push(ids.slice(i, i + IN_QUERY_BATCH_SIZE));
	}

	const found = await Promise.all(
		batches.map(async (batch) => {
			const snapshot = await firestore
				.collection(Collections.statements)
				.where('parentId', 'in', batch)
				.where('statementType', '==', StatementType.question)
				.get();

			return snapshot.docs.map((doc) => doc.data() as Statement);
		}),
	);

	return found.flat();
}

async function readNode(
	firestore: Firestore,
	question: Statement,
	depth: number,
): Promise<{ node: QuestionTreeNode; subQuestions: Statement[] }> {
	const children = await readAllPages(
		firestore.collection(Collections.statements).where('parentId', '==', question.statementId),
	);
	const nested = await readQuestionsUnderAnswers(firestore, children.filter(isAnswer));
	const direct = children.filter((child) => child.statementType === StatementType.question);

	return { node: { question, depth, children }, subQuestions: [...direct, ...nested] };
}

/**
 * The exported statement and every question beneath it, at any depth, each
 * with its direct children. Answers (and the votes on them) sit under the
 * question they answer, so reading only the root's children misses all of them
 * when the root is split into sub-questions.
 *
 * The walk goes through questions only: sub-groups have their own members and
 * admins and are not opened. Breadth first, root first; a cycle is cut.
 */
export async function readQuestionTree(
	firestore: Firestore,
	root: Statement,
): Promise<QuestionTreeNode[]> {
	const tree: QuestionTreeNode[] = [];
	const seen = new Set([root.statementId]);
	let level: Statement[] = [root];

	for (let depth = 0; level.length > 0; depth++) {
		const next: Statement[] = [];
		for (let i = 0; i < level.length; i += PARALLEL_QUESTIONS) {
			const results = await Promise.all(
				level
					.slice(i, i + PARALLEL_QUESTIONS)
					.map((question) => readNode(firestore, question, depth)),
			);
			for (const { node, subQuestions } of results) {
				tree.push(node);
				for (const subQuestion of subQuestions) {
					if (seen.has(subQuestion.statementId)) continue;
					seen.add(subQuestion.statementId);
					next.push(subQuestion);
				}
			}
		}
		level = next;
	}

	return tree;
}

/** Every statement below the root, once, parents before their children. */
export function statementsBelowRoot(tree: QuestionTreeNode[]): Statement[] {
	const below = new Map<string, Statement>();
	const rootId = tree[0]?.question.statementId;
	for (const { question, children } of tree) {
		for (const statement of [question, ...children]) {
			if (statement.statementId !== rootId && !below.has(statement.statementId)) {
				below.set(statement.statementId, statement);
			}
		}
	}

	return [...below.values()];
}
