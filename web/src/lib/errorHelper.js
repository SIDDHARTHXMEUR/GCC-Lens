import { parseGccErrorLocation } from './api.js';

export function explainCompileError(errorText) {
  const raw = (errorText || '').trim();
  const loc = parseGccErrorLocation(raw);
  const lineLabel = loc?.line ? `on line ${loc.line}` : 'in your code';

  if (/Cannot reach the compiler server|offline|Failed to fetch/i.test(raw)) {
    return {
      title: 'Compiler server unreachable',
      plain: 'Your browser could not connect to the GCC runner service right now.',
      hint: 'Check your connection or wait a few seconds while the compiler wakes up, then click Compile.',
      line: null
    };
  }
  if (/too many compilation requests|rate/i.test(raw)) {
    return {
      title: 'Slow down a moment',
      plain: 'You sent several compile requests very quickly.',
      hint: 'Wait a short pause and click Compile again.',
      line: null
    };
  }
  if (/busy helping other users|COMPILER_BUSY/i.test(raw)) {
    return {
      title: 'Compiler is busy right now',
      plain: 'Several learners are compiling at the same instant.',
      hint: 'Wait 2–3 seconds and click Compile again.',
      line: null
    };
  }
  if (/timed out|timeout/i.test(raw)) {
    return {
      title: 'Compilation timed out',
      plain: 'GCC took more than 10 seconds on this file and was stopped safely.',
      hint: 'Simplify deep template/macro expansion or large arrays and try again.',
      line: null
    };
  }

  if (/expected\s*['"];['"]\s*before/i.test(raw)) {
    const prevLine = loc?.line && loc.line > 1 ? loc.line - 1 : loc?.line;
    return {
      title: `Missing semicolon ${prevLine ? `near line ${prevLine}` : lineLabel}`,
      plain: 'GCC finished reading a statement without seeing the ";" that marks its end.',
      hint: `Add a ";" at the end of the statement right before "${loc?.line ? `line ${loc.line}` : 'the error'}" and click Compile again.`,
      line: loc?.line || null
    };
  }

  const undeclaredMatch =
    raw.match(/['`]([^'`]+)['`]\s+undeclared\b/i) ||
    raw.match(/['`]([^'`]+)['`]\s+was not declared in this scope/i);
  if (undeclaredMatch) {
    const name = undeclaredMatch[1];
    return {
      title: `Unknown name "${name}" ${lineLabel}`,
      plain: `You used "${name}", but GCC has never seen it defined earlier in this function or file.`,
      hint: `Check spelling and capitalization, or declare it first (for example: int ${name} = 0;).`,
      line: loc?.line || null
    };
  }

  if (/return type defaults to/i.test(raw) || /expected declaration specifiers/i.test(raw)) {
    return {
      title: `Missing or unclear type ${lineLabel}`,
      plain: 'GCC could not tell what data type this variable or function is supposed to use.',
      hint: 'Check that your function starts with a return type like "int main()" or "void setup()", and every variable has a type like "int".',
      line: loc?.line || null
    };
  }

  if (/expected\s*['"]\}['"]/i.test(raw) || /expected declaration or statement at end of input/i.test(raw)) {
    return {
      title: `Unclosed curly brace or block ${lineLabel}`,
      plain: 'An opening "{" does not have a matching closing "}" before the file ended.',
      hint: 'Count your "{" and "}" pairs and add the missing closing brace.',
      line: loc?.line || null
    };
  }

  if (/implicit declaration of function/i.test(raw)) {
    return {
      title: `Unknown function ${lineLabel}`,
      plain: 'GCC saw a function call without knowing its header or definition first.',
      hint: 'For printf, include <stdio.h> at the top, or define your helper function above main().',
      line: loc?.line || null
    };
  }

  return {
    title: `GCC hit a problem ${lineLabel}`,
    plain: 'There is a syntax or type mistake that prevented GCC from finishing translation.',
    hint: 'Check the highlighted line in the editor (or open GCC’s exact message below for details).',
    line: loc?.line || null
  };
}
