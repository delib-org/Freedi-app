import { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot, type FirestoreError } from 'firebase/firestore';
import {
	Collections,
	statementRunState,
	type ActivityRunState,
	type ProcessTool,
	type Statement,
	type StudioKeyNumberView,
	type StudioProcessActivityRef,
	type StudioProcessStage,
	type TableAssignment,
	type TableAssignmentCounter,
	type TableAssignmentStatus,
	stageTools,
	toolOfStatement,
} from '@freedi/shared-types';
import { db } from '@/firebase';
import { logError } from '@/utils/logError';
import {
	useOrgActivities,
	useQuestionProgressByIds,
	useSignStats,
	useStatementsByIds,
	useSurveyStats,
} from './orgActivities';
import type { StudioSignStats } from './orgFunctions';
import type { ProgressMap } from './progress';

/**
 * What a stage's activities look like right now. References are all the stage
 * stores; the live part is read here:
 *  - a statement: the statement (title, run state, tool) and its
 *    `questionProgress` record;
 *  - a survey: the head question, the link record and `fn_studioSurveyStats`;
 *  - a Sign document: the statement and `fn_studioSignStats` (signed,
 *    rejected, commenters), since Sign never writes `questionProgress`;
 *  - a Tables registration: `tableAssignments/{id}` and
 *    `tableAssignmentCounters/{id}`, both `get`-readable when signed in.
 * A reference whose target is gone stays in the list as `notFound`. Live
 * numbers are computed at read and never stored.
 */

export type ActivityLookup = 'loading' | 'found' | 'notFound';

export interface StageActivityView {
	ref: StudioProcessActivityRef;
	activityId: string;
	/** The manager's short tag, e.g. "שולחן 3 · חינוך". */
	label?: string;
	/** The activity's own title when it loaded, else the one stored at link time. */
	title: string;
	/** The tool this activity runs on, from the loaded target; falls back to the stage's. */
	tool: ProcessTool;
	lookup: ActivityLookup;
	/** Live run state; null when unknown (loading, not found, or an app that has none). */
	runState: ActivityRunState | null;
	/** Live numbers of this activity (`source: 'live'`); empty until they arrive. */
	numbers: StudioKeyNumberView[];
	/** The loaded statement (a statement or a survey's head question); undefined for Tables or while loading. */
	statement?: Statement;
	/** Tables only: the registration's own status. */
	tableStatus?: TableAssignmentStatus;
}

export interface StageActivitiesState {
	items: StageActivityView[];
	loading: boolean;
}

interface TableInfo {
	lookup: ActivityLookup;
	title: string;
	status?: TableAssignmentStatus;
	registered?: number;
}

/** Live `tableAssignments` + `tableAssignmentCounters` for a set of registrations. */
function useTableAssignments(ids: string[]): Record<string, TableInfo> {
	const key = useMemo(() => [...ids].sort().join(','), [ids]);
	const idsRef = useRef(ids);
	idsRef.current = ids;
	const [state, setState] = useState<Record<string, TableInfo>>({});

	useEffect(() => {
		const current = idsRef.current;
		if (current.length === 0) {
			setState({});

			return;
		}

		const assignments: Record<string, TableAssignment | null | undefined> = {};
		const counters: Record<string, TableAssignmentCounter | null | undefined> = {};

		const publish = () => {
			const next: Record<string, TableInfo> = {};
			for (const id of current) {
				const assignment = assignments[id];
				if (assignment === undefined) {
					next[id] = { lookup: 'loading', title: '' };
				} else if (assignment === null) {
					next[id] = { lookup: 'notFound', title: '' };
				} else {
					next[id] = {
						lookup: 'found',
						title: assignment.title,
						status: assignment.status,
						registered: counters[id]?.registered,
					};
				}
			}
			setState(next);
		};

		const onError = (error: FirestoreError) => {
			logError(error, { operation: 'processActivities.useTableAssignments', metadata: { key } });
		};

		const unsubscribes = current.flatMap((id) => [
			onSnapshot(
				doc(db, Collections.tableAssignments, id),
				(snap) => {
					assignments[id] = snap.exists() ? (snap.data() as TableAssignment) : null;
					publish();
				},
				(error) => {
					assignments[id] = null;
					onError(error);
					publish();
				},
			),
			onSnapshot(
				doc(db, Collections.tableAssignmentCounters, id),
				(snap) => {
					counters[id] = snap.exists() ? (snap.data() as TableAssignmentCounter) : null;
					publish();
				},
				onError,
			),
		]);

		return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
	}, [key]);

	return state;
}

function liveNumber(
	caption: string,
	value: number | undefined,
	tool: ProcessTool,
): StudioKeyNumberView[] {
	return value === undefined ? [] : [{ value, caption, source: 'live', tool }];
}

/** Live numbers of a question: entered, suggested, rated (`questionProgress`). */
function questionNumbers(
	statementId: string,
	progress: ProgressMap,
	tool: ProcessTool,
): StudioKeyNumberView[] {
	const record = progress[statementId];
	if (!record) return [];

	return [
		...liveNumber('Entered', record.entered, tool),
		...liveNumber('Suggested', record.suggested, tool),
		...liveNumber('Rated', record.evaluated, tool),
	];
}

/** Live numbers of a Sign document: who signed, rejected and commented. */
export function signNumbers(stats: StudioSignStats | undefined): StudioKeyNumberView[] {
	if (!stats) return [];

	return [
		...liveNumber('Signed it', stats.signed, 'sign'),
		...liveNumber('Rejected it', stats.rejected, 'sign'),
		...liveNumber('Commented', stats.commenters, 'sign'),
	];
}

/** The tool of a statement activity: the link's own (its host decided) wins. */
export function statementTool(
	ref: StudioProcessActivityRef,
	statement: Statement | undefined,
	stageTool: ProcessTool,
): ProcessTool {
	if (ref.tool) return ref.tool;
	if (ref.kind === 'survey') return 'massConsensus';

	return statement ? toolOfStatement(statement) : stageTool;
}

/**
 * The activities of one stage with their live state and numbers. `stage` may
 * be null (not loaded yet); the hook then returns an empty, loading list.
 */
export function useStageActivities(
	organizationId: string | null | undefined,
	stage: StudioProcessStage | null | undefined,
): StageActivitiesState {
	const refs = useMemo(() => stage?.activities ?? [], [stage]);

	const statementIds = useMemo(
		() =>
			Array.from(
				new Set(refs.flatMap((ref) => (ref.kind === 'tableAssignment' ? [] : [ref.statementId]))),
			),
		[refs],
	);
	const progressIds = useMemo(
		() =>
			Array.from(
				new Set(
					refs.flatMap((ref) => {
						if (ref.kind === 'statement') return [ref.statementId];
						if (ref.kind === 'survey') return [ref.statementId, ...ref.questionIds];

						return [];
					}),
				),
			),
		[refs],
	);
	const tableIds = useMemo(
		() => refs.flatMap((ref) => (ref.kind === 'tableAssignment' ? [ref.tableAssignmentId] : [])),
		[refs],
	);
	const surveyIds = useMemo(
		() => refs.flatMap((ref) => (ref.kind === 'survey' ? [ref.surveyId] : [])),
		[refs],
	);

	const statements = useStatementsByIds(statementIds);
	const signIds = useMemo(() => {
		const byId = new Map<string, Statement>(statements.data.map((s) => [s.statementId, s]));

		return refs.flatMap((ref) =>
			ref.kind === 'statement' &&
			statementTool(ref, byId.get(ref.statementId), 'outside') === 'sign'
				? [ref.statementId]
				: [],
		);
	}, [refs, statements.data]);
	const signStats = useSignStats(organizationId, signIds);
	const progress = useQuestionProgressByIds(progressIds);
	const links = useOrgActivities(organizationId);
	const surveyStats = useSurveyStats(organizationId, surveyIds);
	const tables = useTableAssignments(tableIds);

	const items = useMemo<StageActivityView[]>(() => {
		const byId = new Map<string, Statement>(statements.data.map((s) => [s.statementId, s]));
		const stageTool = stage ? stageTools(stage)[0] : 'outside';

		return refs.map((ref): StageActivityView => {
			const common = { ref, activityId: ref.activityId, label: ref.label };

			if (ref.kind === 'tableAssignment') {
				const info = tables[ref.tableAssignmentId];
				const lookup = info?.lookup ?? 'loading';

				return {
					...common,
					title: info?.title || ref.title,
					tool: 'tables',
					lookup,
					runState: null,
					tableStatus: info?.status,
					numbers: lookup === 'found' ? liveNumber('Signed up', info?.registered, 'tables') : [],
				};
			}

			const statement = byId.get(ref.statementId);
			const loaded = !statements.loading;
			const lookup: ActivityLookup = statement ? 'found' : loaded ? 'notFound' : 'loading';
			const tool = statementTool(ref, statement, stageTool);
			const runState = statement ? statementRunState(statement) : null;

			if (ref.kind === 'survey') {
				const link = links.data.find((record) => record.statementId === ref.statementId);
				const stats = surveyStats[ref.surveyId];

				return {
					...common,
					statement,
					title: link?.surveyTitle?.trim() || statement?.statement || ref.title,
					tool,
					lookup,
					runState,
					numbers: stats
						? [
								...liveNumber('Entered', stats.entered, tool),
								...liveNumber('Responded', stats.responded, tool),
								...liveNumber('Completed', stats.completed, tool),
							]
						: [],
				};
			}

			return {
				...common,
				statement,
				title: statement?.statement?.trim() || ref.title,
				tool,
				lookup,
				runState,
				numbers: !statement
					? []
					: tool === 'sign'
						? signNumbers(signStats[ref.statementId])
						: questionNumbers(ref.statementId, progress.data, tool),
			};
		});
	}, [
		refs,
		stage,
		statements.data,
		statements.loading,
		progress.data,
		links.data,
		surveyStats,
		signStats,
		tables,
	]);

	return { items, loading: statements.loading || progress.loading || links.loading };
}
