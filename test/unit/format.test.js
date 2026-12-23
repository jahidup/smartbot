// Unit tests: message formatting — escaping, 4096 splitting, truncation.
const { escapeHtml, splitMessage, truncate } = require('../../lib/telegram/format');

describe('escapeHtml', () => {
  test('escapes Telegram-unsafe characters', () => {
    expect(escapeHtml('<b>&x</b>')).toBe('&lt;b&gt;&amp;x&lt;/b&gt;');
  });
  test('handles null/undefined safely', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });
});

describe('splitMessage', () => {
  test('short message returns one chunk', () => {
    expect(splitMessage('hello', 4096)).toEqual(['hello']);
  });

  test('splits long text into chunks within limit', () => {
    const text = 'word '.repeat(3000); // 15000 chars
    const chunks = splitMessage(text, 4096);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(4096);
    // Reassembly preserves content approximately (splits at word boundaries)
    expect(chunks.join('').replace(/ /g, ' ').length).toBeGreaterThan(14000);
  });

  test('prefers splitting on newlines', () => {
    const line = 'a'.repeat(900) + '\n';
    const text = line.repeat(10);
    const chunks = splitMessage(text, 1000);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(1000);
  });

  test('re-balances unclosed HTML tags across chunk boundaries', () => {
    const text = '<b>' + 'x'.repeat(300) + 'y'.repeat(300) + 'z'.repeat(300);
    const chunks = splitMessage(text, 400);
    expect(chunks.length).toBeGreaterThan(1);
    // First chunk must close its <b>
    expect(chunks[0].endsWith('</b>')).toBe(true);
    // Second chunk must reopen <b>
    expect(chunks[1].startsWith('<b>')).toBe(true);
    // Each chunk must have balanced tags
    for (const c of chunks) {
      expect((c.match(/<b>/g) || []).length).toBe((c.match(/<\/b>/g) || []).length);
    }
  });

  test('handles exact 4096 boundary', () => {
    expect(splitMessage('a'.repeat(4096), 4096)).toEqual(['a'.repeat(4096)]);
  });
});

describe('truncate', () => {
  test('keeps short text', () => {
    expect(truncate('short')).toBe('short');
  });
  test('truncates with marker', () => {
    const out = truncate('a'.repeat(5000));
    expect(out.length).toBeLessThanOrEqual(4096);
    expect(out).toContain('…(truncated)');
  });
});
