import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(__dirname, '../src');

const TARGET_FILES = [
  path.join(SRC_ROOT, 'App.jsx'),
  ...fs
    .readdirSync(path.join(SRC_ROOT, 'components'), { recursive: true })
    .filter((f) => /\.(js|jsx|ts|tsx)$/.test(String(f)))
    .map((f) => path.join(SRC_ROOT, 'components', String(f)))
];

const AD_HOC_RULES = [
  {
    name: 'ad hoc Tailwind font-size (text-[...])',
    regex: /\btext-\[[0-9.]+(?:px|rem|em)\]/g
  },
  {
    name: 'non-token Tailwind text size (must use display/h1/h2/h3/body/small/code/label)',
    regex: /\btext-(?:xs|sm|base|lg|xl|2xl|3xl|4xl|5xl|6xl|7xl|8xl|9xl)\b/g
  },
  {
    name: 'ad hoc Tailwind font-family (font-[...])',
    regex: /\bfont-\[/g
  },
  {
    name: 'hardcoded inline fontFamily outside TOKENS',
    regex: /fontFamily\s*[:=]\s*['"`](?!var\(--font-)/g
  },
  {
    name: 'hardcoded numeric/px fontSize outside TOKENS',
    regex: /fontSize\s*[:=]\s*(?:\d|['"`]\d)/g
  },
  {
    name: 'disallowed font weight > 600 (font-bold/extrabold/black)',
    regex: /\bfont-(?:bold|extrabold|black)\b/g
  },
  {
    name: 'serif/mono must use 400 or 500 only (no font-semibold)',
    regex: /(?:font-(?:serif|mono)[^"'\n]*\bfont-semibold\b|\bfont-semibold\b[^"'\n]*font-(?:serif|mono))/g
  }
];

const violations = [];

for (const filePath of TARGET_FILES) {
  const rel = path.relative(SRC_ROOT, filePath);
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    for (const rule of AD_HOC_RULES) {
      const matches = line.match(rule.regex);
      if (matches) {
        violations.push(`${rel}:${idx + 1} [${rule.name}] -> ${matches.join(', ')}`);
      }
    }
  });
}

assert.equal(
  violations.length,
  0,
  `Found ${violations.length} typography token violations:\n${violations.join('\n')}`
);

console.log(`PASS typographyTokens (${TARGET_FILES.length} component files checked, 0 violations)`);
