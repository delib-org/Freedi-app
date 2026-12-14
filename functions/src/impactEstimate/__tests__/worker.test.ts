import {
	IMPACT_ESTIMATES_COLLECTION,
	IMPACT_MODEL_GAPS_COLLECTION,
	IMPACT_MODEL_GAP_DAYS,
	impactTextKey,
	isShownEstimate,
} from '@freedi/shared-types';
import type { ImpactEstimate } from '@freedi/shared-types';
import { Timestamp } from 'firebase-admin/firestore';
import { FakeFirestore } from '../../classroom/__tests__/fakeFirestore';
import { answerEstimateRequest } from '../worker';
import type { PipelineDeps } from '../types';
import {
	NOW,
	PACK,
	QUESTION,
	classifyAnswer,
	depsOf,
	hypothesisAnswer,
	never,
	scriptedModel,
} from './fixtures';

const MAIN = 'lesson1';
const PROPOSAL = 'p1';
const AUTHOR = 'dana';
const TEXT = 'לקנות מוצרים לא ממותגים';
const ASKED_AT = 2_000_000;
const DAY = 24 * 60 * 60 * 1000;
const ESTIMATE_PATH = `${IMPACT_ESTIMATES_COLLECTION}/${PROPOSAL}`;

function pending(text = TEXT, createdAt = ASKED_AT): ImpactEstimate {
	return {
		proposalId: PROPOSAL,
		mainId: MAIN,
		authorId: AUTHOR,
		status: 'pending',
		textKey: impactTextKey(text),
		createdAt,
		lastUpdate: createdAt,
	};
}

function seedLesson(settings: Record<string, unknown> = { enabled: true, packId: PACK }) {
	const fake = new FakeFirestore();
	fake.seed(`statements/${MAIN}`, {
		statementId: MAIN,
		statement: 'ט׳ 2, יוקר המחיה',
		statementSettings: { impactEstimate: settings },
	});
	fake.seed('statements/ch', { statementId: 'ch', parentId: MAIN, statement: QUESTION });
	fake.seed(`statements/${PROPOSAL}`, {
		statementId: PROPOSAL,
		parentId: 'ch',
		statement: TEXT,
		creatorId: AUTHOR,
		creator: { uid: AUTHOR, displayName: 'Dana' },
	});
	fake.seed(ESTIMATE_PATH, { ...pending() });

	return fake;
}

function answer(
	fake: FakeFirestore,
	deps: PipelineDeps,
	request = pending(),
	previous?: ImpactEstimate,
) {
	return answerEstimateRequest(
		fake.asFirestore(),
		{ proposalId: PROPOSAL, request, previous },
		deps,
	);
}

const modelCard = () => depsOf(scriptedModel({ fast: [classifyAnswer('private')] }));
const hypothesis = () =>
	depsOf(scriptedModel({ fast: [classifyAnswer(null)], heavy: [hypothesisAnswer()] }));

describe('answerEstimateRequest', () => {
	// Failures are logged on purpose (logError): keep the test output readable.
	beforeEach(() => {
		jest.spyOn(console, 'error').mockImplementation(() => undefined);
	});
	afterEach(() => {
		jest.restoreAllMocks();
	});

	it('answers a request with a ready model estimate the screens will show', async () => {
		const fake = seedLesson();
		expect(await answer(fake, modelCard())).toBe('ready');
		const stored = fake.read(ESTIMATE_PATH) as unknown as ImpactEstimate;

		expect(stored).toMatchObject({
			proposalId: PROPOSAL,
			mainId: MAIN,
			authorId: AUTHOR,
			status: 'ready',
			textKey: impactTextKey(TEXT),
			createdAt: ASKED_AT,
			lastUpdate: NOW,
			kind: 'model',
			cardId: 'private',
			packId: PACK,
		});
		expect(stored.linePersonal).toContain('100 עד 705 ₪');
		expect(isShownEstimate(stored, TEXT)).toBe(true);
		expect(fake.list(IMPACT_MODEL_GAPS_COLLECTION)).toHaveLength(0);
	});

	it('logs the gap of a hypothesis with the words and the lesson, and nobody’s identity', async () => {
		const fake = seedLesson();
		expect(await answer(fake, hypothesis())).toBe('ready');
		expect(fake.read(ESTIMATE_PATH)).toMatchObject({ status: 'ready', kind: 'hypothesis' });
		const gaps = fake.list(IMPACT_MODEL_GAPS_COLLECTION);

		expect(gaps).toHaveLength(1);
		const { expireAt, ...gap } = gaps[0];
		expect(gap).toEqual({
			text: TEXT,
			mainId: MAIN,
			lessonTitle: 'ט׳ 2, יוקר המחיה',
			packId: PACK,
			cardId: null,
			createdAt: NOW,
			expiresAt: NOW + IMPACT_MODEL_GAP_DAYS * DAY,
		});
		// The TTL policy needs a native Timestamp beside the millisecond field.
		expect(expireAt).toBeDefined();
		expect(Timestamp.fromMillis).toHaveBeenCalledWith(NOW + IMPACT_MODEL_GAP_DAYS * DAY);
		expect(JSON.stringify(gaps)).not.toContain(AUTHOR);
		expect(JSON.stringify(gaps)).not.toContain(PROPOSAL);
	});

	it('logs the gap with the card id when the card has no formulas', async () => {
		const fake = seedLesson();
		const deps = depsOf(
			scriptedModel({ fast: [classifyAnswer('jobs')], heavy: [hypothesisAnswer()] }),
		);
		await answer(fake, deps);
		expect(fake.read(ESTIMATE_PATH)).toMatchObject({ kind: 'hypothesis', cardId: 'jobs' });
		expect(fake.list(IMPACT_MODEL_GAPS_COLLECTION)).toMatchObject([{ cardId: 'jobs' }]);
	});

	it.each([
		['throws', async () => Promise.reject(new Error('down'))],
		['never answers', never],
		['returns garbage', async () => 'certainly!'],
	])('stores failed and nothing else when the model %s', async (_name, broken) => {
		const fake = seedLesson();
		const deps = depsOf(scriptedModel({ fast: [broken] }), {
			timeouts: { classifyMs: 20, hypothesizeMs: 20, overallMs: 100 },
		});
		expect(await answer(fake, deps)).toBe('failed');
		expect(fake.read(ESTIMATE_PATH)).toEqual({
			proposalId: PROPOSAL,
			mainId: MAIN,
			authorId: AUTHOR,
			status: 'failed',
			textKey: impactTextKey(TEXT),
			createdAt: ASKED_AT,
			lastUpdate: NOW,
		});
		expect(fake.list(IMPACT_MODEL_GAPS_COLLECTION)).toHaveLength(0);
		expect(fake.read(`statements/${PROPOSAL}`)).toMatchObject({ statement: TEXT });
	});

	it('stores failed when the written hypothesis is refused by the language check', async () => {
		const fake = seedLesson();
		const deps = { ...hypothesis(), detect: async () => 'offensive' as const };
		expect(await answer(fake, deps)).toBe('failed');
		expect(Object.keys(fake.read(ESTIMATE_PATH) ?? {}).sort()).toEqual(
			['authorId', 'createdAt', 'lastUpdate', 'mainId', 'proposalId', 'status', 'textKey'].sort(),
		);
	});

	it('never logs the proposal text', async () => {
		const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
		const fake = seedLesson();
		await answer(
			fake,
			depsOf(scriptedModel({ fast: [async () => Promise.reject(new Error(TEXT))] })),
		);
		expect(logged).toHaveBeenCalled();
		expect(JSON.stringify(logged.mock.calls)).not.toContain(TEXT);
		logged.mockRestore();
	});

	it('leaves a newer request alone when the text changed while it worked', async () => {
		const fake = seedLesson();
		const newer = pending('טקסט חדש לגמרי', ASKED_AT + 5);
		const model = scriptedModel({
			fast: [
				async () => {
					// The author saved an edit while the model was thinking.
					fake.seed(`statements/${PROPOSAL}`, {
						statementId: PROPOSAL,
						parentId: 'ch',
						statement: 'טקסט חדש לגמרי',
					});
					fake.seed(ESTIMATE_PATH, { ...newer });

					return classifyAnswer('private');
				},
			],
		});
		expect(await answer(fake, depsOf(model))).toBe('superseded');
		expect(fake.read(ESTIMATE_PATH)).toEqual(newer);
	});

	it('estimates the text the proposal has now, when an edit landed before its request', async () => {
		const fake = seedLesson();
		fake.seed(`statements/${PROPOSAL}`, {
			statementId: PROPOSAL,
			parentId: 'ch',
			statement: 'לקנות מותג פרטי',
		});
		expect(await answer(fake, modelCard())).toBe('ready');
		expect(fake.read(ESTIMATE_PATH)).toMatchObject({
			status: 'ready',
			textKey: impactTextKey('לקנות מותג פרטי'),
		});
	});

	it('ignores its own answers and a second delivery of a request already answered', async () => {
		const fake = seedLesson();
		const model = scriptedModel({ fast: [classifyAnswer('private')] });
		await answer(fake, depsOf(model));
		const ready = fake.read(ESTIMATE_PATH) as unknown as ImpactEstimate;

		expect(await answer(fake, depsOf(model), ready, pending())).toBe('ignored');
		const deleted = { proposalId: PROPOSAL, request: undefined, previous: ready };
		expect(await answerEstimateRequest(fake.asFirestore(), deleted, depsOf(model))).toBe('ignored');
		expect(await answer(fake, depsOf(model), pending())).toBe('stale');
		expect(model.prompts).toHaveLength(1);
		expect(fake.read(ESTIMATE_PATH)).toEqual(ready);
	});

	it('keeps the estimate an edit replaces under history', async () => {
		const fake = seedLesson();
		await answer(fake, modelCard());
		const first = fake.read(ESTIMATE_PATH) as unknown as ImpactEstimate;
		// The edit: new text on the proposal, a new request over the ready estimate.
		const edited = 'לבטל את המע״מ על מזון';
		const request = pending(edited, ASKED_AT + 50);
		fake.seed(`statements/${PROPOSAL}`, {
			statementId: PROPOSAL,
			parentId: 'ch',
			statement: edited,
		});
		fake.seed(ESTIMATE_PATH, { ...request });

		expect(await answer(fake, hypothesis(), request, first)).toBe('ready');
		expect(fake.read(`${ESTIMATE_PATH}/history/${ASKED_AT}`)).toEqual(first);
		expect(fake.read(ESTIMATE_PATH)).toMatchObject({
			status: 'ready',
			kind: 'hypothesis',
			textKey: impactTextKey(edited),
			createdAt: ASKED_AT + 50,
		});
	});

	it.each([
		[
			'the feature was turned off',
			(fake: FakeFirestore) =>
				fake.seed(`statements/${MAIN}`, { statementId: MAIN, statement: 'L' }),
		],
		[
			'the proposal was hidden',
			(fake: FakeFirestore) =>
				fake.seed(`statements/${PROPOSAL}`, {
					statementId: PROPOSAL,
					parentId: 'ch',
					statement: TEXT,
					hide: true,
				}),
		],
		['the proposal is gone', (fake: FakeFirestore) => fake.docs.delete(`statements/${PROPOSAL}`)],
	])('drops the request without asking a model when %s', async (_name, change) => {
		const fake = seedLesson();
		change(fake);
		const model = scriptedModel({ fast: [classifyAnswer('private')] });
		expect(await answer(fake, depsOf(model))).toBe('dropped');
		expect(fake.read(ESTIMATE_PATH)).toBeUndefined();
		expect(model.prompts).toHaveLength(0);
	});

	it('writes a hypothesis for a lesson without a pack, and for a pack it does not know', async () => {
		for (const packId of [null, 'no-such-pack']) {
			const fake = seedLesson({ enabled: true, packId });
			await answer(fake, hypothesis());
			expect(fake.read(ESTIMATE_PATH)).toMatchObject({
				kind: 'hypothesis',
				packId: null,
				modelVersion: null,
			});
		}
	});
});
