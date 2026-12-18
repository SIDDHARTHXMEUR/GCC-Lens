import { parseDotCfg } from './dotParser.js';

/**
 * Shared loop-counting function used across Flow map, What changed, and Watch it run.
 * Counts each natural loop once (one unique DFS back-edge target = one loop).
 */
export function countLoopsInCfg(cfgObj) {
  if (!cfgObj || typeof cfgObj !== 'object') return 0;
  let total = 0;
  for (const dot of Object.values(cfgObj)) {
    total += parseDotCfg(dot).loopCount;
  }
  return total;
}

function extractMainAsmInstructions(asmText) {
  const lines = (asmText || '').replace(/\r\n/g, '\n').split('\n');
  const mainLines = [];
  let inMain = false;

  for (const raw of lines) {
    const t = raw.trim();
    if (!t) continue;
    if (/^[A-Za-z_.$][\w.$]*:$/.test(t) && !t.startsWith('.')) {
      if (t === 'main:' || t === '_main:') {
        inMain = true;
        continue;
      }
      if (inMain) break;
    }
    if (inMain && !t.startsWith('.')) {
      mainLines.push(t);
    }
  }
  return mainLines;
}

/**
 * Extracts the immediate constant returned by main() if main has no jumps,
 * no user calls (ignoring Windows CRT __main), and returns an immediate value in %eax/%rax.
 */
function inspectMainConstantAssembly(asmText) {
  const lines = extractMainAsmInstructions(asmText);
  if (lines.length === 0) return { isPureConstant: false, constant: null, hasRuntimeWork: false };

  let hasLoopOrJump = false;
  let hasUserCall = false;
  let hasReturn = false;
  let immediateEax = null;
  let eaxDirty = false;

  for (const line of lines) {
    if (/^j\w+\b/i.test(line)) {
      hasLoopOrJump = true;
      continue;
    }
    const callMatch = line.match(/^call\w*\s+(.+)$/i);
    if (callMatch) {
      const target = callMatch[1].trim();
      if (!/^_?_?main(?:\s*\(runtime setup\))?$/i.test(target)) {
        hasUserCall = true;
      }
      continue;
    }
    if (/^ret\b/i.test(line)) {
      hasReturn = true;
      continue;
    }

    // Check movl $N, %eax or movq $N, %rax
    const movImm = line.match(/^mov[lq]?\s+\$(-?\d+)\s*,\s*%[er]?ax\b/i);
    if (movImm) {
      immediateEax = Number(movImm[1]);
      eaxDirty = false;
      continue;
    }

    // Check xorl %eax, %eax -> 0
    if (/^xor[lq]?\s+%[er]?ax\s*,\s*%[er]?ax\b/i.test(line)) {
      immediateEax = 0;
      eaxDirty = false;
      continue;
    }

    // Any other instruction touching %eax/%rax invalidates immediate constant certainty
    if (/%[er]?ax\b/i.test(line)) {
      eaxDirty = true;
      immediateEax = null;
    }
  }

  if (
    !hasLoopOrJump &&
    !hasUserCall &&
    hasReturn &&
    !eaxDirty &&
    immediateEax !== null
  ) {
    return { isPureConstant: true, constant: immediateEax, hasRuntimeWork: false };
  }

  return {
    isPureConstant: false,
    constant: null,
    hasRuntimeWork: hasLoopOrJump || hasUserCall
  };
}

/**
 * Decides "Solved in advance?" strictly from compiled data + interpreter result.
 * Never guesses. Answers "Yes" only when:
 * 1) the whole program has 0 loops left in its CFG,
 * 2) main() has no jumps or user calls and sets %eax to an immediate constant before ret, AND
 * 3) if the Watch-it-run interpreter supports the program, the constant equals its real result.
 */
export function analyzeSolvedInAdvance({ compileResult, interpreterResult }) {
  if (!compileResult?.ok) {
    return {
      status: 'unsure',
      value: null,
      label: 'Not sure for this program',
      caption: 'Compile your code to check if GCC solved the answer ahead of time.'
    };
  }

  const totalLoops = countLoopsInCfg(compileResult.cfg);
  const asm = compileResult.assemblyClean || compileResult.assembly || '';
  const mainInfo = inspectMainConstantAssembly(asm);

  if (totalLoops === 0 && mainInfo.isPureConstant) {
    if (
      interpreterResult?.supported &&
      Number.isFinite(interpreterResult.returnValue) &&
      mainInfo.constant !== interpreterResult.returnValue
    ) {
      return {
        status: 'unsure',
        value: null,
        label: 'Not sure for this program',
        caption: 'Could not verify the compiled constant against execution.'
      };
    }

    return {
      status: 'yes',
      value: mainInfo.constant,
      label: `Yes (${mainInfo.constant})`,
      caption: `GCC worked out the answer (${mainInfo.constant}) while compiling.`
    };
  }

  if (mainInfo.hasRuntimeWork || totalLoops > 0) {
    if (mainInfo.isPureConstant && totalLoops > 0) {
      return {
        status: 'unsure',
        value: null,
        label: 'Not sure for this program',
        caption: 'Helper functions still contain loops at this level, so the full program is not purely a constant.'
      };
    }
    return {
      status: 'no',
      value: null,
      label: 'No',
      caption: 'The CPU still runs loops or function calls to compute the answer.'
    };
  }

  return {
    status: 'unsure',
    value: null,
    label: 'Not sure for this program',
    caption: 'Not sure for this program — GCC kept runtime work or external calls.'
  };
}

/**
 * Simplifies raw GIMPLE/SSA dump lines into plain beginner-readable operations:
 * drops `;; Function ...` metadata, `[INV]`/`[tail call]` tags, `D.2978` internal temps,
 * and SSA version suffixes like `sum_3` -> `sum`.
 */
export function cleanGimpleLine(line) {
  if (!line || typeof line !== 'string') return '';
  let s = line
    .replace(/\s*\[(INV|tail call|clobber)\]/gi, '')
    .replace(/\bD\.\d+\b/g, 'temp')
    .replace(/\b([A-Za-z][A-Za-z0-9]*)_\d+\b/g, '$1')
    .replace(/\b_(\d+)\b/g, 't$1')
    .replace(/<bb\s+(\d+)>\s*:/gi, 'Step group $1:')
    .replace(/goto\s+<bb\s+(\d+)>/gi, 'go to Step group $1');
  return s;
}

export function cleanGimpleText(text) {
  if (!text || typeof text !== 'string') return '';
  const rawLines = text.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  for (const raw of rawLines) {
    const t = raw.trim();
    if (t.startsWith(';;')) continue;
    if (/^\s*int\s+temp\s*;\s*$/.test(cleanGimpleLine(raw))) continue;
    if (/^\s*int\s+t\d+\s*;\s*$/.test(cleanGimpleLine(raw))) continue;
    const cleaned = cleanGimpleLine(raw);
    if (out.length === 0 && !cleaned.trim()) continue;
    out.push(cleaned);
  }
  return out.join('\n').trim();
}

/**
 * Generates concise, rule-based plain-English badges describing what GCC actually
 * changed at the selected optimization level compared with -O0 (strictly data-driven).
 */
export function buildOptimizationCallouts({ o0Cfg, compileResult, optLevel, interpreterResult }) {
  if (!compileResult?.ok || !optLevel || optLevel === 'O0') return [];
  const callouts = [];

  const solved = analyzeSolvedInAdvance({ compileResult, interpreterResult });
  if (solved.status === 'yes') {
    callouts.push(`Solved at compile time (${solved.value})`);
  }

  const activeLoops = countLoopsInCfg(compileResult.cfg);
  const o0Loops = o0Cfg ? countLoopsInCfg(o0Cfg) : null;
  if (o0Loops !== null) {
    if (o0Loops > 0 && activeLoops === 0) {
      callouts.push('Loop eliminated');
    } else if (o0Loops === 0 && activeLoops > 0) {
      callouts.push('Recursion turned into loop');
    }

    const o0Fns = Object.keys(o0Cfg).length;
    const activeFns = compileResult.cfg ? Object.keys(compileResult.cfg).length : 0;
    if (o0Fns > activeFns && activeFns > 0) {
      callouts.push('Helper function inlined');
    }
  }

  return callouts.slice(0, 3);
}
