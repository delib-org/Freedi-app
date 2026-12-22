import type { LanguageVerdict } from '../../fn_profanityChecker';
import { logError } from '../../utils/errorHandling';
import { withDeadline } from './ai/deadline';

/** The language check of what students write, within a time a class can wait. */

export const LANGUAGE_DEADLINE_MS = 5_000;

export type LanguageCheck = (text: string) => Promise<LanguageVerdict>;

/** No answer in time is `unchecked`: the teacher is asked to look, and nobody is accused. */
export async function verdictOf(
	check: LanguageCheck,
	text: string,
	deadlineMs: number,
): Promise<LanguageVerdict> {
	try {
		return await withDeadline(check(text), deadlineMs);
	} catch (error) {
		logError(error, { operation: 'classroom.needs.language' });

		return 'unchecked';
	}
}
