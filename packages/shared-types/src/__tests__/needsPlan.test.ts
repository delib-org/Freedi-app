// The package's setup mocks valibot; these tests need the real schema checks.
jest.unmock('valibot');

import { parse, safeParse } from 'valibot';
import {
	CLASS_GAME_KIND,
	CLASS_NEEDS_GAMES_COLLECTION,
	CLASS_NEED_CHOICES_COLLECTION,
	CLASS_GROUP_PROPOSALS_COLLECTION,
	CLASS_COMPARISONS_COLLECTION,
	CLASS_PROPOSAL_CHECKS_COLLECTION,
	ClassProposalCheckSchema,
	CLASS_OWN_QUESTIONS_COLLECTION,
	CLASS_PROPOSAL_RATINGS_COLLECTION,
	CLASS_AWAY_MARKS_COLLECTION,
	CLASS_RAW_NEEDS_COLLECTION,
	ClassNeedSchema,
	ClassNeedsGameSchema,
	GAME_STEP_TYPES,
	GamePlanSchema,
	NEEDS_DEFAULT_SECONDS,
	NEEDS_GAME_COLLECTIONS,
	NEEDS_STEP_KEY,
	ProposalBodySchema,
	REVIEW_SECONDS,
	bodyKey,
	buildNeedsPlan,
	buildPlan,
	classNeedId,
	classProposalCheckId,
	defaultNeedsSteps,
	idleClock,
	isEmptyBody,
	isGameStepType,
	needsRulesOf,
	needsStudentDocId,
	partsOf,
	planFits,
	planTotalSeconds,
	usesRating,
	roundSeconds,
	textBody,
	textToModerate,
} from '../models/classroom/needs';
import type { GamePlan } from '../models/classroom/needs';
import {
	CLASS_GAME_MAX_STEPS,
	ClassGameSchema,
	ClassGameSnapshotSchema,
} from '../models/classroom/classPlanModel';
import type { ClassGameSnapshot } from '../models/classroom/classPlanModel';
import {
	LESSON_STEPS,
	checkSnapshot,
	lessonFromSnapshot,
} from '../models/classroom/classGameSnapshot';
import { CLASS_TABLES_COLLECTION, ClassTableSchema } from '../models/classroom/classroomModel';
import { CLASS_SIDES_COLLECTION } from '../models/classroom/classSideModel';
import {
	LessonStepKeySchema,
	StatementSettingsSchema,
} from '../models/statement/StatementSettings';

const NOW = 1_800_000_000_000;
const TEACHER = { uid: 'teacher', displayName: 'T' };
const needsSnapshot = (
	over: Partial<ClassGameSnapshot> = {},
	settings: ClassGameSnapshot['settings'] = {},
): ClassGameSnapshot => ({
	questions: [{ key: 'q1', text: 'מה נעשה?', order: 0, classRole: 'challenge' }],
	paragraphs: [],
	introVideos: [{ id: 'v1', title: 'סרטון', url: 'https://example.com/v' }],
	sideNames: { a: 'בעד', b: 'נגד' },
	sideClaims: { a: 'כן', b: 'לא' },
	settings: { classGameKind: 'needs', sideQuestion: 'באיזה צד אתם?', ...settings },
	...over,
});

describe('needs plan (kind A, defaults)', () => {
	const plan = buildNeedsPlan(needsSnapshot());

	it('is nine steps, in the order of the brief, with the parts of architecture 1.1', () => {
		expect(plan.kind).toBe('needs');
		expect(plan.steps.map((s) => s.key)).toEqual([
			'waiting',
			'opening',
			'side',
			'tables',
			'needs',
			'needsPick',
			'groupProposal',
			'rate',
			'results',
		]);
		expect(plan.steps.map((s) => s.type)).toEqual([
			'waiting',
			'opening',
			'mixKeyInput',
			'seating',
			'needsInput',
			'needsPick',
			'groupProposal',
			'rate',
			'results',
		]);
		const parts = plan.steps.map((s) => s.parts.map((p) => [p.key, p.seconds, p.until ?? '']));
		expect(parts).toEqual([
			[
				['wait', 0, 'teacher'],
				['countdown', 120, ''],
			],
			[['watch', 240, '']],
			[['choose', 90, '']],
			[['seat', 90, '']],
			[
				['explain', 30, ''],
				['round', 190, ''],
				['write', 90, ''],
			],
			[
				['mixing', 0, 'work'],
				['review', 60, 'teacher'],
				['pick', 150, ''],
			],
			[
				['round', 190, ''],
				['write', 330, ''],
			],
			[
				['gather', 0, 'work'],
				['teacherRead', 0, 'teacher'],
				['dealing', 0, 'work'],
				['rate', 150, ''],
				['improve', 120, ''],
				['gather', 0, 'work'],
				['teacherRead', 0, 'teacher'],
				['rateAgain', 150, ''],
			],
			[
				['computing', 0, 'work'],
				['talk', 270, ''],
			],
		]);
	});

	it('has the four seams and the rules of the brief', () => {
		expect(plan.seams).toEqual({
			mixKey: 'side',
			needsSource: 'studentsWrite',
			proposalForm: 'text',
			proposalCheck: 'aiCoverage',
		});
		expect(plan.rules).toMatchObject({
			tableSize: 3,
			speakSeconds: 60,
			turnGapSeconds: 5,
			needsCount: 10,
			picksCount: 3,
			pickPoints: [2, 1.5, 1],
			dealtCount: 3,
			goalShare: 0.8,
			proposalMaxWords: 45,
			ownPace: true,
			teacherCheck: true,
		});
	});

	it('totals 37 minutes and 50 seconds by its parts: timed parts only, the 60 s review counted, untimed parts 0', () => {
		// 120 + 240 + 90 + 90 + (30 + 190 + 90) + (60 + 150) + (190 + 330) + (150 + 120 + 150) + 270; the check is untimed
		expect(planTotalSeconds(plan)).toBe(2270);
		expect(planFits(plan)).toBe(true);
	});

	it('the editor rows alone add up to the plan without the review part', () => {
		expect(defaultNeedsSteps().reduce((sum, row) => sum + row.seconds, 0)).toBe(2210);
		expect(planTotalSeconds(plan) - REVIEW_SECONDS).toBe(2210);
	});

	it('does not fit when it is too short or too long', () => {
		const short = buildNeedsPlan(
			needsSnapshot({
				steps: defaultNeedsSteps().map((r) => ({ ...r, seconds: 30, writeSeconds: 30 })),
			}),
		);
		expect(planFits(short)).toBe(false);
		const long = buildNeedsPlan(needsSnapshot({ steps: [{ key: 'opening', seconds: 3600 }] }));
		expect(planFits(long)).toBe(false);
	});

	it('round length is group size x speaking time and the breaks between turns, apart from the writing time', () => {
		const custom = buildNeedsPlan(
			needsSnapshot(
				{ steps: [{ key: 'needs', seconds: 1, writeSeconds: 100 }] },
				{ tableSize: 4, speakSeconds: 45 },
			),
		);
		expect(roundSeconds({ tableSize: 4, speakSeconds: 45 })).toBe(180);
		expect(roundSeconds({ tableSize: 2, speakSeconds: 60, turnGapSeconds: 5 })).toBe(125);
		expect(custom.steps[4].parts.map((p) => p.seconds)).toEqual([30, 195, 100]);
		expect(custom.steps[6].parts.map((p) => p.seconds)).toEqual([195, 330]);
	});

	it('uses snapshot.steps when present and the defaults when absent', () => {
		const custom = buildNeedsPlan(
			needsSnapshot({
				steps: [
					{ key: 'opening', seconds: 400, teacherNote: '  תנו לצפות  ' },
					{ key: 'rate', seconds: 0, rateSeconds: 200, rateAgainSeconds: 100 },
					{ key: 'groupProposal', seconds: 0, writeSeconds: 600 },
				],
			}),
		);
		expect(custom.steps[1].parts[0].seconds).toBe(400);
		expect(custom.steps[1].teacherNote).toBe('תנו לצפות');
		expect(custom.steps[7].parts.map((p) => p.seconds)).toEqual([0, 0, 0, 200, 120, 0, 0, 100]);
		expect(custom.steps[6].parts[1].seconds).toBe(600);
		expect(custom.steps[2].parts[0].seconds).toBe(NEEDS_DEFAULT_SECONDS.side);
		expect('teacherNote' in custom.steps[2]).toBe(false);
	});

	it('a plan saved before the rating gets the rating, and keeps its length', () => {
		const saved = [
			{ key: 'groupProposal', seconds: 670, writeSeconds: 480 },
			{ key: 'compare', seconds: 300 },
			{ key: 'results', seconds: 300 },
		];
		const old = buildNeedsPlan(needsSnapshot({ steps: saved }));
		expect(old.steps.map((s) => s.key)).toEqual(plan.steps.map((s) => s.key));
		expect(usesRating(old)).toBe(true);
		expect(planTotalSeconds(old)).toBe(planTotalSeconds(plan));
		expect(old.steps[6].parts[1].seconds).toBe(NEEDS_DEFAULT_SECONDS.groupWrite);
		expect(old.steps[8].parts[1].seconds).toBe(NEEDS_DEFAULT_SECONDS.results);
	});

	it('a plan saved before the rating keeps a length its teacher chose', () => {
		const old = buildNeedsPlan(
			needsSnapshot({
				steps: [
					{ key: 'groupProposal', seconds: 0, writeSeconds: 500 },
					{ key: 'compare', seconds: 240 },
					{ key: 'results', seconds: 200 },
				],
			}),
		);
		expect(old.steps[6].parts[1].seconds).toBe(500);
		expect(old.steps[7].parts.map((p) => p.seconds)).toEqual([0, 0, 0, 150, 120, 0, 0, 150]);
		expect(old.steps[8].parts[1].seconds).toBe(200);
	});

	it('a plan saved with the rating keeps 480 and 300 as its teacher wrote them', () => {
		const custom = buildNeedsPlan(
			needsSnapshot({
				steps: [
					{ key: 'groupProposal', seconds: 0, writeSeconds: 480 },
					{ key: 'rate', seconds: 450 },
					{ key: 'results', seconds: 300 },
				],
			}),
		);
		expect(custom.steps[6].parts[1].seconds).toBe(480);
		expect(custom.steps[8].parts[1].seconds).toBe(300);
	});

	it('knows a game that rates from one that compares', () => {
		const compares = {
			steps: plan.steps.map((step) => (step.type === 'rate' ? { ...step, type: 'compare' } : step)),
		};
		expect(usesRating(plan)).toBe(true);
		expect(usesRating(compares)).toBe(false);
	});

	it('has the rules of the rating, each with its default', () => {
		expect(plan.rules).toMatchObject({
			rateBatch: 5,
			minRatingsShare: 0.2,
			minRatings: 3,
			readSeconds: 3,
			goalScore: 0.3,
			closeScore: 0.1,
		});
	});

	it('ignores unknown step keys, repeats, bad numbers and empty notes', () => {
		const custom = buildNeedsPlan(
			needsSnapshot({
				steps: [
					{ key: 'ghost', seconds: 5000 },
					{ key: 'side', seconds: 77 },
					{ key: 'side', seconds: 999 },
					{ key: 'tables', seconds: Number.NaN, teacherNote: '   ' },
					{ key: 'opening', seconds: -4 },
					{ key: 'results', seconds: 3, writeSeconds: 99999 },
					{ key: 'needs', seconds: 1, writeSeconds: Number.POSITIVE_INFINITY },
				],
			}),
		);
		expect(custom.steps).toHaveLength(9);
		expect(custom.steps[2].parts[0].seconds).toBe(77);
		expect(custom.steps[3].parts[0].seconds).toBe(NEEDS_DEFAULT_SECONDS.tables);
		expect('teacherNote' in custom.steps[3]).toBe(false);
		expect(custom.steps[1].parts[0].seconds).toBe(NEEDS_DEFAULT_SECONDS.opening);
		expect(custom.steps[8].parts[1].seconds).toBe(NEEDS_DEFAULT_SECONDS.results);
		expect(custom.steps[4].parts[2].seconds).toBe(NEEDS_DEFAULT_SECONDS.needsWrite);
		expect(
			buildNeedsPlan(needsSnapshot({ steps: [{ key: 'opening', seconds: 100000 }] })).steps[1]
				.parts[0].seconds,
		).toBe(3600);
	});

	it('clamps the rules the teacher may change', () => {
		const rules = (settings: ClassGameSnapshot['settings']) =>
			needsRulesOf({ classGameKind: 'needs', ...settings });
		expect(rules({ tableSize: 99 }).tableSize).toBe(20);
		expect(rules({ tableSize: 1 }).tableSize).toBe(2);
		expect(rules({ tableSize: 4.4 }).tableSize).toBe(4);
		expect(rules({ speakSeconds: 5 }).speakSeconds).toBe(10);
		expect(rules({ speakSeconds: 90 }).speakSeconds).toBe(90);
		expect(rules({ proposalMaxWords: 1000 }).proposalMaxWords).toBe(200);
		expect(rules({ proposalMaxWords: 60 }).proposalMaxWords).toBe(60);
		expect(rules({}).penSeconds).toBe(90);
		expect(rules({ penSeconds: 0 }).penSeconds).toBe(0);
		expect(rules({ penSeconds: 3 }).penSeconds).toBe(15);
		expect(rules({ penSeconds: 120 }).penSeconds).toBe(120);
		expect(rules({ goalShare: 5 }).goalShare).toBe(1);
		expect(rules({ goalShare: 0 }).goalShare).toBe(0.1);
		expect(rules({ goalShare: 0.9 }).goalShare).toBe(0.9);
		expect(rules({ tableSize: Number.NaN }).tableSize).toBe(3);
		expect(rules({}).needsCount).toBe(10);
	});

	it("is the same plan when the default rows are fed back as the snapshot's steps", () => {
		expect(buildNeedsPlan(needsSnapshot({ steps: defaultNeedsSteps() }))).toEqual(plan);
	});

	it('partsOf is empty for a step that is not there', () => {
		expect(partsOf(plan, 4)).toHaveLength(3);
		expect(partsOf(plan, 40)).toEqual([]);
	});

	it("buildPlan builds kind A only; today's game and kind B (not built) give null", () => {
		expect(buildPlan(needsSnapshot())).toEqual(plan);
		expect(buildPlan(needsSnapshot({}, { classGameKind: undefined }))).toBeNull();
		expect(buildPlan({ questions: [], paragraphs: [], introVideos: [], settings: {} })).toBeNull();
		expect(buildPlan(needsSnapshot({}, { classGameKind: CLASS_GAME_KIND.budget }))).toBeNull();
	});
});

describe('needs plan on the wire', () => {
	const plan = buildNeedsPlan(needsSnapshot());

	it('parses, and a step type or key from the future still parses (plain strings)', () => {
		expect(safeParse(GamePlanSchema, plan).success).toBe(true);
		const future: GamePlan = {
			...plan,
			kind: 'budget',
			seams: {
				mixKey: 'role',
				needsSource: 'rolesBring',
				proposalForm: 'allocation',
				proposalCheck: 'arithmetic',
			},
			steps: [
				{
					key: 'roleCard',
					type: 'someNewType',
					parts: [{ key: 'x', seconds: 10, until: 'later' }],
				},
			],
		};
		expect(safeParse(GamePlanSchema, future).success).toBe(true);
		expect(isGameStepType('someNewType')).toBe(false);
		expect(GAME_STEP_TYPES.every((t) => isGameStepType(t))).toBe(true);
	});

	it('does not extend LessonStepKeySchema, and no needs step ever reaches lessonPlan.steps', () => {
		expect([...LessonStepKeySchema.options]).toEqual([...LESSON_STEPS]);
		for (const key of Object.values(NEEDS_STEP_KEY)) {
			if (key === 'waiting' || key === 'opening' || key === 'side' || key === 'tables') continue;
			expect(safeParse(LessonStepKeySchema, key).success).toBe(false);
		}
		const built = lessonFromSnapshot({
			snapshot: needsSnapshot({ steps: defaultNeedsSteps() }),
			homeId: 'h',
			lessonId: 'L',
			title: 'פיצוח',
			creator: TEACHER,
			classCode: '123456',
			now: NOW,
			newId: () => 'x',
		});
		const settings = built!.main.statementSettings!;
		expect(settings.classGameKind).toBe('needs');
		expect(settings.lessonPlan).toMatchObject({ steps: ['waiting'], stepIndex: 0, status: 'live' });
		expect(safeParse(StatementSettingsSchema, settings).success).toBe(true);
	});

	it('makes a game doc that holds no uid, no name and no side', () => {
		const forbidden = /uid|userid|side|camp|author|creator|member|email|displayname|^name$/i;
		const keys: string[] = [];
		const walk = (schema: unknown): void => {
			const s = schema as {
				entries?: Record<string, unknown>;
				item?: unknown;
				value?: unknown;
				wrapped?: unknown;
				options?: unknown[];
			};
			if (s.entries)
				for (const [k, v] of Object.entries(s.entries)) {
					keys.push(k);
					walk(v);
				}
			if (s.item) walk(s.item);
			if (s.value && typeof s.value === 'object') walk(s.value);
			if (s.wrapped) walk(s.wrapped);
		};
		walk(ClassNeedsGameSchema);
		expect(keys.length).toBeGreaterThan(30);
		// `guiding` only spells the letters of a uid: it holds the teacher's questions.
		expect(keys.filter((k) => k !== 'guiding' && forbidden.test(k))).toEqual([]);
		expect(keys).toContain('nameIndex');
	});

	it('parses a whole game doc', () => {
		const doc = {
			mainId: 'm1',
			kind: 'needs',
			plan,
			question: 'מה נעשה?',
			stepIndex: 0,
			partIndex: 0,
			seq: 1,
			clock: idleClock(0),
			status: 'live',
			groups: [{ tableId: 'm1--1', n: 1, nameIndex: 4, size: 3 }],
			needs: [{ needId: 'n1', text: 'לדעת', sourceCount: 3 }],
			needsState: 'none',
			needsVersion: 0,
			startedAt: NOW,
			updatedAt: NOW,
		};
		expect(safeParse(ClassNeedsGameSchema, doc).success).toBe(true);
	});

	it('a class need carries the optional kind-B numbers, absent in kind A', () => {
		expect(safeParse(ClassNeedSchema, { needId: 'n1', text: 't', sourceCount: 1 }).success).toBe(
			true,
		);
		expect(
			safeParse(ClassNeedSchema, {
				needId: 'n1',
				text: 't',
				sourceCount: 1,
				amount: 40,
				unit: 'B',
				perPerson: 4000,
				roleId: 'health',
			}).success,
		).toBe(true);
		expect(classNeedId(3)).toBe('n3');
	});

	it('names its collections and ids', () => {
		expect(NEEDS_GAME_COLLECTIONS).toEqual([
			CLASS_NEEDS_GAMES_COLLECTION,
			CLASS_RAW_NEEDS_COLLECTION,
			CLASS_NEED_CHOICES_COLLECTION,
			CLASS_GROUP_PROPOSALS_COLLECTION,
			CLASS_COMPARISONS_COLLECTION,
			CLASS_PROPOSAL_CHECKS_COLLECTION,
			CLASS_OWN_QUESTIONS_COLLECTION,
			CLASS_PROPOSAL_RATINGS_COLLECTION,
			CLASS_AWAY_MARKS_COLLECTION,
		]);
		expect(NEEDS_GAME_COLLECTIONS).toEqual([
			'classNeedsGames',
			'classRawNeeds',
			'classNeedChoices',
			'classGroupProposals',
			'classComparisons',
			'classProposalChecks',
			'classOwnQuestions',
			'classProposalRatings',
			'classAwayMarks',
		]);
		expect(
			new Set([...NEEDS_GAME_COLLECTIONS, CLASS_TABLES_COLLECTION, CLASS_SIDES_COLLECTION]).size,
		).toBe(11);
		const check = { coverage: {}, model: 'x', promptVersion: '1', needsVersion: 1, createdAt: 1 };
		expect(safeParse(ClassProposalCheckSchema, { mainId: 'm', ...check }).success).toBe(true);
		expect(safeParse(ClassProposalCheckSchema, check).success).toBe(false);
		expect(needsStudentDocId('m1', 'u1')).toBe('m1--u1');
		expect(classProposalCheckId('m1', 'abc')).toBe('m1--abc');
	});
});

describe('needs proposal body (seam 3)', () => {
	it('is a union of text and allocation', () => {
		expect(safeParse(ProposalBodySchema, textBody('נבנה גן')).success).toBe(true);
		expect(
			safeParse(ProposalBodySchema, {
				form: 'allocation',
				amounts: { n1: 40, n2: 100 },
				note: 'כי',
			}).success,
		).toBe(true);
		expect(safeParse(ProposalBodySchema, { form: 'drawing', text: 'x' }).success).toBe(false);
		expect(safeParse(ProposalBodySchema, { form: 'text' }).success).toBe(false);
	});

	it('knows when a body is empty', () => {
		expect(isEmptyBody(textBody('  '))).toBe(true);
		expect(isEmptyBody(textBody('א'))).toBe(false);
		expect(isEmptyBody({ form: 'allocation', amounts: { n1: 0 } })).toBe(true);
		expect(isEmptyBody({ form: 'allocation', amounts: { n1: 5 } })).toBe(false);
		expect(isEmptyBody({ form: 'allocation', amounts: {}, note: 'כך' })).toBe(false);
	});

	it('keys a text by its text and an allocation by sorted amounts', () => {
		expect(bodyKey(textBody('א'))).toBe('text:א');
		expect(bodyKey({ form: 'allocation', amounts: { n2: 2, n1: 1 } })).toBe(
			bodyKey({ form: 'allocation', amounts: { n1: 1, n2: 2 } }),
		);
		expect(bodyKey({ form: 'allocation', amounts: { n1: 1 } })).not.toBe(
			bodyKey({ form: 'allocation', amounts: { n1: 2 } }),
		);
	});

	it('hands the language check the words only', () => {
		expect(textToModerate(textBody('שלום'))).toBe('שלום');
		expect(textToModerate({ form: 'allocation', amounts: { n1: 1 }, note: 'הערה' })).toBe('הערה');
		expect(textToModerate({ form: 'allocation', amounts: { n1: 1 } })).toBe('');
	});
});

describe('needs: old documents still parse, new fields are optional', () => {
	const oldSnapshot = {
		questions: [],
		paragraphs: [],
		introVideos: [],
		settings: { tableSize: 5, proposalLimit: 'one' },
	};

	it('an old snapshot (no kind, no steps) parses and round-trips unchanged', () => {
		const checked = checkSnapshot(oldSnapshot);
		expect(checked).toEqual({ ok: true, snapshot: oldSnapshot });
		expect(safeParse(ClassGameSnapshotSchema, oldSnapshot).success).toBe(true);
	});

	it('a snapshot with steps round-trips through checkSnapshot', () => {
		const snapshot = needsSnapshot(
			{ steps: defaultNeedsSteps() },
			{ proposalMaxWords: 45, goalShare: 0.8, tableSize: 3 },
		);
		const checked = checkSnapshot(snapshot);
		expect(checked.ok).toBe(true);
		if (checked.ok) {
			expect(checked.snapshot).toEqual(snapshot);
			expect(checked.snapshot.steps).toHaveLength(9);
			expect(checked.snapshot.settings.classGameKind).toBe('needs');
		}
	});

	it('checkSnapshot caps the step rows and their notes', () => {
		const rows = Array.from({ length: CLASS_GAME_MAX_STEPS + 1 }, (_, i) => ({
			key: `s${i}`,
			seconds: 10,
		}));
		expect(checkSnapshot(needsSnapshot({ steps: rows }))).toEqual({
			ok: false,
			problem: 'too-big',
		});
		expect(
			checkSnapshot(
				needsSnapshot({ steps: [{ key: 'opening', seconds: 10, teacherNote: 'x'.repeat(2001) }] }),
			),
		).toEqual({ ok: false, problem: 'too-big' });
		expect(checkSnapshot({ ...needsSnapshot(), steps: 'no' })).toEqual({
			ok: false,
			problem: 'invalid',
		});
	});

	it('a game doc holding a snapshot with steps parses; one without still does', () => {
		const game = (snapshot: unknown) => ({
			gameId: 'g',
			planId: 'p',
			ownerUid: 'u',
			title: 't',
			order: 0,
			snapshot,
			createdAt: 1,
			lastUpdate: 1,
		});
		expect(
			safeParse(ClassGameSchema, game(needsSnapshot({ steps: defaultNeedsSteps() }))).success,
		).toBe(true);
		expect(safeParse(ClassGameSchema, game(oldSnapshot)).success).toBe(true);
	});

	it('an old lesson copy keeps the nine old steps, with no kind', () => {
		const built = lessonFromSnapshot({
			snapshot: checkSnapshot(oldSnapshot).ok
				? (oldSnapshot as ClassGameSnapshot)
				: needsSnapshot(),
			homeId: 'h',
			lessonId: 'L',
			title: 'old',
			creator: TEACHER,
			classCode: '1',
			now: NOW,
			newId: () => 'x',
		});
		const settings = built!.main.statementSettings!;
		expect(settings.lessonPlan?.steps).toEqual([...LESSON_STEPS]);
		expect(settings.classGameKind).toBeUndefined();
		expect('classGameKind' in settings).toBe(false);
	});

	it('old lesson settings without classGameKind parse; with it they parse too', () => {
		expect(
			safeParse(StatementSettingsSchema, { lessonPlan: { steps: [...LESSON_STEPS], stepIndex: 0 } })
				.success,
		).toBe(true);
		expect(parse(StatementSettingsSchema, { classGameKind: 'needs' }).classGameKind).toBe('needs');
		expect(
			parse(StatementSettingsSchema, { classGameKind: 'a-kind-from-the-future' }).classGameKind,
		).toBe('a-kind-from-the-future');
	});

	it('an old table and an old subscription parse; the new optional fields are the only difference', () => {
		const table = {
			tableId: 'm--1',
			mainId: 'm',
			n: 1,
			memberUids: [],
			noDeviceMembers: [],
			step: 'pick',
			askerUid: null,
			turn: 1,
			writingMode: 'each',
			writingLocked: false,
			spokenUids: [],
			usedQuestionIds: [],
			updatedAt: 1,
		};
		expect(safeParse(ClassTableSchema, table).success).toBe(true);
		expect(safeParse(ClassTableSchema, { ...table, nameIndex: 7 }).success).toBe(true);
		expect(safeParse(ClassTableSchema, { ...table, nameIndex: 'seven' }).success).toBe(false);
	});
});
