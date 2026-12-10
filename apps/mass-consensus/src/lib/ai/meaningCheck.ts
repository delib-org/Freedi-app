import OpenAI from 'openai';
import { buildMeaningCheckInput, MEANING_CHECK_SYSTEM, parseMeaningVerdict } from '@freedi/shared-types';
import { logError } from '@/lib/utils/errorHandling';

const CHECK_TIMEOUT_MS = 6_000;
const MAX_OUTPUT_TOKENS = 64;

/** gpt-5.6 calls it `none`; the earlier gpt-5 generation calls it `minimal`. */
function lowestReasoningEffort(model: string): 'none' | 'minimal' {
  return model.startsWith('gpt-5.6') ? 'none' : 'minimal';
}

/**
 * True when the text says nothing a reader can understand. Fails open: with no
 * key, or when the model cannot answer, the text is let through.
 */
export async function isMeaningless(text: string, userId: string): Promise<boolean> {
  if (!process.env.OPENAI_API_KEY) return false;

  try {
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0, timeout: CHECK_TIMEOUT_MS });
    const model = process.env.OPENAI_FAST_MODEL || 'gpt-5.6-luna';
    const completion = await openai.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: MEANING_CHECK_SYSTEM },
        { role: 'user', content: buildMeaningCheckInput(text) },
      ],
      response_format: { type: 'json_object' },
      // Hidden reasoning shares the output budget, so it is off where supported
      ...(model.startsWith('gpt-5')
        ? { max_completion_tokens: MAX_OUTPUT_TOKENS, reasoning_effort: lowestReasoningEffort(model) }
        : { max_tokens: MAX_OUTPUT_TOKENS }),
    });

    return parseMeaningVerdict(completion.choices[0]?.message?.content ?? '');
  } catch (error) {
    logError(error, { operation: 'ai.isMeaningless', userId });

    return false;
  }
}
