import Anthropic from '@anthropic-ai/sdk';

// Free AI models, one after another: when one is down, slow, rate-limited or out of free use, the next one answers.
// A provider is used only when its key is set in .env, so with no keys the hostel search simply uses its own word rules.
// All of them speak the same OpenAI-style chat API. One that fails is skipped for 3 minutes.
// AI_PROVIDERS sets the order (default: groq,gemini,cerebras,openrouter,anthropic); each has <NAME>_API_KEY, and optional <NAME>_MODEL and <NAME>_BASE_URL.
// "anthropic" is Claude: paid (very little per search), last in line, so it only answers when every free one has failed.
// Models checked against each provider's list in December 2026 (the older ones were withdrawn and answered 404).
// "extra" is sent with the question: models that think first get a short think and room to answer.
const THINK_LOW = { reasoning: { effort: 'low', exclude: true }, max_tokens: 400 };
const KNOWN = {
  groq: { base: 'https://api.groq.com/openai/v1', model: 'qwen/qwen3.8-27b' },
  gemini: { base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.5-flash-lite' },
  cerebras: { base: 'https://api.cerebras.ai/v1', model: 'llama3.1-8b' },
  openrouter: { base: 'https://openrouter.ai/api/v1', model: '~z-ai/glm-latest:free', extra: THINK_LOW },
  anthropic: { claude: true, model: 'claude-haiku-5-5' },
};
const REST_MS = 3 * 60 * 1000;
const restUntil = new Map(); // provider name → time it may be tried again

const providers = () =>
  String(process.env.AI_PROVIDERS || 'groq,gemini,cerebras,openrouter,anthropic')
    .split(',')
    .map((n) => n.trim().toLowerCase())
    .filter(Boolean)
    .map((name) => {
      const up = name.toUpperCase();
      const k = KNOWN[name] || {};
      return {
        name,
        claude: !!k.claude,
        key: process.env[up + '_API_KEY'],
        base: (process.env[up + '_BASE_URL'] || k.base || '').replace(/\/$/, ''),
        model: process.env[up + '_MODEL'] || k.model,
        extra: process.env[up + '_MODEL'] ? {} : k.extra || {}, // a model set by hand gets no extras
      };
    })
    .filter((p) => p.key && (p.base || p.claude) && p.model);

// Claude through Anthropic's own package; made once, only when its key is set. No retries of its own: the chain decides.
let claudeClient = null;
const claudeOf = (p) => (claudeClient ||= new Anthropic({ apiKey: p.key, timeout: 8000, maxRetries: 0 }));
async function askClaude(p, system, user, maxTokens, timeoutMs) {
  try {
    const m = await claudeOf(p).messages.create(
      {
        model: p.model,
        max_tokens: Math.max(300, maxTokens),
        output_config: { effort: 'low' }, // a short rewrite: little thinking needed
        system,
        messages: [{ role: 'user', content: user }],
      },
      { timeout: timeoutMs },
    );
    if (m.stop_reason === 'refusal') throw new Error('declined');
    const text = m.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('')
      .trim();
    if (!text) throw new Error('empty answer');
    return text;
  } catch (e) {
    // the package's own error kinds, most specific first; the key is never in these messages
    if (e instanceof Anthropic.RateLimitError) throw new Error('rate limited', { cause: e });
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw Object.assign(new Error('too slow', { cause: e }), { name: 'TimeoutError' });
    if (e instanceof Anthropic.APIConnectionError) throw new Error('no connection', { cause: e });
    if (e instanceof Anthropic.APIError) throw new Error('status ' + e.status, { cause: e });
    throw e;
  }
}

export const aiReady = () => providers().length > 0;

// ask the providers in turn; the first good answer wins. null when none is set up or none answered in time.
export async function aiChat(system, user, { maxTokens = 60, timeoutMs = 8000, totalMs = 15000 } = {}) {
  const end = Date.now() + totalMs;
  for (const p of providers()) {
    if ((restUntil.get(p.name) || 0) > Date.now()) continue;
    const left = end - Date.now();
    if (left < 1000) break;
    try {
      if (p.claude) {
        const text = await askClaude(p, system, user, maxTokens, Math.min(timeoutMs, left));
        restUntil.delete(p.name);
        console.log(`[ai] ${p.name} answered`);
        return { text, by: p.name };
      }
      const r = await fetch(p.base + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + p.key },
        body: JSON.stringify({
          model: p.model,
          temperature: 0,
          max_tokens: maxTokens,
          ...p.extra,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
        signal: AbortSignal.timeout(Math.min(timeoutMs, left)),
      });
      const d = await r.json().catch(() => null);
      // some models put their thinking in <think> tags before the answer: keep only the answer
      const text = d?.choices?.[0]?.message?.content?.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      if (!r.ok || !text) throw new Error(r.status === 429 ? 'rate limited' : 'status ' + r.status);
      restUntil.delete(p.name);
      console.log(`[ai] ${p.name} answered`);
      return { text, by: p.name };
    } catch (e) {
      restUntil.set(p.name, Date.now() + REST_MS);
      console.warn(`[ai] ${p.name} did not answer (${e.name === 'TimeoutError' ? 'too slow' : e.message}); trying the next one`);
    }
  }
  return null;
}
