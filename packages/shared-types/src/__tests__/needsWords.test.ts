import {
	HEBREW_MAQAF,
	NEEDS_PROPOSAL_MAX_CHARS,
	NEEDS_PROPOSAL_MAX_WORDS,
	checkProposalText,
	checkRawNeedText,
	countWords,
	flattenWhitespace,
	normalizeForHash,
} from '../models/classroom/needs';
import { CLASS_PROPOSAL_MAX_LENGTH } from '../models/classroom/classroomModel';

const words = (n: number): string => Array.from({ length: n }, (_, i) => `מילה${i}`).join(' ');

describe('needs words', () => {
	it('keeps the other game limit untouched', () => {
		expect(CLASS_PROPOSAL_MAX_LENGTH).toBe(280);
		expect(NEEDS_PROPOSAL_MAX_WORDS).toBe(45);
		expect(NEEDS_PROPOSAL_MAX_CHARS).toBeGreaterThan(CLASS_PROPOSAL_MAX_LENGTH);
	});

	describe('countWords', () => {
		it.each([
			['', 0],
			['   ', 0],
			['שלום', 1],
			['  שלום   עולם  ', 2],
			['שלום\nעולם\tיפה', 3],
			['- — …', 0],
			['שלום - עולם', 2],
			['3 ילדים', 2],
		])('%j counts %i', (text, expected) => {
			expect(countWords(text)).toBe(expected);
		});

		it('counts a maqaf-joined pair as one word', () => {
			expect(countWords(`בית${HEBREW_MAQAF}ספר`)).toBe(1);
			expect(countWords(`הולכים לבית${HEBREW_MAQAF}ספר מחר`)).toBe(3);
		});

		it('counts a hyphen-joined pair as one word too (no whitespace, no split)', () => {
			expect(countWords('שבע-עשרה')).toBe(1);
		});
	});

	describe('checkProposalText', () => {
		it('accepts exactly 45 words and refuses 46', () => {
			expect(checkProposalText(words(45))).toMatchObject({ ok: true, words: 45 });
			expect(checkProposalText(words(46))).toMatchObject({
				ok: false,
				problem: 'too-many-words',
				words: 46,
			});
		});

		it('counts maqaf pairs toward the limit as one: 45 pairs pass', () => {
			const pairs = Array.from({ length: 45 }, (_, i) => `א${HEBREW_MAQAF}ב${i}`).join(' ');
			expect(checkProposalText(pairs)).toMatchObject({ ok: true, words: 45 });
		});

		it('uses the plan word limit when given', () => {
			expect(checkProposalText(words(10), 9)).toMatchObject({
				ok: false,
				problem: 'too-many-words',
			});
			expect(checkProposalText(words(10), 10)).toMatchObject({ ok: true });
		});

		it('has a hard character cap apart from the word limit', () => {
			const long = 'א'.repeat(NEEDS_PROPOSAL_MAX_CHARS + 1);
			expect(checkProposalText(long)).toMatchObject({
				ok: false,
				problem: 'too-many-chars',
				words: 1,
			});
			expect(checkProposalText('א'.repeat(NEEDS_PROPOSAL_MAX_CHARS))).toMatchObject({ ok: true });
		});

		it('is not cut at 280 characters', () => {
			const text = Array.from({ length: 45 }, () => 'אבגדהו').join(' ');
			expect(text.length).toBeGreaterThan(CLASS_PROPOSAL_MAX_LENGTH);
			expect(checkProposalText(text).ok).toBe(true);
		});

		it('flattens whitespace and refuses empty or non-string input', () => {
			expect(checkProposalText(' אנחנו \n נעשה ')).toEqual({
				ok: true,
				text: 'אנחנו נעשה',
				words: 2,
			});
			expect(checkProposalText('  ')).toMatchObject({ ok: false, problem: 'empty' });
			expect(checkProposalText(undefined)).toMatchObject({ ok: false, problem: 'empty' });
			expect(checkProposalText(42)).toMatchObject({ ok: false, problem: 'empty' });
		});
	});

	describe('checkRawNeedText', () => {
		it('caps one sentence at 200 characters', () => {
			expect(checkRawNeedText('א'.repeat(200)).ok).toBe(true);
			expect(checkRawNeedText('א'.repeat(201))).toMatchObject({
				ok: false,
				problem: 'too-many-chars',
			});
			expect(checkRawNeedText('')).toMatchObject({ ok: false, problem: 'empty' });
		});
	});

	describe('normalizeForHash', () => {
		it('ignores spacing, final punctuation and composed forms', () => {
			expect(normalizeForHash('  אנחנו   נבנה גן. ')).toBe('אנחנו נבנה גן');
			expect(normalizeForHash('אנחנו נבנה גן!!!')).toBe(normalizeForHash('אנחנו נבנה גן'));
			expect(normalizeForHash('e\u0301')).toBe('\u00e9');
		});

		it('keeps punctuation inside the text', () => {
			expect(normalizeForHash('א, ב')).toBe('א, ב');
		});
	});

	it('flattenWhitespace joins lines', () => {
		expect(flattenWhitespace('א\n\nב')).toBe('א ב');
	});
});
