// Unit tests: OpenRouter service — retry, timeout, validation, error mapping.
const { generateCompletion, estimateCostUsd, AIError } = require('../../lib/ai/openrouter');

describe('generateCompletion', () => {
  afterEach(() => {
    global.fetch.mockRestore?.();
  });

  test('rejects non-allowlisted model without any fetch', async () => {
    global.fetch = jest.fn();
    await expect(
      generateCompletion({ model: 'not/allowed', messages: [{ role: 'user', content: 'hi' }] })
    ).rejects.toThrow('Model not allowed');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('returns validated content and usage on success', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: 'Hello!' } }],
        model: 'openai/gpt-4o-mini',
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      }),
    });
    const r = await generateCompletion({ model: 'openai/gpt-4o-mini', messages: [] });
    expect(r.content).toBe('Hello!');
    expect(r.usage).toEqual({ promptTokens: 10, completionTokens: 5, totalTokens: 15 });
    expect(r.model).toBe('openai/gpt-4o-mini');
  });

  test('empty response is retried then fails', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '' } }] }),
    });
    await expect(
      generateCompletion({ model: 'openai/gpt-4o-mini', messages: [] })
    ).rejects.toThrow(AIError);
    // 1 initial + maxRetries(1) retries
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test('429 is retried with backoff and can succeed', async () => {
    global.fetch = jest.fn()
      .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({}) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: 'ok after retry' } }], usage: {} }),
      });
    const r = await generateCompletion({ model: 'openai/gpt-4o-mini', messages: [] });
    expect(r.content).toBe('ok after retry');
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test('401 is a permanent error — no retry', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) });
    await expect(
      generateCompletion({ model: 'openai/gpt-4o-mini', messages: [] })
    ).rejects.toThrow('authentication failed');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test('model-not-found (404) maps to a friendly model error', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) });
    await expect(
      generateCompletion({ model: 'openai/gpt-4o-mini', messages: [] })
    ).rejects.toThrow('/model');
  });

  test('network timeout aborts and raises retryable timeout error', async () => {
    global.fetch = jest.fn().mockImplementation(() => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      return Promise.reject(err);
    });
    await expect(
      generateCompletion({ model: 'openai/gpt-4o-mini', messages: [] })
    ).rejects.toThrow('timed out');
  });
});

describe('estimateCostUsd', () => {
  test('computes cost from allowlist pricing', () => {
    // gpt-4o-mini: 0.15 in / 0.60 out per 1M
    const cost = estimateCostUsd('openai/gpt-4o-mini', 1000000, 1000000);
    expect(cost).toBeCloseTo(0.75, 5);
  });
  test('unknown model returns 0', () => {
    expect(estimateCostUsd('unknown/model', 1000, 1000)).toBe(0);
  });
});
