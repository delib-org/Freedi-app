import { DeadlineError, withDeadline } from '../deadline';
import { cleanStudentText, comparableText, countWords, hashableText } from '../studentText';

describe('studentText', () => {
	it('puts the text on one line and removes invisible characters', () => {
		expect(cleanStudentText('  שלום\n\tעולם\u202E \u200B! ')).toBe('שלום עולם !');
	});

	it('compares without points, case and edge punctuation', () => {
		expect(comparableText('"שָׁלוֹם!!"')).toBe(comparableText('שלום'));
		expect(comparableText('?!')).toBe('');
	});

	it('hashes without final punctuation but keeps the inner one', () => {
		expect(hashableText('כן, אולי...')).toBe('כן, אולי');
	});

	it('counts a maqaf pair as one word and an empty text as none', () => {
		expect(countWords('בית־ספר גדול')).toBe(2);
		expect(countWords('  ')).toBe(0);
	});
});

describe('withDeadline', () => {
	it('returns an answer that is on time and passes its error on', async () => {
		await expect(withDeadline(Promise.resolve(1), 50)).resolves.toBe(1);
		await expect(withDeadline(Promise.reject(new Error('down')), 50)).rejects.toThrow('down');
	});

	it('gives up on a late answer', async () => {
		await expect(withDeadline(new Promise(() => undefined), 5)).rejects.toBeInstanceOf(
			DeadlineError,
		);
	});
});
