# Text generation

Web sends prompts and model choices to the authenticated Nest API. FastAPI
owns provider calls, fallback and OpenTelemetry provider spans. The same provider
catalog serves generation, prompt enhancement, chat, summaries and résumé
tailoring. Scraper extraction has a separate [bounded JSON workflow](jobs-scraper.md).

| Selected model                                                  | First provider                                         | Next provider                                                                   | Backup model |
| --------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------- | ------------ |
| GPT-OSS 120B (default)                                          | Groq                                                   | [Workers AI](https://developers.cloudflare.com/workers-ai/models/gpt-oss-120b/) | GPT-OSS 20B  |
| GPT-OSS 20B                                                     | Groq                                                   | Workers AI                                                                      | GPT-OSS 120B |
| [Gemma 4 31B](https://openrouter.ai/google/gemma-4-31b-it:free) | OpenRouter                                             | —                                                                               | Gemma 4 26B  |
| Gemma 4 26B                                                     | OpenRouter                                             | Workers AI                                                                      | Gemma 4 31B  |
| Qwen 3.8 27B                                                    | [Groq (preview)](https://console.groq.com/docs/models) | Workers AI                                                                      | GPT-OSS 20B  |
| [Z.ai GLM 5.3](https://openrouter.ai/z-ai/glm-5.3:free)         | OpenRouter                                             | —                                                                               | GPT-OSS 120B |

FastAPI tries the selected model's providers in order, then the backup model's
providers once. This can send the prompt to a different provider. Missing keys,
unlisted models and exhausted quotas skip inference. Generation splits a
240-second budget across at most four attempts. If all attempts fail, the
first rate limit takes precedence over other errors.

OpenRouter uses only `:free` IDs. GLM uses low reasoning effort. GPT-OSS
on Workers AI allows up to 4,096 generated tokens for reasoning and the answer. The default
and its backup require Groq or Workers AI. With only an OpenRouter key, select
a Gemma model or GLM. A fallback leaves the picker selection unchanged.
Generation returns the actual model and provider. Chat stores the actual
model with the assistant reply.

FastAPI maps incoming `north-mini-code` requests to `glm-5.3` because
[OpenRouter stopped serving North Mini Code](https://openrouter.ai/cohere/north-mini-code:free).
The app maps legacy Gemini Flash IDs to GPT-OSS 20B. Existing chat history
stays unchanged.

## Availability and quota

On first use per provider, FastAPI checks its [Groq](https://console.groq.com/docs/api-reference#models),
[OpenRouter](https://openrouter.ai/docs/api/api-reference/models/get-models) or
[Workers AI](https://developers.cloudflare.com/api/ai/models/methods/list/) catalog.
It caches the result for an hour and logs `model.unlisted` for missing IDs.
If metadata is unavailable, inference continues and the next catalog check
can run after five minutes. Health probes never contact providers.

- [Groq](https://console.groq.com/docs/rate-limits) reports remaining requests
  and tokens in response headers. Empty counters pause that model until reset.
- [OpenRouter](https://openrouter.ai/docs/api_reference/limits) shares the
  daily free counter across models. FastAPI reads it at most once a minute
  and reserves one request before each attempt when the counter is available.
- [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/)
  shares its daily allocation with job extraction. FastAPI estimates neurons
  from reported tokens for known models. A [3036 response](https://developers.cloudflare.com/workers-ai/platform/errors/)
  pauses all Workers AI calls until midnight UTC. Temporary capacity errors
  pause only the affected model.

Look for `quota.remaining`, `quota.limited` and `quota.unknown` in AI logs.
These counters and cooldowns live in one process. They reset on restart and
can miss concurrent requests or other apps' usage. They cannot guarantee a
zero bill. Keep free plans enabled and check account dashboards for actual usage.

## Where to change a model

1. Update [schemas](../../apps/ai/app/modules/text_generation/schemas.py),
   [provider order and backup](../../apps/ai/app/lib/llm/models.py) and any
   [Workers AI rates](../../apps/ai/app/lib/llm/quota.py). Keep provider-specific
   HTTP and response logic in [providers.py](../../apps/ai/app/lib/llm/providers.py).
2. Update [Web IDs](../../apps/web/src/features/text-generation/models/ids.ts),
   [model picker data](../../apps/web/src/features/text-generation/models/catalog.ts)
   and [icons](../../apps/web/src/features/text-generation/components/model-icon.tsx).
3. Confirm the model is usable on the intended account and review its quota
   before enabling it. Keep keys in [AI settings](../../apps/ai/README.md).

The [API module](../../apps/api/src/modules/text-generation) validates the
session and request. The [shared client](../../apps/api/src/shared/clients/ai/ai-client.ts)
handles service authentication, readiness and transport. The
[AI module](../../apps/ai/app/modules/text_generation) constructs prompts and
maps errors. Only the API contacts the private AI service.
