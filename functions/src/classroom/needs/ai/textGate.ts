import { NEEDS_RAW_NEED_MAX_CHARS } from '@freedi/shared-types';
import { callLLM } from '../../../config/openai-chat';
import { LLM_MODEL_FAST } from '../../../config/gemini';
import { logError } from '../../../utils/errorHandling';
import { withDeadline } from './deadline';
import { cleanStudentText } from './studentText';
import { TEXT_GATE_PROMPT_VERSION, buildTextGatePrompt } from './textGatePrompt';
import type { GateKind } from './textGatePrompt';

/**
 * The AI at the door: no joke and no bad language reaches a classmate or the class's screen, and
 * a need is a need. Reads and writes no database. It never throws: no answer is `unchecked`, and
 * the caller decides what that means.
 */

export type GateState = 'ok' | 'offensive' | 'joke' | 'solution' | 'unclear' | 'unchecked';

export interface GateVerdict {
	state: GateState;
	/** Pieces of the text itself, to mark for the one who wrote it. */
	words: string[];
	/** A need the student may take; empty when the model had none. */
	suggestion: string;
}

export type TextGate = (
	input: { kind: GateKind; question: string; text: string },
	deadlineMs: number,
) => Promise<GateVerdict>;

const MAX_WORDS = 5;
const MAX_OUTPUT_TOKENS = 300;
const COMMON_STATES: readonly string[] = ['ok', 'offensive', 'joke'];
const NEED_STATES: readonly string[] = [...COMMON_STATES, 'solution', 'unclear'];

const nothing = (state: GateState): GateVerdict => ({ state, words: [], suggestion: '' });

const strings = (value: unknown): string[] =>
	Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : [];

const SCRIPTS = [
	{ letters: /\p{Script=Hebrew}/gu, language: 'Hebrew' },
	{ letters: /\p{Script=Arabic}/gu, language: 'the language of the text (Arabic letters)' },
	{ letters: /\p{Script=Latin}/gu, language: 'the language of the text (Latin letters)' },
	{ letters: /\p{Script=Cyrillic}/gu, language: 'the language of the text (Cyrillic letters)' },
];

/** Which letters most of a text is written in; -1 without letters. */
function scriptOf(text: string): number {
	const counts = SCRIPTS.map(({ letters }) => text.match(letters)?.length ?? 0);
	const most = Math.max(...counts);

	return most === 0 ? -1 : counts.indexOf(most);
}

/** The verdict, or null when the answer is none. Only words that stand in the text are kept. */
export function parseGateAnswer(answer: string, kind: GateKind, text: string): GateVerdict | null {
	let json: unknown;
	try {
		json = JSON.parse(answer);
	} catch {
		return null;
	}
	if (typeof json !== 'object' || json === null) return null;
	const { state, words, suggestion } = json as Record<string, unknown>;
	const states = kind === 'need' ? NEED_STATES : COMMON_STATES;
	if (typeof state !== 'string' || !states.includes(state)) return null;
	const verdict = nothing(state as GateState);
	if (state === 'offensive' || state === 'joke') {
		verdict.words = strings(words)
			.map((word) => word.trim())
			.filter((word) => word !== '' && text.includes(word))
			.slice(0, MAX_WORDS);
	}
	if (state === 'solution' || state === 'unclear') {
		const need = typeof suggestion === 'string' ? cleanStudentText(suggestion).trim() : '';
		// Too long to send, or not in the student's own letters: no suggestion is better.
		const isUsable =
			[...need].length <= NEEDS_RAW_NEED_MAX_CHARS && scriptOf(need) === scriptOf(text);
		verdict.suggestion = isUsable ? need : '';
	}

	return verdict;
}

export async function checkText(
	{ kind, question, text }: { kind: GateKind; question: string; text: string },
	deadlineMs: number,
	callModel: typeof callLLM = callLLM,
): Promise<GateVerdict> {
	try {
		const answer = await withDeadline(
			callModel({
				model: LLM_MODEL_FAST,
				reasoningEffort: 'none',
				system: buildTextGatePrompt(kind),
				user: JSON.stringify({
					question: cleanStudentText(question),
					text: cleanStudentText(text),
					suggestIn: SCRIPTS[scriptOf(text)]?.language,
				}),
				maxTokens: MAX_OUTPUT_TOKENS,
				jsonMode: true,
			}),
			deadlineMs,
		);
		const verdict = parseGateAnswer(answer, kind, text);
		if (verdict) return verdict;
		throw new Error('The text gate gave no verdict');
	} catch (error) {
		logError(error, {
			operation: 'classroom.needs.textGate',
			metadata: { kind, promptVersion: TEXT_GATE_PROMPT_VERSION, deadlineMs },
		});

		return nothing('unchecked');
	}
}
