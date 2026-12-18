function buildLabelMap(rawText) {
  const map = new Map();
  let counter = 1;
  for (const m of String(rawText || '').matchAll(/<(bb\s+\d+|D\.\d+)>/gi)) {
    const raw = m[1];
    const key = raw.toLowerCase().startsWith('bb') ? raw.replace(/\D+/g, '') : raw;
    if (!map.has(key)) {
      map.set(key, `label_${counter++}`);
    }
  }
  return map;
}

export function sanitizeDumpLine(rawLine, options = {}) {
  const beginner = options.beginner !== false;
  const labelMap = options.labelMap || null;
  let line = String(rawLine || '');

  // Remove leaked/cut-off GCC block-header tails like `97603131]:` or `[local count: ...]:`
  line = line.replace(/^\s*(?:\[\s*local\s+count:[^\]]*\]|\d{3,}\]):\s*/i, '');
  line = line.replace(/^\s*\[\s*local\s+count:[^\]]*\]\s*:\s*/i, '');

  // Replace standalone `<bb N> [local count: ...]:` (with optional space before `:`) header cleanly
  const bbHeaderMatch = line.match(/^(\s*)<bb\s+(\d+)>\s*(?:\[[^\]]*\])?\s*:\s*$/i);
  if (bbHeaderMatch) {
    const bbNum = bbHeaderMatch[2];
    const mapped = labelMap?.get(bbNum) || `label_${bbNum}`;
    return `${bbHeaderMatch[1]}${mapped}:`;
  }

  // Map `<D.2982>:;` standalone loop labels to clean numbered labels (`label_1:`) before `D.N` stripping
  const dLabelMatch = line.match(/^(\s*)<D\.(\d+)>\s*:+\s*;?\s*$/);
  if (dLabelMatch) {
    const key = `D.${dLabelMatch[2]}`;
    const mapped = labelMap?.get(key) || `label_${dLabelMatch[2]}`;
    return `${dLabelMatch[1]}${mapped}:`;
  }
  line = line.replace(/<D\.(\d+)>/g, (_m, id) => {
    const key = `D.${id}`;
    return labelMap?.get(key) || `temp_${id}`;
  });

  // Replace inline `<bb N>` goto targets cleanly BEFORE stripping `[...]` annotations
  line = line.replace(/<bb\s+(\d+)>/gi, (_m, bbNum) => labelMap?.get(bbNum) || `label_${bbNum}`);

  // Strip inline `[local count: ...]`, `[count: ...]`, `[probability: ...]`, `[50.00%]`, `[INV]`
  line = line.replace(/\[(?:local\s+count|count|probability)\s*:[^\]]*\]/gi, '');
  line = line.replace(/\[\d+(?:\.\d+)?%\]/g, '');
  line = line.replace(/\s+\[(?:INV|tail call|must tail call|return slot optimization)\]/gi, '');

  // Strip compiler-internal metadata headers and SSA memory/debug noise
  if (/^\s*;;\s*Function\b/i.test(line) || /funcdef_no=|cgraph_uid=/.test(line)) {
    return '';
  }
  if (beginner && /^\s*#\s*(?:\.MEM_|VUSE\b|DEBUG\b)/.test(line)) {
    return '';
  }
  if (/^\s*\w+\s+D\.\d+;/.test(line)) {
    return '';
  }

  if (beginner) {
    let tempNum = 1;
    const tempNames = new Map();
    line = line
      .replace(/D\.(\d+)/g, (_m, id) => {
        if (!tempNames.has(id)) tempNames.set(id, `temp_${tempNum++}`);
        return tempNames.get(id);
      })
      .replace(/<L(\d+)>/g, 'exit_label_$1')
      .replace(/(^|[^\w.])_(\d+)\b/g, '$1temp_$2')
      .replace(/\b([A-Za-z][A-Za-z0-9]*)_\d+(?:\(\w+\))?\b/g, (full, prefix) =>
        prefix === 'label' || prefix === 'temp' || prefix === 'exit_label' ? full : prefix
      )
      .replace(/\s+\[.*?\]\s*;/g, ';');
  }

  return line.trimEnd();
}

export function sanitizeDumpText(rawText, options = {}) {
  if (!rawText) return '';
  const beginner = options.beginner !== false;
  const labelMap = buildLabelMap(rawText);
  const rawLines = String(rawText).replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let skippingInternalDecl = false;

  for (const rawLine of rawLines) {
    if (beginner) {
      if (/^\s*typedef\s+struct\s+_(?:iobuf|GUID)\b/i.test(rawLine)) {
        skippingInternalDecl = true;
        continue;
      }
      if (skippingInternalDecl) {
        if (/^\s*\}\s*\w*\s*;/.test(rawLine)) skippingInternalDecl = false;
        continue;
      }
      if (/^\s*;;\s*Function\b/i.test(rawLine)) {
        continue;
      }
      if (/^\s*int\s+_\d+\s*;/.test(rawLine)) {
        continue;
      }
    }

    const cleaned = sanitizeDumpLine(rawLine, { ...options, labelMap });
    if (!cleaned.trim() && (out.length === 0 || !out[out.length - 1].trim())) {
      continue;
    }
    out.push(cleaned);
  }

  return out.join('\n').trim();
}
