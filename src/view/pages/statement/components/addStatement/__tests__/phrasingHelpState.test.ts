import { Statement, StatementType } from '@freedi/shared-types';
import {
	initialPhrasingState,
	isLongEnoughToPhrase,
	isPhrasingHelpOffered,
	isSameWording,
	phrasingReducer,
	type PhrasingEvent,
	type PhrasingState,
} from '../phrasingHelpState';

const draft = { title: 'close main st to cars', description: '' };
const ok = (title: string, description = ''): PhrasingEvent => ({
	type: 'RESULT',
	result: { status: 'ok', title, description },
});
const failed: PhrasingEvent = { type: 'RESULT', result: { status: 'error' } };

function run(events: PhrasingEvent[], from: PhrasingState = initialPhrasingState): PhrasingState {
	return events.reduce(phrasingReducer, from);
}

const question = (settings?: Record<string, boolean>) =>
	({
		statementId: 'q1',
		statementType: StatementType.question,
		statementSettings: settings,
	}) as unknown as Statement;

describe('isPhrasingHelpOffered', () => {
	const base = { intent: 'answer', commit: 'db', hasPreCheck: false } as const;

	it('is offered by default for an answer to a question', () => {
		expect(isPhrasingHelpOffered({ ...base, parent: question() })).toBe(true);
		expect(isPhrasingHelpOffered({ ...base, parent: question({}) })).toBe(true);
	});

	it('is not offered when the host turned it off', () => {
		const parent = question({ enableAIImprovement: false });

		expect(isPhrasingHelpOffered({ ...base, parent })).toBe(false);
	});

	it('is not offered for a question or a space, a temp node, or the refinery', () => {
		const parent = question();

		expect(isPhrasingHelpOffered({ ...base, parent, intent: 'question' })).toBe(false);
		expect(isPhrasingHelpOffered({ ...base, parent, intent: 'group' })).toBe(false);
		expect(isPhrasingHelpOffered({ ...base, parent, commit: 'storeTemp' })).toBe(false);
		expect(isPhrasingHelpOffered({ ...base, parent, hasPreCheck: true })).toBe(false);
	});

	it('is not offered when the parent is not a question', () => {
		const group = { ...question(), statementType: StatementType.group } as Statement;

		expect(isPhrasingHelpOffered({ ...base, parent: 'top' })).toBe(false);
		expect(isPhrasingHelpOffered({ ...base, parent: group })).toBe(false);
	});
});

describe('isSameWording', () => {
	it('ignores case, spacing and end punctuation', () => {
		expect(
			isSameWording(
				{ title: '  More  benches in the park ', description: '' },
				{ title: 'more benches in the park.', description: '' },
			),
		).toBe(true);
		expect(
			isSameWording(
				{ title: 'עוד ספסלים', description: '' },
				{ title: 'עוד ספסלים!', description: '' },
			),
		).toBe(true);
	});

	it('sees a changed word, or a changed description', () => {
		expect(
			isSameWording(
				{ title: 'more benches', description: '' },
				{ title: 'more seats', description: '' },
			),
		).toBe(false);
		expect(
			isSameWording(
				{ title: 'more benches', description: 'near the gate' },
				{ title: 'more benches', description: 'near the school' },
			),
		).toBe(false);
	});
});

describe('isLongEnoughToPhrase', () => {
	it('uses the same minimum as the Add button', () => {
		expect(isLongEnoughToPhrase({ title: ' ab ', description: 'long description' })).toBe(false);
		expect(isLongEnoughToPhrase({ title: 'abc', description: '' })).toBe(true);
	});
});

describe('phrasingReducer', () => {
	it('asking moves to loading and remembers the text', () => {
		const state = run([{ type: 'ASK', draft }]);

		expect(state.status).toBe('loading');
		expect(state.original).toEqual(draft);
	});

	it('does not ask for a text under the minimum', () => {
		expect(run([{ type: 'ASK', draft: { title: 'a', description: '' } }]).status).toBe('idle');
	});

	it('a different wording becomes a proposal', () => {
		const state = run([{ type: 'ASK', draft }, ok('Close Main Street to cars')]);

		expect(state.status).toBe('proposal');
		expect(state.proposal).toEqual({ title: 'Close Main Street to cars', description: '' });
		expect(state.original).toEqual(draft);
	});

	it('the same wording becomes "already clear", with no proposal', () => {
		const state = run([{ type: 'ASK', draft }, ok('Close main st to cars.')]);

		expect(state.status).toBe('same');
		expect(state.proposal).toBeNull();
	});

	it('"already clear" goes away on the next edit, and asking again is allowed', () => {
		const same = run([{ type: 'ASK', draft }, ok(draft.title)]);

		expect(run([{ type: 'DRAFT_EDITED' }], same).status).toBe('idle');
		expect(run([{ type: 'ASK', draft }], same).status).toBe('loading');
	});

	it('cancel returns to idle and a late result is dropped', () => {
		const state = run([{ type: 'ASK', draft }, { type: 'CANCEL' }, ok('Late')]);

		expect(state.status).toBe('idle');
		expect(state.proposal).toBeNull();
	});

	it('closing the proposal returns to idle', () => {
		const state = run([{ type: 'ASK', draft }, ok('Clearer'), { type: 'CLOSE_PROPOSAL' }]);

		expect(state).toEqual(initialPhrasingState);
	});

	it('editing does not close an open proposal', () => {
		const state = run([{ type: 'ASK', draft }, ok('Clearer'), { type: 'DRAFT_EDITED' }]);

		expect(state.status).toBe('proposal');
	});

	it('one failure can be retried; a second in a row is "unavailable"', () => {
		const once = run([{ type: 'ASK', draft }, failed]);
		expect(once.status).toBe('error');

		const twice = run([{ type: 'ASK', draft }, failed], once);
		expect(twice.status).toBe('unavailable');
		expect(run([{ type: 'ASK', draft }], twice).status).toBe('unavailable');
	});

	it('a success between two failures resets the count', () => {
		const state = run([
			{ type: 'ASK', draft },
			failed,
			{ type: 'ASK', draft },
			ok('Clearer'),
			{ type: 'CLOSE_PROPOSAL' },
			{ type: 'ASK', draft },
			failed,
		]);

		expect(state.status).toBe('error');
	});

	it('"unavailable" from the service ends the help for this sheet', () => {
		const state = run([
			{ type: 'ASK', draft },
			{ type: 'RESULT', result: { status: 'unavailable' } },
		]);

		expect(state.status).toBe('unavailable');
	});
});
