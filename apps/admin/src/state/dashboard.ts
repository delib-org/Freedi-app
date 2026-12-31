import m from 'mithril';
import { Statement } from '@freedi/shared-types';
import {
	listenToRecent,
	listenToAdminSubscriptions,
	fetchStatementCount,
	fetchUserCount,
	fetchEvaluationCount,
	fetchVoteCount,
	fetchVotesPerDay,
	toMillis,
	bucketize,
	DayBucket,
	StatementsByTypePerDay,
	SourceAppPerDay,
	fetchAdminStats,
	generateMonthKeys,
	generateYearKeys,
	computeTrend,
	statsToBuckets,
} from '../lib/queries';
import { appOf, loadAppsOf } from '../lib/statementApps';
import type { Unsubscribe } from '../lib/queries';
import type { AdminStatDoc } from '@freedi/shared-types';
import { Collections } from '@freedi/shared-types';
import { logError } from '@freedi/shared-utils';
import type { PeriodMode } from '../components/PeriodToggle';

interface DashboardState {
	periodMode: PeriodMode;
	totalStatements: number;
	totalUsers: number;
	totalAdmins: number;
	totalEvaluations: number;
	totalVotes: number;
	recentStatements: Statement[];
	typeBreakdown: Map<string, number>;

	statementsPerDay: DayBucket[];
	topStatementsPerDay: DayBucket[];
	evaluationsPerDay: DayBucket[];
	votesPerDay: DayBucket[];
	newUsersPerDay: DayBucket[];
	statementsByType: StatementsByTypePerDay[];
	statementsByApp: SourceAppPerDay[];

	// Trend values for KPI cards
	statementsTrend: string | null;
	evaluationsTrend: string | null;
	votesTrend: string | null;
	usersTrend: string | null;

	loading: boolean;
	chartsLoading: boolean;
	error: string | null;
}

const state: DashboardState = {
	periodMode: 'daily',
	totalStatements: 0,
	totalUsers: 0,
	totalAdmins: 0,
	totalEvaluations: 0,
	totalVotes: 0,
	recentStatements: [],
	typeBreakdown: new Map(),

	statementsPerDay: [],
	topStatementsPerDay: [],
	evaluationsPerDay: [],
	votesPerDay: [],
	newUsersPerDay: [],
	statementsByType: [],
	statementsByApp: [],

	statementsTrend: null,
	evaluationsTrend: null,
	votesTrend: null,
	usersTrend: null,

	loading: true,
	chartsLoading: true,
	error: null,
};

const DAYS = 30;
const MAX_CHART_DOCS = 1000;
let unsubs: Unsubscribe[] = [];

function getRange(): { startMs: number; endMs: number } {
	const endMs = Date.now();

	return { startMs: endMs - DAYS * 86_400_000, endMs };
}

/** Class, Join and Main tag nothing, so the app comes from where a statement stands. */
async function splitByApp(statements: Statement[], startMs: number, endMs: number): Promise<void> {
	try {
		await loadAppsOf(statements);
	} catch (error) {
		logError(error, { operation: 'dashboard.splitByApp' });
	}
	if (state.periodMode !== 'daily') return;

	const groups = new Map<string, number[]>();
	for (const statement of statements) {
		const app = appOf(statement) ?? 'unknown';
		groups.set(app, [...(groups.get(app) ?? []), toMillis(statement.createdAt)]);
	}
	state.statementsByApp = Array.from(groups.entries()).map(([app, times]) => ({
		app,
		data: bucketize(times, startMs, endMs),
	}));
	m.redraw();
}

/** Process raw statement docs into all chart data. */
function processStatements(docs: Record<string, unknown>[]): void {
	const { startMs, endMs } = getRange();

	// Filter to range
	const inRange = docs.filter((d) => toMillis(d.createdAt) >= startMs);

	// Statements per day
	const allTs = inRange.map((d) => toMillis(d.createdAt));
	state.statementsPerDay = bucketize(allTs, startMs, endMs);

	// Top statements per day
	const topTs = inRange.filter((d) => d.parentId === 'top').map((d) => toMillis(d.createdAt));
	state.topStatementsPerDay = bucketize(topTs, startMs, endMs);

	// By type
	const typeGroups = new Map<string, number[]>();
	for (const d of inRange) {
		const type = (d.statementType as string) || 'unknown';
		if (!typeGroups.has(type)) typeGroups.set(type, []);
		typeGroups.get(type)!.push(toMillis(d.createdAt));
	}
	state.statementsByType = Array.from(typeGroups.entries()).map(([type, ts]) => ({
		type,
		data: bucketize(ts, startMs, endMs),
	}));

	void splitByApp(inRange as unknown as Statement[], startMs, endMs);

	// Recent + type breakdown (from first 10)
	const recent = inRange.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)).slice(0, 10);
	state.recentStatements = recent as unknown as Statement[];

	const breakdown = new Map<string, number>();
	for (const stmt of recent) {
		const type = (stmt.statementType as string) || 'unknown';
		breakdown.set(type, (breakdown.get(type) || 0) + 1);
	}
	state.typeBreakdown = breakdown;

	state.chartsLoading = false;
}

async function loadDailyVotes(): Promise<void> {
	try {
		const votesPerDay = await fetchVotesPerDay(DAYS + 1);
		// The admin may have moved to monthly while this was on its way.
		if (state.periodMode !== 'daily') return;
		state.votesPerDay = votesPerDay;
		m.redraw();
	} catch (error) {
		logError(error, { operation: 'admin.dashboard.loadDailyVotes' });
	}
}

function subscribeRealTime(): void {
	// Compute the time window once per subscription cycle so each listener
	// runs as an indexed range scan (where >= startMs) rather than tailing
	// the whole collection. Query Insights flagged unfiltered /statements
	// reads at avg 3.8s latency; the where + smaller limit collapses both.
	const { startMs } = getRange();

	// Real-time: statements
	unsubs.push(
		listenToRecent(
			Collections.statements,
			'createdAt',
			MAX_CHART_DOCS,
			(snap) => {
				const docs = snap.docs.map((d) => d.data() as Record<string, unknown>);
				processStatements(docs);
				state.loading = false;
				m.redraw();
			},
			startMs,
		),
	);

	// Real-time: evaluations
	unsubs.push(
		listenToRecent(
			Collections.evaluations,
			'updatedAt',
			MAX_CHART_DOCS,
			(snap) => {
				const { startMs: rangeStart, endMs } = getRange();
				const ts = snap.docs.map((d) => toMillis(d.data().updatedAt));
				state.evaluationsPerDay = bucketize(ts, rangeStart, endMs);
				m.redraw();
			},
			startMs,
		),
	);

	// Votes come from the daily counters, once per load: a vote doc says who
	// chose what, and the rules keep those away from this dashboard.
	void loadDailyVotes();

	// Real-time: subscriptions (proxy for new users)
	unsubs.push(
		listenToRecent(
			Collections.statementsSubscribe,
			'createdAt',
			MAX_CHART_DOCS,
			(snap) => {
				const { startMs: rangeStart, endMs } = getRange();
				const ts = snap.docs.map((d) => toMillis(d.data().createdAt));
				state.newUsersPerDay = bucketize(ts, rangeStart, endMs);
				m.redraw();
			},
			startMs,
		),
	);
}

async function loadAggregatedStats(): Promise<void> {
	state.chartsLoading = true;
	m.redraw();

	try {
		const isMonthly = state.periodMode === 'monthly';
		const periodType = isMonthly ? ('month' as const) : ('year' as const);
		const periodKeys = isMonthly ? generateMonthKeys(12) : generateYearKeys(5);

		const [stmtStats, evalStats, voteStats, subStats, userStats] = await Promise.all([
			fetchAdminStats('statements', periodType, periodKeys),
			fetchAdminStats('evaluations', periodType, periodKeys),
			fetchAdminStats('votes', periodType, periodKeys),
			fetchAdminStats('statementsSubscribe', periodType, periodKeys),
			fetchAdminStats('users', periodType, periodKeys),
		]);

		// Convert to chart buckets
		state.statementsPerDay = statsToBuckets(stmtStats, periodKeys);
		state.evaluationsPerDay = statsToBuckets(evalStats, periodKeys);
		state.votesPerDay = statsToBuckets(voteStats, periodKeys);
		state.newUsersPerDay = statsToBuckets(subStats, periodKeys);

		// Top statements from statement stats
		state.topStatementsPerDay = periodKeys.map((key, i) => ({
			date: key,
			count: (stmtStats[i] as AdminStatDoc | null)?.topLevel ?? 0,
		}));

		// By type breakdown from statement stats
		const allTypes = new Set<string>();
		for (const stat of stmtStats) {
			if (stat?.byType) {
				for (const type of Object.keys(stat.byType)) {
					allTypes.add(type);
				}
			}
		}
		state.statementsByType = Array.from(allTypes).map((type) => ({
			type,
			data: periodKeys.map((key, i) => ({
				date: key,
				count: (stmtStats[i] as AdminStatDoc | null)?.byType?.[type] ?? 0,
			})),
		}));

		// By app breakdown from statement stats
		const allApps = new Set<string>();
		for (const stat of stmtStats) {
			if (stat?.byApp) {
				for (const app of Object.keys(stat.byApp)) {
					allApps.add(app);
				}
			}
		}
		state.statementsByApp = Array.from(allApps).map((app) => ({
			app,
			data: periodKeys.map((key, i) => ({
				date: key,
				count: (stmtStats[i] as AdminStatDoc | null)?.byApp?.[app] ?? 0,
			})),
		}));

		// Type breakdown from most recent period
		const lastStmt = stmtStats.filter((s): s is AdminStatDoc => s !== null).pop();
		const breakdown = new Map<string, number>();
		if (lastStmt?.byType) {
			for (const [type, count] of Object.entries(lastStmt.byType)) {
				breakdown.set(type, count);
			}
		}
		state.typeBreakdown = breakdown;

		// Trend computation
		state.statementsTrend = computeTrend(stmtStats);
		state.evaluationsTrend = computeTrend(evalStats);
		state.votesTrend = computeTrend(voteStats);
		state.usersTrend = computeTrend(userStats);

		// Update totals from most recent period's cumulative view
		// (keep existing counts from loadCounts as they're more accurate)

		state.chartsLoading = false;
		state.loading = false;
		m.redraw();
	} catch (error) {
		console.error('[Dashboard] Failed to load aggregated stats:', error);
		state.chartsLoading = false;
		state.error = 'Failed to load aggregated statistics';
		m.redraw();
	}
}

export function subscribeDashboard(): void {
	state.loading = true;
	state.chartsLoading = true;
	state.error = null;
	state.statementsTrend = null;
	state.evaluationsTrend = null;
	state.votesTrend = null;
	state.usersTrend = null;
	m.redraw();

	// Fetch counts once
	loadCounts();

	// Real-time: admin subscriptions (always active regardless of period)
	const adminUnsubs = listenToAdminSubscriptions((snap) => {
		const userIds = new Set<string>();
		for (const d of snap.docs) {
			const data = d.data();
			if (data.userId) userIds.add(data.userId as string);
		}
		state.totalAdmins = userIds.size;
		m.redraw();
	});
	unsubs.push(...adminUnsubs);

	if (state.periodMode === 'daily') {
		subscribeRealTime();
	} else {
		loadAggregatedStats();
	}
}

/**
 * Switch between daily/monthly/yearly period modes.
 * Daily uses real-time listeners; monthly/yearly use pre-computed adminStats.
 */
export function setPeriodMode(mode: PeriodMode): void {
	if (mode === state.periodMode) return;

	// Unsubscribe all current listeners
	unsubscribeDashboard();

	state.periodMode = mode;

	// Re-subscribe with new mode
	subscribeDashboard();
}

async function loadCounts(): Promise<void> {
	try {
		const [stmtCount, userCount, evalCount, voteCount] = await Promise.all([
			fetchStatementCount(),
			fetchUserCount(),
			fetchEvaluationCount(),
			fetchVoteCount(),
		]);
		state.totalStatements = stmtCount;
		state.totalUsers = userCount;
		state.totalEvaluations = evalCount;
		state.totalVotes = voteCount;
		m.redraw();
	} catch (error) {
		console.error('[Dashboard] Failed to load counts:', error);
	}
}

export function unsubscribeDashboard(): void {
	for (const unsub of unsubs) unsub();
	unsubs = [];
}

export function getDashboardState(): Readonly<DashboardState> {
	return state;
}
