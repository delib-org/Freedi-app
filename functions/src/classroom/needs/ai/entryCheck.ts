import { PROPOSAL_ENTRY } from '@freedi/shared-types';
import { callLLM, type ReasoningEffort } from '../../../config/openai-chat';
import { LLM_MODEL_FAST } from '../../../config/gemini';
import { logError } from '../../../utils/errorHandling';
import { DeadlineError, withDeadline } from './deadline';
import { buildEntryUserPrompt, ENTRY_PROMPT_VERSION, ENTRY_SYSTEM_PROMPT } from './entryPrompt';
import { cleanStudentText } from './studentText';

/**
 * The entry check: is there at least one concrete step in a group's text? Reads and writes no
 * database. A check that fails or is late answers `unchecked`: the text goes in and the teacher
 * is asked to look. A failure must never stop a class nor send a group's text back.
 */

/** One deadline per attempt: the first try, then one retry. */
export const ENTRY_ATTEMPT_DEADLINES_MS: readonly number[] = [6_000, 4_000];
const ENTRY_MAX_OUTPUT_TOKENS = 50;
const OPERATION = 'classroom.needs.entryCheck';

export interface EntrySettings {
	model: string;
	effort: ReasoningEffort;
}

export const DEFAULT_ENTRY_SETTINGS: EntrySettings = { model: LLM_MODEL_FAST, effort: 'none' };

export interface EntryDeps {
	callModel: typeof callLLM;
}

export type EntryState = (typeof PROPOSAL_ENTRY)[keyof typeof PROPOSAL_ENTRY];

/** `{"step": boolean}` and no other key; anything else is no answer. */
export function parseEntryAnswer(answer: string): boolean | null {
	let json: unknown;
	try {
		json = JSON.parse(answer);
	} catch {
		return null;
	}
	if (typeof json !== 'object' || json === null || Array.isArray(json)) return null;
	const entries = Object.entries(json);
	const [first] = entries;

	return entries.length === 1 && first[0] === 'step' && typeof first[1] === 'boolean'
		? first[1]
		: null;
}

export async function checkEntry(
	input: { question: string; text: string },
	settings: EntrySettings = DEFAULT_ENTRY_SETTINGS,
	deps: EntryDeps = { callModel: callLLM },
): Promise<EntryState> {
	const user = buildEntryUserPrompt(cleanStudentText(input.question), cleanStudentText(input.text));
	for (const deadlineMs of ENTRY_ATTEMPT_DEADLINES_MS) {
		try {
			const answer = await withDeadline(
				deps.callModel({
					model: settings.model,
					reasoningEffort: settings.effort,
					system: ENTRY_SYSTEM_PROMPT,
					user,
					maxTokens: ENTRY_MAX_OUTPUT_TOKENS,
					jsonMode: true,
				}),
				deadlineMs,
			);
			const hasStep = parseEntryAnswer(answer);
			if (hasStep !== null) return hasStep ? PROPOSAL_ENTRY.ok : PROPOSAL_ENTRY.returned;
		} catch (error) {
			logError(error, {
				operation: OPERATION,
				metadata: {
					...settings,
					deadlineMs,
					promptVersion: ENTRY_PROMPT_VERSION,
					late: error instanceof DeadlineError,
				},
			});
		}
	}

	return PROPOSAL_ENTRY.unchecked;
}
