import { parseGccErrorLocation } from './api.js';

export function explainCompileError(errorText) {
  const raw = (errorText || '').trim();
  const loc = parseGccErrorLocation(raw);
  const lineLabel = loc?.line ? `on line ${loc.line}` : 'in your code';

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
