import type { AskModel, ModelPrompt, PipelineDeps } from '../types';

/** Shared fakes of the impact-estimate tests: a scripted model and a language check. */

export const PACK = 'cost-of-living';
export const QUESTION = 'איך מורידים את יוקר המחיה?';
export const NOW = 3_000_000;

export function classifyAnswer(
	cardId: string | null,
	restatement = 'לקנות מוצרים לא ממותגים.',
): string {
	return JSON.stringify({ cardId, restatement });
}

export function hypothesisAnswer(overrides: Record<string, unknown> = {}): string {
	return JSON.stringify({
		linePersonal: 'סל הקניות מוזל מעט למשפחה.',
		lineCollective: 'המדינה מוותרת על הכנסות ממסים.',
		stateOnly: true,
		personal: ['מחיר המזון בקופה יורד מעט.'],
		collective: ['למדינה נכנס פחות כסף ממסים.', 'חלק מההנחה נשאר אצל הרשתות.'],
		whoPays: [{ who: 'תקציב המדינה', text: 'פחות הכנסות ממסים' }],
		reasoning: 'כשהמס יורד, המחיר בקופה יכול לרדת. לא כל ההנחה מגיעה לקונים.',
		mainAssumption: 'ההנחה המרכזית: הרשתות מעבירות את רוב ההנחה לקונים.',
		gaps: ['מה המדינה תקצץ כדי לממן זאת'],
		disputed: false,
		evidence: [],
		...overrides,
	});
}

export interface ScriptedModel {
	ask: AskModel;
	prompts: ModelPrompt[];
}

/** Answers per tier, in order; the last answer of a tier repeats. A function answer may throw or hang. */
export function scriptedModel(script: {
	fast?: Array<string | (() => Promise<string>)>;
	heavy?: Array<string | (() => Promise<string>)>;
}): ScriptedModel {
	const prompts: ModelPrompt[] = [];
	const asked = { fast: 0, heavy: 0 };
	const ask: AskModel = async (prompt) => {
		prompts.push(prompt);
		const answers = script[prompt.tier] ?? [];
		const answer = answers[Math.min(asked[prompt.tier]++, answers.length - 1)];
		if (answer === undefined) throw new Error(`No ${prompt.tier} answer scripted`);

		return typeof answer === 'string' ? answer : answer();
	};

	return { ask, prompts };
}

export function depsOf(model: ScriptedModel, extra: Partial<PipelineDeps> = {}): PipelineDeps {
	return { ask: model.ask, detect: async () => 'clean', now: () => NOW, ...extra };
}

export function never(): Promise<string> {
	return new Promise(() => undefined);
}
