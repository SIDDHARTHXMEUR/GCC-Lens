const CUT_OFF_HEADER_RE = /^(?:[\w.\s-]*:)?\s*\d+(?:\.\d+)?%?\s*\]\s*:?\s*$/;

export function sanitizeDumpLine(rawLine, options = {}) {
  const { beginner = true } = options;
  if (typeof rawLine !== 'string') return '';

  let line = rawLine.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Drop cut-off GCC basic-block count/probability fragments like "97603131]:" or "local count: 100]:"
  const trimmedOnly = line.trim();
  if (!trimmedOnly) return '';
  if (CUT_OFF_HEADER_RE.test(trimmedOnly)) return '';
  if (/^(?:FREQ|COUNT)\s*:\s*\d+/i.test(trimmedOnly)) return '';
  if (/^\[\s*(?:local count|count|probability)\b[^\]]*\]\s*:?\s*$/i.test(trimmedOnly)) return '';
  if (/^;;\s*/.test(trimmedOnly)) return '';
  if (/^#\s*DEBUG\b/i.test(trimmedOnly)) return '';
  if (/^\/\/\s*predicted\b/i.test(trimmedOnly)) return '';

  // Remove GCC basic-block headers and inline annotations cleanly
  line = line
    .replace(/<bb\s+\d+>\s*(?:\[[^\]]*\])?\s*:?\s*/gi, '')
    .replace(/\s*\[local count:\s*[^\]]*\]\s*:?/gi, '')
    .replace(/\s*\[count:\s*[^\]]*\]\s*:?/gi, '')
    .replace(/\s*\[probability\s*:\s*[^\]]*\]/gi, '')
    .replace(/\s*\[[\d.]+%\]/g, '')
    .replace(/\s*\[(INV|tail call|clobber)\]/gi, '')
    .replace(/^\s*\d+\s*\]\s*:?\s*/g, '');

  const afterHeaderStrip = line.trim();
  if (!afterHeaderStrip || afterHeaderStrip === ':') return '';

  if (beginner) {
    // Strip GCC virtual memory SSA nodes (`# .MEM_2 = PHI <...>`, `# VUSE <.MEM_4>`, `# .MEM = ...`)
    if (/^#\s*(?:\.MEM(?:_\d+)?|VUSE\b)/.test(afterHeaderStrip)) return '';
    // Simplify SSA PHI comments in beginner view
    if (/^#\s*\S+\s*=\s*PHI\s*</i.test(afterHeaderStrip)) {
      line = line
        .replace(/^(\s*)#\s*/, '$1pick value: ')
        .replace(/\(\d+\)/g, '');
    }
    // Strip compiler temporary IDs and SSA version numbers
    line = line
      .replace(/\bD\.\d+\b/g, 'temp')
      .replace(/\b([A-Za-z][A-Za-z0-9]*)_\d+\b/g, '$1')
      .replace(/(^|[^A-Za-z0-9_])_(\d+)\b/g, '$1t$2')
      .replace(/\bgoto\s+<bb\s+(\d+)>/gi, 'jump to next step');
  }

  return line.trimEnd();
}

export function sanitizeDumpText(rawText, options = {}) {
  const { beginner = true } = options;
  if (typeof rawText !== 'string' || !rawText) return '';

  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const out = [];
  let braceDepth = 0;

  for (const raw of lines) {
    const t = raw.trim();
    if (!t) {
      if (out.length > 0 && out[out.length - 1] !== '') {
        out.push('');
      }
      continue;
    }

    const cleaned = sanitizeDumpLine(raw, { beginner });
    const ct = cleaned.trim();
    if (!ct) continue;

    // GCC .original sometimes emits a stray `return 0;` outside main body
    if (braceDepth === 0 && /^return\s+0\s*;\s*$/.test(ct)) continue;

    for (const ch of ct) {
      if (ch === '{') braceDepth += 1;
      else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    }

    // Drop pure temporary declarations like `int temp;` / `int t5;` in beginner mode
    if (beginner && /^int\s+(?:temp|t\d+)\s*;\s*$/.test(ct)) continue;

    const prevNonEmpty = [...out].reverse().find((l) => l.trim().length > 0);
    if (prevNonEmpty && prevNonEmpty.trim() === ct && !/^[\{\}]$/.test(ct)) {
      continue;
    }

    out.push(cleaned);
  }

  return out.join('\n').trim();
}
