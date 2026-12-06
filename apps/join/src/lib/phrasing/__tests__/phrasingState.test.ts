import { describe, it, expect } from 'vitest';
import {
	PHRASING_MAX_FAILURES_IN_A_ROW,
	PHRASING_MAX_INPUT_LENGTH,
	canAskFrom,
	initialPhrasingState,
	isPhrasable,
	isPhrasingHelpEnabled,
	isSameWording,
	phrasingReducer,
	splitDraftText,
	type PhrasingDraft,
	type PhrasingEvent,
	type PhrasingState,
} from '../phrasingState';

const draft: PhrasingDraft = { title: 'we must ban cars NOW!!', description: '' };
const better = { status: 'ok', title: 'Close the centre to cars', description: '' } as const;

function run(events: PhrasingEvent[], from: PhrasingState = initialPhrasingState): PhrasingState {
	return events.reduce(phrasingReducer, from);
}

describe('isPhrasingHelpEnabled', () => {
	it('is on unless the host set an explicit false', () => {
		expect(isPhrasingHelpEnabled(undefined)).toBe(true);
		expect(isPhrasingHelpEnabled(null)).toBe(true);
		expect(isPhrasingHelpEnabled({})).toBe(true);
		expect(isPhrasingHelpEnabled({ enableAIImprovement: true })).toBe(true);
		expect(isPhrasingHelpEnabled({ enableAIImprovement: false })).toBe(false);
	});
});

describe('splitDraftText', () => {
	it('reads the first non-empty line as the title and the rest as the description', () => {
		expect(splitDraftText('\n  Title \n\n Body one \nBody two\n')).toEqual({
			title: 'Title',
			description: 'Body one\nBody two',
		});
	});

	it('handles a single line and empty text', () => {
		expect(splitDraftText('Only')).toEqual({ title: 'Only', description: '' });
		expect(splitDraftText('  \n ')).toEqual({ title: '', description: '' });
	});
});

describe('isPhrasable', () => {
	it('needs a title of the minimum length', () => {
		expect(isPhrasable({ title: 'ab', description: '' })).toBe(false);
		expect(isPhrasable({ title: '  ab  ', description: 'long body' })).toBe(false);
		expect(isPhrasable({ title: 'abc', description: '' })).toBe(true);
	});

	it('refuses more text than the server accepts', () => {
		const description = 'x'.repeat(PHRASING_MAX_INPUT_LENGTH);
		expect(isPhrasable({ title: 'abc', description })).toBe(false);
		expect(isPhrasable({ title: 'abc', description: description.slice(3) })).toBe(true);
	});
});

describe('isSameWording', () => {
	it('ignores case, spacing and end punctuation', () => {
		expect(
			isSameWording(
				{ title: ' Close  the centre', description: '' },
				{ title: 'close the centre.', description: '' },
			),
		).toBe(true);
	});

	it('sees a different wording', () => {
		expect(isSameWording(draft, { title: better.title, description: '' })).toBe(false);
	});
});

describe('phrasingReducer', () => {
	it('goes idle -> loading -> proposal and keeps both wordings', () => {
		const state = run([
			{ type: 'ASK', draft },
			{ type: 'RESULT', result: better },
		]);
		expect(state.status).toBe('proposal');
		expect(state.original).toEqual(draft);
		expect(state.proposal).toEqual({ title: better.title, description: '' });
	});

	it('does not ask for text that is too short', () => {
		const state = run([{ type: 'ASK', draft: { title: 'a', description: '' } }]);
		expect(state).toBe(initialPhrasingState);
	});

	it('does not ask twice while waiting or while a proposal is open', () => {
		const loading = run([{ type: 'ASK', draft }]);
		expect(phrasingReducer(loading, { type: 'ASK', draft })).toBe(loading);
		const proposal = run([{ type: 'RESULT', result: better }], loading);
		expect(phrasingReducer(proposal, { type: 'ASK', draft })).toBe(proposal);
	});

	it('says "already clear" when the result equals the input', () => {
		const state = run([
			{ type: 'ASK', draft },
			{ type: 'RESULT', result: { status: 'ok', title: 'We must ban cars now', description: '' } },
		]);
		expect(state.status).toBe('same');
		expect(state.proposal).toBeNull();
		expect(canAskFrom(state.status)).toBe(true);
	});

	it('shows an error that can be retried, then gives up', () => {
		let state = run([
			{ type: 'ASK', draft },
			{ type: 'RESULT', result: { status: 'error' } },
		]);
		expect(state.status).toBe('error');
		for (let i = 1; i < PHRASING_MAX_FAILURES_IN_A_ROW; i++) {
			state = run(
				[
					{ type: 'ASK', draft },
					{ type: 'RESULT', result: { status: 'error' } },
				],
				state,
			);
		}
		expect(state.status).toBe('unavailable');
		expect(phrasingReducer(state, { type: 'ASK', draft })).toBe(state);
	});

	it('forgets earlier failures after a success', () => {
		const state = run([
			{ type: 'ASK', draft },
			{ type: 'RESULT', result: { status: 'error' } },
			{ type: 'ASK', draft },
			{ type: 'RESULT', result: better },
		]);
		expect(state.failuresInARow).toBe(0);
	});

	it('goes unavailable when the server says so', () => {
		const state = run([
			{ type: 'ASK', draft },
			{ type: 'RESULT', result: { status: 'unavailable' } },
		]);
		expect(state.status).toBe('unavailable');
	});

	it('cancel returns to idle and a late result is ignored', () => {
		const state = run([{ type: 'ASK', draft }, { type: 'CANCEL' }]);
		expect(state.status).toBe('idle');
		expect(phrasingReducer(state, { type: 'RESULT', result: better })).toBe(state);
	});

	it('closing the proposal returns to idle', () => {
		const state = run([
			{ type: 'ASK', draft },
			{ type: 'RESULT', result: better },
			{ type: 'CLOSE_PROPOSAL' },
		]);
		expect(state).toEqual(initialPhrasingState);
	});

	it('editing the text clears a proposal, a wait and the notes', () => {
		const loading = run([{ type: 'ASK', draft }]);
		const proposal = run([{ type: 'RESULT', result: better }], loading);
		const error = run([{ type: 'RESULT', result: { status: 'error' } }], loading);
		for (const state of [loading, proposal, error]) {
			const next = phrasingReducer(state, { type: 'TEXT_EDITED' });
			expect(next.status).toBe('idle');
			expect(next.proposal).toBeNull();
			expect(next.original).toBeNull();
		}
	});

	it('editing the text changes nothing when idle or unavailable', () => {
		expect(phrasingReducer(initialPhrasingState, { type: 'TEXT_EDITED' })).toBe(
			initialPhrasingState,
		);
		const unavailable = run([
			{ type: 'ASK', draft },
			{ type: 'RESULT', result: { status: 'unavailable' } },
		]);
		expect(phrasingReducer(unavailable, { type: 'TEXT_EDITED' })).toBe(unavailable);
	});
});
