import { TAXONOMY_MODEL, WORKER_MODEL, callLLM } from '../config/openai-chat';
import type { AskModel } from './types';

/**
 * The pipeline's model, through the one OpenAI adapter the functions share.
 * Fast tier for classification, heavy tier for writing a hypothesis. The
 * adapter's own retries are off: `runModelStep` retries once, under its time limit.
 */
export const askOpenAiModel: AskModel = (prompt) =>
	callLLM({
		model: prompt.tier === 'fast' ? WORKER_MODEL : TAXONOMY_MODEL,
		system: prompt.system,
		user: prompt.user,
		maxTokens: prompt.maxTokens,
		jsonMode: true,
		reasoningEffort: prompt.tier === 'fast' ? 'none' : 'low',
		maxAttempts: 1,
	});
