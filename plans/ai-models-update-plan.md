# Updating the AI models: implementation plan

Status: step 0 done, the rest not started. Written 2026-12-19 against `main` c4b03c4a8.

**Decision (Tal, 2026-12-19): stay with OpenAI for now.** Gemini and Claude are recorded under "Later" only.

## Goal

Move every text job from the GPT-5.6 generation to GPT-6, at about half the list price, without losing accuracy in Hebrew or in telling opposite stances apart.

| Tier | Now | Target | Price per 1M, in / out |
|---|---|---|---|
| Fast | `gpt-5.6-luna` | `gpt-6-luna` | $0.20 / $1.20 → $0.10 / $0.50 |
| Heavy | `gpt-5.6-terra` | `gpt-6.1-terra` | $2 / $12 → $1 / $5 |
| Embeddings, new Hebrew questions | `text-embedding-3-small` | `text-embedding-3-large` at 1536 | $0.02 → $0.13 |
| Cover image | `gpt-image-1-mini` (shut down) | `gpt-image-2.6-flare` | about $0.015 → $0.034 an image |
| Image safety check | `omni-moderation-latest` | no change | free |

OpenAI's deprecations page lists no shutdown date for the GPT-5.6 models, so there is no deadline. Accuracy decides the pace.

## Steps

### 0. Cover image. Done, deployed to `wizcol-app` on 2026-12-19
- `gpt-image-1-mini` now answers "does not exist". `COVER_IMAGE` in `functions/src/agora/libraryCover.ts` uses `gpt-image-2.6-flare`.
- A real call with the same size, quality and format worked: 8 s, 1,132 output tokens.
- `env/.env.prod` does not set `AGORA_COVER_IMAGE_MODEL`, so the new default applies.
- Still to check: one cover made by a signed-in teacher in the live app.

### 1. Make the code accept GPT-6. No behaviour change
Setting an environment variable to a GPT-6 model today breaks these places:

| File | Problem |
|---|---|
| `functions/src/config/openai-chat.ts` `reasoningEffortParam` | Sends `minimal` to anything that is not `gpt-5.6`. GPT-6 Luna and Terra list `none`, not `minimal`. |
| `apps/mass-consensus/src/lib/ai/meaningCheck.ts` | Same, and only recognises `gpt-5`. It fails open, so nonsense would pass silently. |
| MC routes `feedback`, `rewrite-comment`, `suggest-solutions` | Only recognise `gpt-5`, so GPT-6 would get the old `max_tokens`. |
| `apps/sign/src/lib/ai/versionGenerator.ts` `callOpenAI` | Same. |

- Put one pure helper for model parameters in `@freedi/shared-types` and use it in all of them, with tests for `gpt-4o-mini`, `gpt-5-mini`, `gpt-5.6-*` and `gpt-6*`.
- Confirm with one real call per target model that Chat Completions, JSON mode and `reasoning_effort: none` work. The docs do not state this outright for `gpt-6.1-terra`.
- Correct the old `gpt-4o` defaults in `env/.env.example` and `functions/.env.example`, and remove the unused `AI_MODEL_NAME`.

### 2. Log tokens per job
Nothing records usage today, so real spend is unknown.
- Add a required `operation` label to `callLLM` / `callLLMChat`, and log model, operation, and input, cached, output and reasoning tokens. Never log prompt text: it can hold student or participant writing.
- Do the same for MC, Sign and embeddings.
- Deploy with the current models and collect about a week as the baseline.

### 3. Benchmark GPT-6 against today's models
Run the current model again at the same time. Do not compare with old scores.

| Job | Test | Pass |
|---|---|---|
| Claim matching | `scientific-research/20206-07-16-Claim-regestry/benchmark`, 150 stance triplets, raw and enriched | No significant drop, and no rise in false attach |
| Same-idea judge and synthesis | `scientific-research/2026-08-18-live-synth-accuracy`, English and Hebrew, 3 seeds each | Synthesis F1 not lower, no new false merges |
| Moderation and meaning check | New set: about 100 labelled Hebrew, Arabic and English texts | No more misses, no more good texts blocked |
| Class grading and helper | New set: about 50 anonymised answers graded by a teacher | Agreement with the teacher not lower |
| Heavy writing (Studio, agreements, Sign, Odyssey) | 20 real Hebrew inputs, old and new side by side, blind | Tal prefers the new one or sees no difference |

- The warning behind these tests: the last upgrade (`gpt-4o-mini` → `gpt-5.6-luna`) dropped enriched claim matching from 92% to about 80%, and a prompt fix only brought it back to about 83%.
- If a fast job fails with reasoning off, retry with `low` before rejecting the model. If it still fails, that job stays on GPT-5.6.
- The benchmark runs spend money on the OpenAI key. Estimate from a 10-item run and tell Tal before the full run.

### 4. Switch one group at a time
Each group is its own commit and deploy, followed by a few days of watching errors and tokens.

1. **Low risk:** cluster naming, briefs, paraphrases, label translation, MC suggestions and rewrites.
2. **Heavy writing:** Studio, agreements, document reports, Sign, Odyssey.
3. **Class and moderation:** grading, helper, moderation, meaning check. Not during a live event or a school day.
4. **Last:** same-idea judge, claim matching, themes.

Many jobs share `WORKER_MODEL` / `GEMINI_MODEL`, so one default change would switch them all at once. Before group 1, give each group its own named constant, falling back to the shared one.

Watch for:
- **Judge cache:** `JUDGE_MODEL_ID` follows the model, so stored verdicts are judged again once. Expect a short rise in calls.
- **Theme caches:** taxonomy and normalization are keyed by prompt version, not by model. Bump `PROMPT_VERSION_TAXONOMY` and `PROMPT_VERSION_NORMALIZE`, or old answers stay in use.
- **Briefs feed the embeddings.** If `gpt-6-luna` writes them differently, similarity scores move. Check briefs with the live-synthesis test before switching them, even though they are in group 1.

**Rollback:** set the group's environment variable back to the GPT-5.6 model and redeploy.

### 5. Hebrew embeddings
In our own test the true paraphrase was the nearest match 56/100 times in Hebrew with `3-small`, and 88/100 with `3-large`. This step does not depend on steps 3 and 4.
- Pin `text-embedding-3-large` on new questions written in Hebrew, through the existing `statementSettings.synthesis.embeddingModel`. Its similarity thresholds already exist (`LARGE_MODEL_BANDS`).
- Existing questions move one at a time with `fn_reEmbedQuestion`, never by changing the global default: vectors from the two models cannot be compared.
- Arabic has not been measured. Test it before including it.

### 6. Clean up
- Change the code defaults to GPT-6 and remove overrides that are no longer needed.
- Rename the `config/gemini.ts` layer and `GEMINI_MODEL`: they have called OpenAI for a long time, and the names mislead.
- Remove the dead Gemini and Claude paths in Sign's `versionGenerator.ts`, or update them if "Later" goes ahead.
- Compare the token logs with the step 2 baseline and write the real saving here.

## Order
Steps 1 and 2 first, in one branch. Then 3, then 4, then 6. Step 5 can run beside them.

## Decisions for Tal
1. Who labels the moderation set and grades the Class set in step 3?
2. Should step 5 apply to every new Hebrew question, or only to questions with synthesis turned on?

## Later, not in this plan
- `gemini-helium` ($1.50 / $7.50) for heavy writing. It scores above `gpt-6.1-terra` on Artificial Analysis (55 against 47, each at top effort). Needs a new paid Google key; never the free tier, whose content Google uses to improve its products.
- `claude-haiku-5-5` ($0.10 / $0.50) for fast jobs. Higher general score than `gpt-6-luna`, but it may use more tokens in Hebrew.

No published Hebrew score was found for any of these models. Prices were read on 2026-12-19 from [OpenAI pricing](https://developers.openai.com/api/docs/pricing), [OpenAI shutdowns](https://developers.openai.com/api/docs/deprecations), [Gemini pricing](https://aistudio.google.com/docs/pricing), [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing) and [Artificial Analysis](https://artificialanalysis.ai/leaderboards/models). Check them again before step 4.
