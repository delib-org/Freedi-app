import { NEEDS_CLASS_NEED_MAX_CHARS } from '@freedi/shared-types';
import { cleanStudentText } from '../ai/studentText';

const ELLIPSIS = '…';

/** A student's sentence as a need of the class: as written, cut at a word when it is too long for a row. */
export function needTextOf(sentence: string): string {
	const text = cleanStudentText(sentence);
	if (text.length <= NEEDS_CLASS_NEED_MAX_CHARS) return text;
	const head = text.slice(0, NEEDS_CLASS_NEED_MAX_CHARS - ELLIPSIS.length + 1);
	const lastSpace = head.lastIndexOf(' ');

	return `${head.slice(0, lastSpace > 0 ? lastSpace : head.length - 1).trimEnd()}${ELLIPSIS}`;
}
