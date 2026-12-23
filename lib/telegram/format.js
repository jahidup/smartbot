// Telegram HTML formatting + 4096-char safe splitting.

const MAX_LEN = 4096;

/** Escape text for Telegram HTML parse mode. */
function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const TAGS = ['b', 'i', 'code', 'pre', 'u', 's', 'a'];

/**
 * Split a message into chunks of <= maxLen that are each valid Telegram HTML.
 * HTML tags opened in one chunk are closed at its end and re-opened in the
 * next, so every chunk is independently well-formed.
 */
function splitMessage(text, maxLen = MAX_LEN) {
  const src = String(text ?? '');
  if (src.length <= maxLen) return [src];

  // 1) Raw split at word/newline boundaries.
  const rawChunks = [];
  let remaining = src;
  while (remaining.length > 0) {
    if (remaining.length <= maxLen) {
      rawChunks.push(remaining);
      break;
    }
    let cut = remaining.lastIndexOf('\n', maxLen);
    if (cut < maxLen * 0.5) cut = remaining.lastIndexOf(' ', maxLen);
    if (cut < maxLen * 0.5) cut = maxLen;
    rawChunks.push(remaining.slice(0, cut));
    remaining = remaining.slice(cut);
  }

  // 2) Re-balance tags per chunk using a running open-tag stack.
  const result = [];
  let openTags = [];
  for (const raw of rawChunks) {
    if (raw.length === 0) continue;
    // Tags still open from previous chunks are re-opened as a prefix...
    const prefix = openTags.map((t) => `<${t}>`).join('');
    // ...and compute the stack state from THIS raw chunk's own tags only.
    const stack = [...openTags];
    for (const tag of TAGS) {
      const opens = (raw.match(new RegExp(`<${tag}(\\s[^>]*)?>`, 'g')) || []).length;
      const closes = (raw.match(new RegExp(`</${tag}>`, 'g')) || []).length;
      for (let i = 0; i < closes; i++) {
        const idx = stack.lastIndexOf(tag);
        if (idx >= 0) stack.splice(idx, 1);
      }
      for (let i = 0; i < opens; i++) stack.push(tag);
    }
    const suffix = [...stack].reverse().map((t) => `</${t}>`).join('');
    // Reserve room for prefix + suffix so truncation never drops closing tags.
    const bodyRoom = Math.max(0, maxLen - prefix.length - suffix.length);
    const body = raw.length > bodyRoom ? raw.slice(0, bodyRoom) : raw;
    const chunk = prefix + body + suffix;
    if (chunk.length > maxLen) chunk = chunk.slice(0, maxLen);
    openTags = stack;
    result.push(chunk);
  }
  return result.filter((c) => c.length > 0);
}

/** Truncate long single-line text with an ellipsis marker. */
function truncate(text, maxLen = MAX_LEN) {
  const s = String(text ?? '');
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen - 20) + '\n…(truncated)';
}

module.exports = { escapeHtml, splitMessage, truncate, MAX_LEN };
