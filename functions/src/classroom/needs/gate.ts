import { NEEDS_REFUSAL } from '@freedi/shared-types';
import type { ClassNeedsRefused } from '@freedi/shared-types';
import type { LanguageVerdict } from '../../fn_profanityChecker';
import { checkText } from './ai/textGate';
import type { GateVerdict, TextGate } from './ai/textGate';
import type { GateKind } from './ai/textGatePrompt';
import { verdictOf } from './language';
import type { LanguageCheck } from './language';

/** Two checks of one text, asked together: the platform's language check, and the game's gate. */

export interface Checks {
	language: LanguageCheck;
	/** Games with the teacher's check only; older games play as they did. */
	gate?: TextGate;
}

export interface Checked {
	language: LanguageVerdict;
	gate: GateVerdict;
}

const PASSED: GateVerdict = { state: 'ok', words: [], suggestion: '' };

export const defaultGate: TextGate = (input, deadlineMs) => checkText(input, deadlineMs);

export async function checkBoth(
	{ language, gate }: Checks,
	input: { kind: GateKind; question: string; text: string },
	deadlineMs: number,
): Promise<Checked> {
	const [languageVerdict, gateVerdict] = await Promise.all([
		verdictOf(language, input.text, deadlineMs),
		gate ? gate(input, deadlineMs) : PASSED,
	]);

	return { language: languageVerdict, gate: gateVerdict };
}

export const isOffensive = ({ language, gate }: Checked): boolean =>
	language === 'offensive' || gate.state === 'offensive';

/** What nobody but its writer may see, with the words to mark; null when the text may go on. */
export function blockedBy(checked: Checked): ClassNeedsRefused | null {
	const { words } = checked.gate;
	const marked = words.length > 0 ? { words } : {};
	if (isOffensive(checked)) return { ok: false, reason: NEEDS_REFUSAL.language, ...marked };

	return checked.gate.state === 'joke'
		? { ok: false, reason: NEEDS_REFUSAL.joke, ...marked }
		: null;
}
