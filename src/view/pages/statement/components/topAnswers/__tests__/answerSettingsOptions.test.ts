import { SortType, evaluationType } from '@freedi/shared-types';
import { CONCEPT_ICONS } from '@/view/components/icons/conceptIcons';
import { BALLOT_ICONS, ORDER_OPTIONS, getScaleId } from '../answerSettingsOptions';
import { getOrderHelpKey } from '../OrderGroup';

jest.mock('../ManualOrderModal', () => ({ __esModule: true, default: () => null }));

describe('getScaleId', () => {
	it('defaults to agree/disagree on a question with no scale stored', () => {
		expect(getScaleId(undefined, undefined)).toBe('agree-disagree');
	});

	it('separates the two range face sets by ratingMode', () => {
		expect(getScaleId(evaluationType.range, 'reactions')).toBe('reactions');
		expect(getScaleId(evaluationType.range, 'agree-disagree')).toBe('agree-disagree');
	});

	it('ignores ratingMode on the other scales', () => {
		expect(getScaleId(evaluationType.likeDislike, 'reactions')).toBe('like-dislike');
		expect(getScaleId(evaluationType.singleLike, undefined)).toBe('single-like');
		expect(getScaleId(evaluationType.communityVoice, undefined)).toBe('community-voice');
	});
});

describe('getOrderHelpKey', () => {
	it('warns that another order deletes a Host’s order, even while voting', () => {
		expect(getOrderHelpKey('manual', false)).toBe('answerSettings.orderWillDelete');
		expect(getOrderHelpKey('manual', true)).toBe('answerSettings.orderWillDelete');
	});

	it('says the ballot ignores the order while voting', () => {
		expect(getOrderHelpKey(SortType.random, true)).toBe('answerSettings.orderNotInVote');
	});

	it('otherwise says what the order does', () => {
		expect(getOrderHelpKey(SortType.newest, false)).toBe(
			'Sets the order everyone sees this question’s answers in.',
		);
	});
});

describe('one icon per concept', () => {
	it('uses the top-answers icon for the "only the top answers" ballot', () => {
		expect(BALLOT_ICONS.top).toBe(CONCEPT_ICONS.topAnswers);
	});

	it('uses a clock for newest first, never the sparkles that mark AI work', () => {
		const newest = ORDER_OPTIONS.find((option) => option.value === SortType.newest);
		expect(newest?.icon).toBe(CONCEPT_ICONS.newest);
	});

	it('gives every order its own glyph', () => {
		const icons = ORDER_OPTIONS.map((option) => option.icon);
		expect(new Set(icons).size).toBe(icons.length);
	});
});
