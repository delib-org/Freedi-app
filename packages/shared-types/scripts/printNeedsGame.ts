/**
 * Prints one whole scored needs game from random input: the plan and its total, the
 * seating, the points, the proposals with their coverage, the comparisons and the results.
 *
 *   npx tsx scripts/printNeedsGame.ts [seed] [students] [tableSize]
 *
 * Same seed, same game. Uses only the pure modules (no Firestore, no clock, no network).
 */
import {
	buildNeedsPlan,
	comparisonRows,
	dealByBucket,
	dealComparisons,
	needPoints,
	planTotalSeconds,
	scoreGame,
} from '../src/models/classroom/needs';
import type {
	BucketStudent,
	PointsChoice,
	ScoredComparison,
	ScoredFinal,
} from '../src/models/classroom/needs';

function seeded(seed: number): () => number {
	let a = seed >>> 0;

	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const seed = Number(process.argv[2] ?? 1);
const studentCount = Number(process.argv[3] ?? 30);
const tableSize = Number(process.argv[4] ?? 3);
const rng = seeded(seed);
const int = (n: number): number => Math.floor(rng() * n);
const NOW = 1_800_000_000_000;
const VERSION = 1;

const plan = buildNeedsPlan({
	questions: [],
	paragraphs: [],
	introVideos: [],
	settings: { classGameKind: 'needs', tableSize },
});
console.info(
	`Plan: ${plan.steps.length} steps, ${planTotalSeconds(plan) / 60} minutes, tables of ${tableSize}`,
);

const sides = ['a', 'b', 'center'];
const students: BucketStudent[] = Array.from({ length: studentCount }, (_, i) => ({
	uid: `s${i + 1}`,
	bucket: sides[int(3)],
	strength: int(101),
}));
const tables = dealByBucket(students, tableSize, ['a', 'b', 'center'], rng);
const sideOf = (uid: string): string => students.find((s) => s.uid === uid)?.bucket ?? '?';
console.info('\nSeating (side shown here only: the real game never sends it out of the server):');
for (const t of tables)
	console.info(`  table ${t.n}: ${t.memberUids.map((u) => `${u}(${sideOf(u)})`).join(' ')}`);

const needIds = Array.from({ length: 10 }, (_, i) => `n${i + 1}`);
const choices: PointsChoice[] = students.map(() => {
	const ranked: string[] = [];
	const howMany = int(4);
	while (ranked.length < howMany) {
		const id = needIds[int(needIds.length)];
		if (!ranked.includes(id)) ranked.push(id);
	}

	return { ranked, needsVersion: VERSION };
});
const need = needPoints(needIds, choices, VERSION);
console.info(
	'\nNeed points:',
	needIds.map((id) => `${id}=${need.points[id]}`).join(' '),
	`(total ${need.total})`,
);

const finals: ScoredFinal[] = tables.map((t) => ({
	key: `k${t.n}`,
	tableId: `table${t.n}`,
	coverage: Object.fromEntries(needIds.map((id) => [id, rng() < 0.4 ? 1 : 0])),
}));
const owner = new Map(tables.flatMap((t) => t.memberUids.map((u) => [u, `table${t.n}`] as const)));
const deal = dealComparisons(
	students.map((s) => ({ uid: s.uid, tableId: owner.get(s.uid) ?? null })),
	finals,
	rng,
);
if (!deal.ok) {
	console.info('\nNot enough proposals to compare:', deal.reason);
	process.exit(0);
}
const comparisons: ScoredComparison[] = deal.sets.map((set, i) => {
	const rows = comparisonRows(
		choices[i].ranked,
		needIds.map((id) => ({ needId: id, points: need.points[id] })),
		3,
	);
	const placements: Record<string, string> = {};
	for (const row of rows) if (rng() < 0.9) placements[row] = set.keys[int(set.keys.length)];

	return { needsVersion: VERSION, rows, dealt: set.keys, placements };
});

const game = scoreGame({
	needIds,
	needsVersion: VERSION,
	choices,
	finals,
	comparisons,
	goalShare: 0.8,
	now: NOW,
});
console.info(`\nComparison: ${deal.dealt} proposals each, ${game.tally.placements} placements`);
console.info('\nResults (basis:', game.results.basis + ')');
for (const o of game.results.order) {
	console.info(
		`  ${o.place}. ${o.tableId}  score ${o.score.toFixed(3)}  cover ${o.cover.toFixed(2)}`,
	);
}
console.info('Winners:', game.results.winnerIds.join(', ') || 'none');
console.info('Champions:', JSON.stringify(game.results.champions));
const goal = game.results.goal;
console.info(
	`Class goal: best ${(goal.best * 100).toFixed(0)}% of ${(goal.share * 100).toFixed(0)}% - ${goal.reached ? 'reached' : 'not reached'}`,
);
console.info('Talk question: need', game.results.talkNeedId ?? '-');
