import type { DocumentData, Firestore } from 'firebase-admin/firestore';
import {
	Collections,
	isAgoraAiUid,
	PlatformApp,
	SignatureType,
	StatementType,
} from '@freedi/shared-types';
import { ActivityStatement, appOfContext, appOfStatement } from './appOfContext';
import type { ActivityEvent, GroupDetails } from './summarizeActivity';

/** The most documents one collection may cost in one reading. */
export const MAX_DOCS_PER_SOURCE = 20_000;
/** How many documents one getAll asks for. */
const GET_ALL_CHUNK = 300;
const TOP = 'top';
const MAX_TITLE_LENGTH = 160;

/** Everything the app and the group of a statement are derived from. */
const CONTEXT_FIELDS = [
	'statementId',
	'statement',
	'statementType',
	'parentId',
	'parents',
	'topParentId',
	'sourceApp',
	'isDocument',
	'agoraSessionId',
	'organizationId',
	'questionSettings.questionType',
	'statementSettings.lessonPlan',
	'statementSettings.classHome',
];

export interface ActivityReading {
	events: ActivityEvent[];
	groupDetails: Map<string, GroupDetails>;
	isPartial: boolean;
}

interface Source {
	docs: DocumentData[];
	isCapped: boolean;
}

type StatementMap = ReadonlyMap<string, ActivityStatement>;

/** The newest documents of one collection since `since`, only the named fields. */
async function readSince(
	db: Firestore,
	collectionName: string,
	timeField: string,
	since: number,
	fields: readonly string[],
): Promise<Source> {
	const snapshot = await db
		.collection(collectionName)
		.where(timeField, '>=', since)
		.orderBy(timeField, 'desc')
		.select(timeField, ...fields)
		.limit(MAX_DOCS_PER_SOURCE)
		.get();

	return {
		docs: snapshot.docs.map((doc) => doc.data()),
		isCapped: snapshot.size >= MAX_DOCS_PER_SOURCE,
	};
}

async function readByIds(
	db: Firestore,
	collectionName: string,
	ids: Iterable<string>,
	fieldMask: string[],
): Promise<Map<string, DocumentData>> {
	const unique = [...new Set(ids)].filter((id) => id && id !== TOP && !id.includes('/'));
	const found = new Map<string, DocumentData>();

	for (let start = 0; start < unique.length; start += GET_ALL_CHUNK) {
		const refs = unique
			.slice(start, start + GET_ALL_CHUNK)
			.map((id) => db.collection(collectionName).doc(id));
		const snapshots = await db.getAll(...refs, { fieldMask });
		snapshots.forEach((snapshot) => {
			const data = snapshot.data();
			if (data) found.set(snapshot.id, data);
		});
	}

	return found;
}

/** Ids of the statements above this one, nearest first. */
function ancestorIds(statement: ActivityStatement): string[] {
	const upwards = [...(statement.parents ?? [])].reverse();

	return [...new Set([statement.parentId, ...upwards, statement.topParentId ?? TOP])].filter(
		(id) => id && id !== TOP && id !== statement.statementId,
	);
}

function ancestorsOf(statement: ActivityStatement, known: StatementMap): ActivityStatement[] {
	return ancestorIds(statement).flatMap((id) => known.get(id) ?? []);
}

function groupIdOf(statement: ActivityStatement): string {
	if (statement.parentId === TOP || !statement.topParentId || statement.topParentId === TOP) {
		return statement.statementId;
	}

	return statement.topParentId;
}

/** Written by a person, not by a pipeline; a document's paragraphs come with the document. */
export function isPersonsStatement(statement: DocumentData): boolean {
	return (
		typeof statement.creatorId === 'string' &&
		!statement.creatorId.startsWith('system') &&
		!statement.isCluster &&
		!statement.derivedByPipeline &&
		statement.statementType !== StatementType.paragraph
	);
}

const isPerson = (uid: unknown): uid is string =>
	typeof uid === 'string' && uid !== '' && !isAgoraAiUid(uid);

/** Statements by id, with every statement above them. */
async function readTree(
	db: Firestore,
	written: readonly ActivityStatement[],
	touchedIds: readonly string[],
): Promise<Map<string, ActivityStatement>> {
	const known = new Map(written.map((statement) => [statement.statementId, statement]));
	const load = async (ids: readonly string[]): Promise<void> => {
		const missing = ids.filter((id) => !known.has(id));
		const loaded = await readByIds(db, Collections.statements, missing, CONTEXT_FIELDS);
		loaded.forEach((data, id) => known.set(id, { ...data, statementId: id } as ActivityStatement));
	};

	await load(touchedIds);
	await load([...known.values()].flatMap(ancestorIds));

	return known;
}

/** Reads everything people did since `since`, across the apps that keep a trace of it. */
export async function readActivity(db: Firestore, since: number): Promise<ActivityReading> {
	const [
		statements,
		evaluations,
		votes,
		signatures,
		journeys,
		registrations,
		tableSessions,
		processes,
	] = await Promise.all([
		readSince(db, Collections.statements, 'createdAt', since, [
			...CONTEXT_FIELDS,
			'creatorId',
			'isCluster',
			'derivedByPipeline',
		]),
		readSince(db, Collections.evaluations, 'updatedAt', since, [
			'parentId',
			'evaluatorId',
			'agoraSessionId',
			'demographicAnchorId',
		]),
		readSince(db, Collections.votes, 'lastUpdate', since, ['parentId', 'userId']),
		readSince(db, Collections.signatures, 'date', since, ['documentId', 'userId', 'signed']),
		readSince(db, Collections.odysseyJourneys, 'lastUpdate', since, ['gameId', 'userId']),
		readSince(db, Collections.tableAssignmentRoster, 'registeredAt', since, ['sessionId', 'uid']),
		readSince(db, Collections.tableAssignments, 'createdAt', since, [
			'tableAssignmentId',
			'hostUid',
		]),
		readSince(db, Collections.studioProcesses, 'lastUpdate', since, ['processId', 'createdBy']),
	]);

	const written = statements.docs.filter(isPersonsStatement) as ActivityStatement[];
	const signed = signatures.docs.filter((signature) => signature.signed !== SignatureType.viewed);
	const ids = (docs: DocumentData[], field: string): string[] =>
		docs.map((doc) => doc[field]).filter((id): id is string => typeof id === 'string');

	const [games, tables] = await Promise.all([
		readByIds(db, Collections.odysseyGames, ids(journeys.docs, 'gameId'), ['rootStatementId']),
		readByIds(
			db,
			Collections.tableAssignments,
			[...ids(registrations.docs, 'sessionId'), ...ids(tableSessions.docs, 'tableAssignmentId')],
			['title'],
		),
	]);
	const known = await readTree(db, written, [
		...ids(evaluations.docs, 'parentId'),
		...ids(votes.docs, 'parentId'),
		...ids(signed, 'documentId'),
		...ids(processes.docs, 'processId'),
		...[...games.values()].map((game) => String(game.rootStatementId ?? '')),
	]);

	const events: ActivityEvent[] = [];
	const push = (app: PlatformApp, groupId: string | null, personId: unknown, at: number): void => {
		if (isPerson(personId)) events.push({ app, groupId, personId, at });
	};
	/** An event on a statement that already existed; its app is the one it was built for. */
	const pushOn = (statementId: string, personId: unknown, at: number, app?: PlatformApp): void => {
		const target = known.get(statementId);
		if (!target) return push(app ?? PlatformApp.main, null, personId, at);
		push(
			app ?? appOfContext([target, ...ancestorsOf(target, known)]),
			groupIdOf(target),
			personId,
			at,
		);
	};

	written.forEach((statement) =>
		push(
			appOfStatement(statement, ancestorsOf(statement, known)),
			groupIdOf(statement),
			statement.creatorId,
			statement.createdAt as number,
		),
	);
	evaluations.docs.forEach((evaluation) =>
		pushOn(
			evaluation.parentId,
			evaluation.evaluatorId,
			evaluation.updatedAt,
			evaluation.agoraSessionId
				? PlatformApp.agora
				: // Only a Mass Consensus survey anchors a rating to its details questions.
					evaluation.demographicAnchorId
					? PlatformApp.massConsensus
					: undefined,
		),
	);
	votes.docs.forEach((vote) => pushOn(vote.parentId, vote.userId, vote.lastUpdate));
	signed.forEach((signature) =>
		pushOn(signature.documentId, signature.userId, signature.date, PlatformApp.sign),
	);
	processes.docs.forEach((process) =>
		pushOn(process.processId, process.createdBy, process.lastUpdate, PlatformApp.studio),
	);
	journeys.docs.forEach((journey) =>
		pushOn(
			String(games.get(journey.gameId)?.rootStatementId ?? ''),
			journey.userId,
			journey.lastUpdate,
			PlatformApp.odyssey,
		),
	);
	registrations.docs.forEach((entry) =>
		push(PlatformApp.tables, entry.sessionId, entry.uid, entry.registeredAt),
	);
	tableSessions.docs.forEach((session) =>
		push(PlatformApp.tables, session.tableAssignmentId, session.hostUid, session.createdAt),
	);

	return {
		events,
		groupDetails: detailsOfGroups(events, known, tables),
		isPartial: [
			statements,
			evaluations,
			votes,
			signatures,
			journeys,
			registrations,
			tableSessions,
			processes,
		].some((source) => source.isCapped),
	};
}

function detailsOfGroups(
	events: readonly ActivityEvent[],
	known: StatementMap,
	tables: ReadonlyMap<string, DocumentData>,
): Map<string, GroupDetails> {
	const details = new Map<string, GroupDetails>();

	for (const { groupId } of events) {
		if (!groupId || details.has(groupId)) continue;
		const table = tables.get(groupId);
		const top = known.get(groupId);
		if (table) {
			details.set(groupId, {
				title: shortTitle(table.title),
				kind: 'tables',
				homeApp: PlatformApp.tables,
			});
		} else if (top) {
			details.set(groupId, {
				title: shortTitle(top.statement),
				kind: 'statement',
				homeApp: appOfContext([top]),
				...(top.statementType && { statementType: top.statementType }),
			});
		}
	}

	return details;
}

function shortTitle(title: unknown): string {
	return typeof title === 'string' ? title.trim().slice(0, MAX_TITLE_LENGTH) : '';
}
