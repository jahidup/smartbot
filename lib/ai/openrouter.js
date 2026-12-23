// OpenRouter Chat Completions service with retry, timeout, validation.
const { config, isAllowedModel } = require('../config');

class AIError extends Error {
  constructor(message, code, retryable, status = 500) {
    super(message);
    this.name = 'AIError';
    this.code = code;
    this.retryable = !!retryable;
    this.status = status;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Map an OpenRouter failure to a safe, user-presentable error. */
function mapProviderError(err, model) {
  if (err instanceof AIError) return err;
  if (err.name === 'AbortError') {
    return new AIError(`Model ${model} timed out. Please try again.`, 'TIMEOUT', true, 504);
  }
  const status = err.status || 0;
  if (status === 401 || status === 403) {
    return new AIError('AI service authentication failed. Admin has been notified.', 'AUTH', false, 502);
  }
  if (status === 402) {
    return new AIError('AI service is out of credits. Please try again later.', 'CREDITS', false, 502);
  }
  if (status === 404 || status === 400) {
    return new AIError(`The selected model is unavailable right now. Try /model to pick another one.`, 'MODEL', false, 502);
  }
  if (status === 429) {
    return new AIError('AI service is busy right now. Please retry in a moment.', 'RATE_LIMIT', true, 429);
  }
  if (status >= 500) {
    return new AIError('AI provider had a temporary error. Please retry.', 'PROVIDER', true, 502);
  }
  return new AIError('AI request failed. Please try again.', 'UNKNOWN', true, 500);
}

/**
 * Generate a chat completion.
 * @param {object} opts { model, messages, temperature, maxTokens }
 * @returns {object} { content, model, usage: {promptTokens, completionTokens, totalTokens} }
 */
async function generateCompletion({ model, messages, temperature, maxTokens }) {
  if (!isAllowedModel(model)) {
    throw new AIError('Model not allowed', 'MODEL_NOT_ALLOWED', false, 400);
  }
  if (!config.openrouter.apiKey) {
    throw new AIError('OpenRouter API key is not configured', 'CONFIG_MISSING', false, 500);
  }
  const body = {
    model,
    messages,
    temperature: typeof temperature === 'number' ? temperature : config.openrouter.temperature,
    max_tokens: maxTokens || config.openrouter.maxTokens,
  };

  let lastError = null;
  const attempts = config.openrouter.maxRetries + 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) {
      await sleep(500 * Math.pow(2, attempt - 1)); // exponential backoff 0.5s, 1s, ...
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.openrouter.timeoutMs);
    try {
      const res = await fetch(`${config.openrouter.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.openrouter.apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': config.appUrl || 'https://jahid-ai.example.com',
          'X-Title': 'Jahid AI',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = new Error(`OpenRouter HTTP ${res.status}`);
        err.status = res.status;
        const retryable = res.status === 429 || res.status >= 500;
        if (!retryable) throw mapProviderError(err, model);
        lastError = mapProviderError(err, model);
        continue; // retry
      }

      const data = await res.json();
      // Response validation
      const choice = data?.choices?.[0]?.message?.content;
      if (typeof choice !== 'string' || choice.length === 0) {
        lastError = new AIError('AI returned an empty response. Please try again.', 'EMPTY_RESPONSE', true, 502);
        continue;
      }
      const usage = data.usage || {};
      return {
        content: choice,
        model: data.model || model,
        usage: {
          promptTokens: usage.prompt_tokens || 0,
          completionTokens: usage.completion_tokens || 0,
          totalTokens: usage.total_tokens || 0,
        },
      };
    } catch (err) {
      if (process.env.JEST_WORKER_ID) console.error('[openrouter] raw error:', err && err.message, err && err.stack && err.stack.split('\n')[1]);
      if (err instanceof AIError && !err.retryable) throw err;
      lastError = mapProviderError(err, model);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new AIError('AI request failed', 'UNKNOWN', true, 500);
}

/** Estimate cost in USD from token counts using allowlist pricing (labelled estimated). */
function estimateCostUsd(model, promptTokens, completionTokens) {
  const entry = config.openrouter.allowlist.find((m) => m.id === model);
  if (!entry) return 0;
  return (promptTokens / 1e6) * entry.inputPer1M + (completionTokens / 1e6) * entry.outputPer1M;
}

module.exports = { generateCompletion, estimateCostUsd, AIError };
