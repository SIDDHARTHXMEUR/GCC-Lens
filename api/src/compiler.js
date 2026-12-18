import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { sanitizeDumpLine, sanitizeDumpText } from './sanitizer.js';

const MAX_CODE_BYTES = 50 * 1024;
const MAX_STAGE_OUTPUT_BYTES = 200 * 1024;
const COMPILE_TIMEOUT_MS = 10_000;
const MAX_CONCURRENT_COMPILES = 4;
const CONCURRENCY_QUEUE_MS = 5_000;
const VALID_LANGS = new Set(['c', 'cpp']);
const VALID_OPT_LEVELS = new Set(['O0', 'O1', 'O2', 'O3', 'Os']);
const EXCLUDED_PASS_NAMES = new Set(['tu', 'class', 'statistics']);

let activeCompileJobs = 0;
const compileWaitQueue = [];

function acquireCompileSlot(timeoutMs = CONCURRENCY_QUEUE_MS) {
  if (activeCompileJobs < MAX_CONCURRENT_COMPILES) {
    activeCompileJobs += 1;
    let released = false;
    return Promise.resolve(() => {
      if (released) return;
      released = true;
      activeCompileJobs = Math.max(0, activeCompileJobs - 1);
      const nextWaiter = compileWaitQueue.shift();
      if (nextWaiter) nextWaiter.grant();
    });
  }

  return new Promise((resolve, reject) => {
    const entry = {
      timer: null,
      grant() {
        clearTimeout(entry.timer);
        activeCompileJobs += 1;
        let released = false;
        resolve(() => {
          if (released) return;
          released = true;
          activeCompileJobs = Math.max(0, activeCompileJobs - 1);
          const nextWaiter = compileWaitQueue.shift();
          if (nextWaiter) nextWaiter.grant();
        });
      }
    };
    entry.timer = setTimeout(() => {
      const idx = compileWaitQueue.indexOf(entry);
      if (idx !== -1) compileWaitQueue.splice(idx, 1);
      reject(new Error('COMPILER_BUSY'));
    }, timeoutMs);
    compileWaitQueue.push(entry);
  });
}

function capStageOutput(text) {
  if (typeof text !== 'string' || !text) return '';
  if (Buffer.byteLength(text, 'utf8') <= MAX_STAGE_OUTPUT_BYTES) return text;
  const truncated = Buffer.from(text, 'utf8')
    .subarray(0, MAX_STAGE_OUTPUT_BYTES)
    .toString('utf8');
  return `${truncated}\n\n... Output shortened (exceeded 200KB limit) ...`;
}

class LruCache {
  constructor(maxEntries = 100) {
    this.maxEntries = maxEntries;
    this.map = new Map();
  }

  get(key) {
    if (!this.map.has(key)) return undefined;
    const value = this.map.get(key);
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key, value) {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      this.map.delete(oldestKey);
    }
    this.map.set(key, value);
  }
}

const compileCache = new LruCache(100);
const inFlightCompiles = new Map();
const summaryCache = new LruCache(100);
const inFlightSummaries = new Map();

export function resolveTool(toolName) {
  const binDir = (process.env.GCC_BIN_DIR || '').trim();
  if (!binDir) return toolName;
  const exeName = process.platform === 'win32' && !toolName.endsWith('.exe')
    ? `${toolName}.exe`
    : toolName;
  return path.join(binDir, exeName);
}

function normalizeText(text) {
  return (text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function sanitizePaths(text, tmpDir) {
  let out = normalizeText(text);
  const dirs = [tmpDir, os.tmpdir(), process.env.GCC_BIN_DIR, process.cwd()];
  const variants = new Set();
  for (const d of dirs) {
    if (!d) continue;
    variants.add(d);
    variants.add(d.replace(/\\/g, '/'));
    variants.add(d.replace(/\//g, '\\'));
  }
  for (const variant of variants) {
    if (!variant) continue;
    const escaped = variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`${escaped}[\\\\/]?`, 'gi'), '');
  }
  // Redact any remaining user home directory fragments cleanly to main.c prefix stripped
  const userProfile = os.homedir();
  if (userProfile && userProfile.length > 3) {
    const escHome = userProfile.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`${escHome}[\\\\/][^:\\s\\n]*[\\\\/]`, 'gi'), '');
  }
  return out;
}

function stripCommentsAndContinuations(source) {
  const joined = normalizeText(source).replace(/\\\n/g, '');
  return joined.replace(
    /("(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*')|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    (_m, literal) => literal || ' '
  );
}

export function validateInput({ code, lang, optLevel }) {
  if (typeof code !== 'string' || code.trim().length === 0) {
    return 'Source code must be a non-empty string.';
  }
  if (code.includes('\0')) {
    return 'Source code contains invalid null bytes.';
  }
  if (Buffer.byteLength(code, 'utf8') > MAX_CODE_BYTES) {
    return 'Source code exceeds the 50KB size limit.';
  }
  if (!VALID_LANGS.has(lang)) {
    return 'Language must be "c" or "cpp".';
  }
  if (!VALID_OPT_LEVELS.has(optLevel)) {
    return 'Optimization level must be one of O0, O1, O2, O3, or Os.';
  }

  const normalizedCode = stripCommentsAndContinuations(code);

  if (/#\s*embed\b/i.test(normalizedCode) || /\b__has_embed\b/i.test(normalizedCode)) {
    return 'Blocked unsafe directive: #embed and __has_embed are not permitted.';
  }
  if (/#\s*include_next\b/i.test(normalizedCode)) {
    return 'Blocked unsafe directive: #include_next is not permitted.';
  }
  if (/#\s*import\b/i.test(normalizedCode)) {
    return 'Blocked unsafe directive: #import is not permitted.';
  }

  if (
    /\.(?:incbin|include)\b/i.test(normalizedCode) ||
    /\\\.file\b/i.test(normalizedCode) ||
    /(?:__asm__|asm)\b[\s\S]{0,400}?\.file\b/i.test(normalizedCode)
  ) {
    return 'Blocked unsafe assembly directive: .incbin, .include, and .file are not permitted.';
  }

  const includePattern = /^\s*#\s*include\s*[<"]([^>"]+)[>"]/gim;
  let match;
  while ((match = includePattern.exec(normalizedCode)) !== null) {
    const target = match[1].trim();
    if (
      target.startsWith('/') ||
      target.startsWith('\\') ||
      /^[a-zA-Z]:/.test(target) ||
      target.split(/[\\/]/).includes('..')
    ) {
      return `Blocked unsafe #include path: "${target}". Absolute paths and ".." segments are not permitted.`;
    }
  }

  return null;
}

function buildChildEnv() {
  const binDir = (process.env.GCC_BIN_DIR || '').trim();
  if (!binDir) return process.env;
  const sep = path.delimiter;
  const env = { ...process.env };
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
  const existing = env[pathKey] || '';
  if (!existing.toLowerCase().startsWith(binDir.toLowerCase())) {
    env[pathKey] = existing ? `${binDir}${sep}${existing}` : binDir;
  }
  return env;
}

function killProcessTree(child) {
  if (!child?.pid) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true
      });
    } else {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    }
  } catch {
    // Process already exited
  }
}

function execCommand(cmd, args, cwd, timeoutMs = COMPILE_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd,
      env: buildChildEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
      windowsHide: true
    });

    const stdoutChunks = [];
    const stderrChunks = [];
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
    }, timeoutMs);

    child.stdout.on('data', (chunk) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk) => stderrChunks.push(chunk));

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        code: -1,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: err.message,
        timedOut
      });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        code: code ?? -1,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
        timedOut
      });
    });
  });
}

export async function detectGccVersion() {
  const res = await execCommand(resolveTool('gcc'), ['--version'], os.tmpdir(), 5000);
  if (res.code !== 0) {
    return {
      gccVersion: 'unknown',
      gccMajor: 0,
      gccBanner: (res.stderr || 'gcc not found').trim()
    };
  }
  const firstLine = normalizeText(res.stdout).split('\n')[0]?.trim() || '';
  const verMatch = firstLine.match(/(\d+\.\d+\.\d+)/) || firstLine.match(/(\d+\.\d+)/);
  const gccVersion = verMatch ? verMatch[1] : 'unknown';
  const gccMajor = verMatch ? Number(gccVersion.split('.')[0]) : 0;
  return {
    gccVersion,
    gccMajor,
    gccBanner: firstLine
  };
}

function isInternalDebugLabel(label) {
  return /^\.(?:LFB|LFE|Ltext|Letext|Ldebug|LASF|LLST|Lframe|LCFI|LVL|LBB|LBE|LBI)/i.test(label);
}

export function processAssembly(asmRaw) {
  const lines = normalizeText(asmRaw).split('\n');
  const cleanLines = [];
  const lineGroups = [];
  let inDebugSection = false;
  let userFileId = '1';
  let currentSourceLine = 0; // 0 = function setup / prologue before first .loc
  let instructionCount = 0;

  const pushInstructionToGroup = (srcLine, instr) => {
    const last = lineGroups[lineGroups.length - 1];
    if (last && last.sourceLine === srcLine) {
      last.instructions.push(instr);
    } else {
      lineGroups.push({ sourceLine: srcLine, instructions: [instr] });
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Track debug sections (DWARF metadata from -g)
    if (/^\.section\s+["']?\.debug_/i.test(trimmed)) {
      inDebugSection = true;
      continue;
    }
    if (/^\.(?:text|section\s+["']?\.text)\b/i.test(trimmed)) {
      inDebugSection = false;
      currentSourceLine = 0;
      continue;
    }
    if (/^\.section\b/i.test(trimmed)) {
      inDebugSection = /^\.section\s+["']?\.(?:debug_|rdata|rodata|eh_frame|xdata|pdata)/i.test(trimmed);
      continue;
    }
    if (inDebugSection) continue;

    // Track .file N "main.c" / "main.cpp"
    const fileMatch = trimmed.match(/^\.file\s+(\d+)\s+"([^"]+)"/);
    if (fileMatch) {
      if (/main\.(?:c|cpp)$/i.test(fileMatch[2])) {
        userFileId = fileMatch[1];
      }
      continue;
    }

    // Track .loc <fileId> <line>
    const locMatch = trimmed.match(/^\.loc\s+(\d+)\s+(\d+)/);
    if (locMatch) {
      currentSourceLine = locMatch[1] === userFileId ? Number(locMatch[2]) : null;
      continue;
    }

    // Strip compiler comments and assembler directives
    if (trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith('/*')) {
      continue;
    }
    if (/^\.(?:cfi_endproc|seh_endproc)\b/.test(trimmed)) {
      currentSourceLine = 0;
      continue;
    }
    if (trimmed.startsWith('.') && !trimmed.endsWith(':')) {
      continue;
    }

    // Handle labels (function names or .L2:)
    if (trimmed.endsWith(':')) {
      if (isInternalDebugLabel(trimmed)) continue;
      cleanLines.push(trimmed);
      if (!trimmed.startsWith('.')) {
        currentSourceLine = 0;
        pushInstructionToGroup(0, trimmed);
      } else if (currentSourceLine !== null) {
        pushInstructionToGroup(currentSourceLine, trimmed);
      }
      continue;
    }

    // Real CPU instruction: strip trailing verbose-asm `# comment`
    const noComment = rawLine.replace(/\s+#.*$/, '').trimEnd();
    const cleanInstr = noComment.trim();
    if (!cleanInstr || cleanInstr.startsWith('.')) continue;

    instructionCount += 1;
    cleanLines.push(`    ${cleanInstr}`);
    if (currentSourceLine !== null) {
      pushInstructionToGroup(currentSourceLine, cleanInstr);
    }
  }

  return {
    assemblyClean: cleanLines.join('\n'),
    asmLineGroups: lineGroups,
    asmInstructions: instructionCount
  };
}

function trimGimple(text) {
  const lines = normalizeText(text).split('\n');
  const labelMap = new Map();
  let nextLabelNum = 1;
  const getLabelName = (id) => {
    if (!labelMap.has(id)) {
      labelMap.set(id, `label_${nextLabelNum}`);
      nextLabelNum += 1;
    }
    return labelMap.get(id);
  };

  // Pre-rename <D.NNNN> labels sequentially so they remain readable label_1/label_2
  const preRenamed = lines
    .map((raw) => raw.replace(/<D\.(\d+)>/g, (_, id) => getLabelName(id)))
    .join('\n');

  return sanitizeDumpText(preRenamed, { beginner: true });
}

function trimRtl(text) {
  const lines = normalizeText(text).split('\n');
  const out = [];
  let skippingNote = false;
  let parenDepth = 0;

  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith(';;')) {
      if (t.startsWith(';; Function ')) {
        out.push(t.replace(/^;;\s*/, ''));
      }
      continue;
    }

    if (!skippingNote && /^\(note\b/.test(t)) {
      let delta = 0;
      for (const ch of t) {
        if (ch === '(') delta += 1;
        else if (ch === ')') delta -= 1;
      }
      if (delta > 0) {
        skippingNote = true;
        parenDepth = delta;
      }
      continue;
    }

    if (skippingNote) {
      for (const ch of t) {
        if (ch === '(') parenDepth += 1;
        else if (ch === ')') parenDepth -= 1;
      }
      if (parenDepth <= 0) {
        skippingNote = false;
        parenDepth = 0;
      }
      continue;
    }

    const cleaned = line
      .replace(/<bb\s+\d+>\s*(?:\[[^\]]*\])?\s*:?\s*/gi, '')
      .replace(/\s*\[(?:local count|count|probability):\s*[^\]]*\]\s*:?/gi, '')
      .replace(/\s*\[[\d.]+%\]/g, '');
    if (!cleaned.trim() && out.length > 0 && out[out.length - 1] === '') continue;
    if (!cleaned.trim() && t) continue;
    out.push(cleaned.trimEnd());
  }

  return out.join('\n').trim();
}

function cleanPreprocessed(rawText) {
  const lines = normalizeText(rawText).split('\n');
  const out = [];
  let inUserFile = true;
  let skippedHeaderLines = 0;

  for (const line of lines) {
    const t = line.trim();
    const marker = t.match(/^#\s+\d+\s+"([^"]+)"/);
    if (marker) {
      const fileRef = marker[1];
      const nextInUser = /^main\.(?:c|cpp)$/i.test(fileRef);
      if (nextInUser && skippedHeaderLines > 0) {
        out.push(`// ... ${skippedHeaderLines} lines included from standard headers ...`);
        skippedHeaderLines = 0;
      }
      inUserFile = nextInUser;
      continue;
    }

    if (!inUserFile) {
      if (t) skippedHeaderLines += 1;
      continue;
    }

    if (!t && out.length === 0) continue;
    if (!t && out[out.length - 1] === '') continue;
    out.push(line);
  }

  if (skippedHeaderLines > 0) {
    out.push(`// ... ${skippedHeaderLines} lines included from standard headers ...`);
  }

  return out.join('\n').trim();
}

function parseTextSectionBytes(sectionHeadersText) {
  const lines = normalizeText(sectionHeadersText).split('\n');
  let total = 0;
  for (const line of lines) {
    // Matches objdump -h lines for .text, .text.startup, .text.hot, etc.
    const match = line.match(/^\s*\d+\s+\.text(?:\.\S+)?\s+([0-9a-fA-F]+)\b/);
    if (match) {
      total += parseInt(match[1], 16);
    }
  }
  return total;
}

function processDisassembly(text) {
  const lines = normalizeText(text).split('\n');
  const withBytes = [];
  const noBytes = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const t = line.trim();
    if (!t) {
      if (withBytes.length > 0 && withBytes[withBytes.length - 1] !== '') {
        withBytes.push('');
        noBytes.push('');
      }
      continue;
    }
    if (/^main\.o:\s+file format/i.test(t)) continue;
    if (/^Disassembly of section/i.test(t)) continue;
    if (/objdump:|can't get contents for section/i.test(t)) continue;

    // Skip standalone relocation lines (we fold them into the preceding instruction)
    if (/^[0-9a-f]+:\s+(?:IMAGE_REL_|R_)/i.test(t)) continue;

    // Trim alignment nops
    if (/^[0-9a-f]+:\s+(?:[0-9a-f]{2}\s+)*.*\bnop\w*\s*$/i.test(t)) continue;

    // Check if the next line is a relocation for this instruction (e.g. call __main)
    let relocTarget = '';
    const nextTrimmed = (lines[i + 1] || '').trim();
    const relocMatch = nextTrimmed.match(/^[0-9a-f]+:\s+(?:IMAGE_REL_\S+|R_\S+)\s+(\S+)/i);
    if (relocMatch) {
      relocTarget = relocMatch[1].replace(/[+-]0x[0-9a-f]+$/i, '');
      if (relocTarget === '__main') relocTarget = '__main (runtime setup)';
    }

    // Parse instruction line: "  20:\te8 db ff ff ff       \tcall   0 <factorial>"
    const insnMatch = line.match(/^\s*([0-9a-f]+):\s+((?:[0-9a-f]{2}\s)+)\s*(.*)$/i);
    if (insnMatch) {
      const addr = insnMatch[1];
      const hexBytes = insnMatch[2].trim();
      let instr = insnMatch[3].trim();

      if (relocTarget && /\bcall\b/i.test(instr)) {
        instr = `call   ${relocTarget}`;
      } else {
        // Make local call targets like "call 0 <factorial>" read "call factorial"
        const localCall = instr.match(/^(call\w*)\s+[0-9a-f]+\s+<([^+>]+)>$/i);
        if (localCall) {
          const target = localCall[2] === '__main' ? '__main (runtime setup)' : localCall[2];
          instr = `${localCall[1]}   ${target}`;
        }
      }

      withBytes.push(`  ${addr.padStart(3, ' ')}:  ${hexBytes.padEnd(22, ' ')}  ${instr}`);
      noBytes.push(`  ${addr.padStart(3, ' ')}:  ${instr}`);
      continue;
    }

    // Function label header like "0000000000000000 <factorial>:" -> "factorial:"
    const fnLabelMatch = t.match(/^[0-9a-f]+\s+<([^>]+)>:$/i);
    if (fnLabelMatch) {
      withBytes.push(`${fnLabelMatch[1]}:`);
      noBytes.push(`${fnLabelMatch[1]}:`);
      continue;
    }

    withBytes.push(line);
    noBytes.push(line);
  }

  return {
    disassemblyClean: withBytes.join('\n').trim(),
    disassemblyNoBytes: noBytes.join('\n').trim()
  };
}

export function buildCfgFromGimpleDump(gimpleText) {
  const text = normalizeText(gimpleText);
  if (!text) return {};

  const fnHeaderRe = /^;; Function\s+(.+?)\s+\(([^,)]+)/gm;
  const headers = [];
  let match;
  while ((match = fnHeaderRe.exec(text)) !== null) {
    headers.push({
      displayName: match[1].trim(),
      shortName: match[2].trim(),
      startIdx: match.index
    });
  }

  const result = {};
  headers.forEach((hdr, fnIdx) => {
    const endIdx = fnIdx + 1 < headers.length ? headers[fnIdx + 1].startIdx : text.length;
    const chunk = text.slice(hdr.startIdx, endIdx);
    const bbRe = /^\s*<bb\s+(\d+)>[^:\n]*:/gm;
    const bbMatches = [];
    let bm;
    while ((bm = bbRe.exec(chunk)) !== null) {
      bbMatches.push({ num: Number(bm[1]), index: bm.index, headerEnd: bm.index + bm[0].length });
    }
    if (bbMatches.length === 0) return;

    const blocks = bbMatches.map((b, i) => {
      const bodyEnd = i + 1 < bbMatches.length ? bbMatches[i + 1].index : chunk.lastIndexOf('}');
      const rawBody = chunk.slice(b.headerEnd, bodyEnd > b.headerEnd ? bodyEnd : chunk.length);
      const lines = rawBody
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('//') && !/^<L\d+>:$/i.test(l) && sanitizeDumpLine(l, { beginner: false }).trim().length > 0);
      return { num: b.num, lines };
    });

    const escapeDot = (s) =>
      s
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/</g, '\\<')
        .replace(/>/g, '\\>')
        .replace(/\|/g, '\\|')
        .replace(/ /g, '\\ ');

    const dotLines = [
      `digraph "${hdr.displayName}" {`,
      'overlap=false;',
      `subgraph "cluster_${hdr.displayName}" {`,
      `\tlabel="${hdr.displayName} ()";`,
      `\tfn_${fnIdx}_basic_block_0 [shape=Mdiamond,style=filled,fillcolor=white,label="ENTRY"];`,
      `\tfn_${fnIdx}_basic_block_1 [shape=Mdiamond,style=filled,fillcolor=white,label="EXIT"];`
    ];

    for (const blk of blocks) {
      const bodyEscaped = blk.lines.map((l) => `|${escapeDot(l)}\\l`).join('\n');
      dotLines.push(
        `\tfn_${fnIdx}_basic_block_${blk.num} [shape=record,style=filled,fillcolor=lightgrey,label="{ FREQ:0 |\\<bb\\ ${blk.num}\\>:\\l\n${bodyEscaped}\n}"];`
      );
    }

    // Entry edge
    dotLines.push(
      `\tfn_${fnIdx}_basic_block_0:s -> fn_${fnIdx}_basic_block_${blocks[0].num}:n [style="solid,bold",constraint=true];`
    );

    blocks.forEach((blk, i) => {
      const joined = blk.lines.join('\n');
      const gotoTargets = [];
      const gotoRe = /goto\s+<bb\s+(\d+)>/g;
      let gm;
      while ((gm = gotoRe.exec(joined)) !== null) {
        gotoTargets.push(Number(gm[1]));
      }

      const hasReturn = /\breturn\b/.test(joined);
      const hasIf = /\bif\s*\(/.test(joined);
      const endsWithUnconditionalGoto = /goto\s+<bb\s+\d+>;(?:\s*\[[^\]]*\])?\s*$/.test(
        blk.lines[blk.lines.length - 1] || ''
      );

      for (const target of gotoTargets) {
        const isBack = target <= blk.num;
        dotLines.push(
          `\tfn_${fnIdx}_basic_block_${blk.num}:s -> fn_${fnIdx}_basic_block_${target}:n [style="${
            isBack ? 'dotted,bold' : 'solid,bold'
          }",constraint=${isBack ? 'false' : 'true'}];`
        );
      }

      if (hasReturn) {
        dotLines.push(
          `\tfn_${fnIdx}_basic_block_${blk.num}:s -> fn_${fnIdx}_basic_block_1:n [style="solid,bold",constraint=true];`
        );
      } else if ((!endsWithUnconditionalGoto && !hasIf) || (hasIf && gotoTargets.length < 2)) {
        const nextBlock = blocks[i + 1];
        const nextTarget = nextBlock ? nextBlock.num : 1;
        dotLines.push(
          `\tfn_${fnIdx}_basic_block_${blk.num}:s -> fn_${fnIdx}_basic_block_${nextTarget}:n [style="solid,bold",constraint=true];`
        );
      }
    });

    dotLines.push('}', '}');
    result[hdr.displayName] = `${dotLines.join('\n')}\n`;
  });

  return result;
}

export function extractFunctionCfgs(dotContent) {
  const text = normalizeText(dotContent);
  const result = {};
  const subgraphStartRe = /subgraph\s+"cluster_([^"]+)"\s*\{/g;
  let match;

  while ((match = subgraphStartRe.exec(text)) !== null) {
    const rawClusterName = match[1];
    const openBraceIdx = match.index + match[0].length - 1;
    let depth = 0;
    let inString = false;
    let escaped = false;
    let closeBraceIdx = -1;

    for (let i = openBraceIdx; i < text.length; i += 1) {
      const ch = text[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\' && inString) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (!inString) {
        if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) {
            closeBraceIdx = i;
            break;
          }
        }
      }
    }

    if (closeBraceIdx === -1) continue;

    const blockText = text.slice(match.index, closeBraceIdx + 1);
    const labelMatch = blockText.match(/\n\s*label="([^"]+)";/);
    let fnName = labelMatch ? labelMatch[1] : rawClusterName;
    if (fnName.endsWith(' ()')) {
      fnName = fnName.slice(0, -3);
    }

    result[fnName] = `digraph "${fnName}" {\noverlap=false;\n${blockText}\n}\n`;
    subgraphStartRe.lastIndex = closeBraceIdx + 1;
  }

  return result;
}

export async function compileCode({ code, lang, optLevel }) {
  const validationError = validateInput({ code, lang, optLevel });
  if (validationError) {
    return { ok: false, errors: validationError };
  }

  const cacheKey = crypto
    .createHash('sha256')
    .update(`${process.env.GCC_BIN_DIR || ''}:${lang}:${optLevel}:${code}`)
    .digest('hex');

  const cached = compileCache.get(cacheKey);
  if (cached) {
    return { ...cached, meta: { durationMs: 0, cached: true } };
  }

  if (inFlightCompiles.has(cacheKey)) {
    const res = await inFlightCompiles.get(cacheKey);
    return { ...res, meta: { ...(res.meta || {}), cached: true } };
  }

  let releaseSlot;
  try {
    releaseSlot = await acquireCompileSlot();
  } catch {
    return {
      ok: false,
      errorCode: 'BUSY',
      errors: 'Compiler server is busy helping other users right now. Please wait a moment and try again.'
    };
  }

  const startMs = Date.now();
  const compilePromise = (async () => {
    const compiler = resolveTool(lang === 'cpp' ? 'g++' : 'gcc');
    const objdumpBin = resolveTool('objdump');
    const srcName = lang === 'cpp' ? 'main.cpp' : 'main.c';
    const optFlag = `-${optLevel}`;
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gcc-lens-'));

    try {
      const srcPath = path.join(tmpDir, srcName);
      await fs.writeFile(srcPath, code, 'utf8');

      const [preprocessRes, asmRes, objRes] = await Promise.all([
        execCommand(compiler, [optFlag, '-E', srcName], tmpDir),
        execCommand(compiler, [optFlag, '-S', '-g', '-fverbose-asm', srcName, '-o', 'main.s'], tmpDir),
        execCommand(
          compiler,
          [
            optFlag,
            '-c',
            '-fdump-tree-all',
            '-fdump-rtl-expand',
            '-fdump-tree-optimized-graph',
            '-fdump-tree-cfg-graph',
            srcName,
            '-o',
            'main.o'
          ],
          tmpDir
        )
      ]);

      if (preprocessRes.timedOut || asmRes.timedOut || objRes.timedOut) {
        return {
          ok: false,
          errorCode: 'TIMEOUT',
          errors: 'Compilation timed out after 10 seconds.'
        };
      }

      if (objRes.code !== 0 || asmRes.code !== 0) {
        const rawErr = objRes.stderr || asmRes.stderr || preprocessRes.stderr || 'Compilation failed.';
        return {
          ok: false,
          errors: sanitizePaths(rawErr, tmpDir).trim()
        };
      }

      const objPath = path.join(tmpDir, 'main.o');
      const [objdumpRes, objHeadersRes, objStat, asmRaw, entries] = await Promise.all([
        execCommand(objdumpBin, ['-d', '-r', '-C', 'main.o'], tmpDir),
        execCommand(objdumpBin, ['-h', 'main.o'], tmpDir),
        fs.stat(objPath),
        fs.readFile(path.join(tmpDir, 'main.s'), 'utf8'),
        fs.readdir(tmpDir)
      ]);

      const treeFiles = [];
      let gimpleFile = null;
      let optimizedFile = null;
      let rtlFile = null;
      const optimizedDotFiles = [];
      const cfgDotFiles = [];
      const otherDotFiles = [];

      for (const entry of entries) {
        if (entry.endsWith('.optimized.dot')) {
          optimizedDotFiles.push(entry);
          continue;
        }
        if (entry.endsWith('.cfg.dot')) {
          cfgDotFiles.push(entry);
          continue;
        }
        if (entry.endsWith('.dot')) {
          otherDotFiles.push(entry);
          continue;
        }

      if (entry.endsWith('.gimple')) {
        gimpleFile = entry;
      } else if (entry.endsWith('.optimized')) {
        optimizedFile = entry;
      } else if (entry.endsWith('.expand')) {
        rtlFile = entry;
      }

      const passMatch = entry.match(/\.(\d+)t\.([a-zA-Z0-9_-]+)$/);
      if (passMatch) {
        const index = Number(passMatch[1]);
        const name = passMatch[2];
        if (!EXCLUDED_PASS_NAMES.has(name)) {
          treeFiles.push({ entry, index, name });
        }
      }
    }

    treeFiles.sort((a, b) => a.index - b.index);

    const readSafe = async (fileName) => {
      if (!fileName) return '';
      const raw = await fs.readFile(path.join(tmpDir, fileName), 'utf8');
      return sanitizePaths(raw, tmpDir);
    };

    const dotCandidates = optimizedDotFiles.length > 0
      ? optimizedDotFiles
      : cfgDotFiles.length > 0
        ? cfgDotFiles
        : otherDotFiles;

    const [gimple, optimized, rtl, dotTexts, passesRaw] = await Promise.all([
      readSafe(gimpleFile),
      readSafe(optimizedFile),
      readSafe(rtlFile),
      Promise.all(dotCandidates.map((f) => readSafe(f))),
      Promise.all(
        treeFiles.map(async (item) => ({
          index: item.index,
          name: item.name,
          content: await readSafe(item.entry)
        }))
      )
    ]);

    const passes = passesRaw
      .filter((p) => p.content.trim().length > 0)
      .map((p) => ({
        ...p,
        cleanContent: trimGimple(p.content)
      }));

    const assembly = sanitizePaths(asmRaw, tmpDir);
    const { assemblyClean, asmLineGroups, asmInstructions } = processAssembly(assembly);
    const disassembly = sanitizePaths(objdumpRes.stdout || objdumpRes.stderr, tmpDir);
    const { disassemblyClean, disassemblyNoBytes } = processDisassembly(disassembly);
    const preprocessed = sanitizePaths(preprocessRes.stdout, tmpDir);
    const preprocessedClean = cleanPreprocessed(preprocessed);
    const textBytes = parseTextSectionBytes(objHeadersRes.stdout) || objStat.size;

    let cfg = {};
    const dotLooksCorrupted = dotTexts.some((t) => t && !t.trimStart().startsWith('digraph'));
    if (!dotLooksCorrupted) {
      for (const dotText of dotTexts) {
        if (!dotText) continue;
        Object.assign(cfg, extractFunctionCfgs(dotText));
      }
    }

    // GCC 16 on Windows UCRT can truncate multi-function .dot files; fall back to GIMPLE text dump
    const fallbackCfg = buildCfgFromGimpleDump(optimized || gimple);
    const fallbackNames = Object.keys(fallbackCfg);
    if (dotLooksCorrupted || fallbackNames.length > Object.keys(cfg).length) {
      cfg = fallbackCfg;
    }

    const result = {
      ok: true,
      preprocessed: capStageOutput(preprocessed),
      preprocessedClean: capStageOutput(preprocessedClean),
      gimple: capStageOutput(gimple),
      gimpleClean: capStageOutput(trimGimple(gimple)),
      optimized: capStageOutput(optimized),
      optimizedClean: capStageOutput(trimGimple(optimized)),
      rtl: capStageOutput(rtl),
      rtlClean: capStageOutput(trimRtl(rtl)),
      assembly: capStageOutput(assembly),
      assemblyClean: capStageOutput(assemblyClean),
      asmLineGroups,
      disassembly: capStageOutput(disassembly),
      disassemblyClean: capStageOutput(disassemblyClean),
      disassemblyNoBytes: capStageOutput(disassemblyNoBytes),
      passes: passes.map((p) => ({
        ...p,
        content: capStageOutput(p.content),
        cleanContent: capStageOutput(p.cleanContent)
      })),
      cfg,
      stats: {
        asmInstructions,
        objectBytes: textBytes,
        textBytes
      },
      meta: {
        durationMs: Date.now() - startMs,
        cached: false
      },
      errors: ''
    };

    compileCache.set(cacheKey, result);
    return result;
    } finally {
      releaseSlot?.();
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  })();

  inFlightCompiles.set(cacheKey, compilePromise);
  try {
    return await compilePromise;
  } finally {
    inFlightCompiles.delete(cacheKey);
  }
}

const SUMMARY_LEVELS = ['O0', 'O1', 'O2', 'O3', 'Os'];

export async function compileSummary({ code, lang }) {
  const validationError = validateInput({ code, lang, optLevel: 'O0' });
  if (validationError) {
    return { ok: false, errors: validationError };
  }

  const cacheKey = crypto
    .createHash('sha256')
    .update(`${process.env.GCC_BIN_DIR || ''}:summary:${lang}:${code}`)
    .digest('hex');

  const cached = summaryCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  if (inFlightSummaries.has(cacheKey)) {
    return inFlightSummaries.get(cacheKey);
  }

  const summaryPromise = (async () => {
    const compiler = resolveTool(lang === 'cpp' ? 'g++' : 'gcc');
    const srcName = lang === 'cpp' ? 'main.cpp' : 'main.c';
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gcc-lens-sum-'));

    try {
      await fs.writeFile(path.join(tmpDir, srcName), code, 'utf8');

      const runs = await Promise.all(
        SUMMARY_LEVELS.map(async (level) => {
          const outName = `main-${level}.s`;
          const res = await execCommand(
            compiler,
            [`-${level}`, '-S', '-g', '-fverbose-asm', srcName, '-o', outName],
            tmpDir
          );
          if (res.timedOut) {
            return { level, timedOut: true, code: -1, stderr: '' };
          }
          if (res.code !== 0) {
            return { level, timedOut: false, code: res.code, stderr: res.stderr };
          }
          const asmRaw = await fs.readFile(path.join(tmpDir, outName), 'utf8');
          const { asmInstructions } = processAssembly(sanitizePaths(asmRaw, tmpDir));
          return { level, timedOut: false, code: 0, asmInstructions };
        })
      );

      if (runs.some((r) => r.timedOut)) {
        return { ok: false, errors: 'Compilation timed out after 10 seconds.' };
      }

      const failed = runs.find((r) => r.code !== 0);
      if (failed) {
        return {
          ok: false,
          errors: sanitizePaths(failed.stderr || 'Compilation failed.', tmpDir).trim()
        };
      }

      const counts = {};
      for (const r of runs) {
        counts[r.level] = r.asmInstructions;
      }

      const summary = { ok: true, counts, errors: '' };
      summaryCache.set(cacheKey, summary);
      return summary;
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  })();

  inFlightSummaries.set(cacheKey, summaryPromise);
  try {
    return await summaryPromise;
  } finally {
    inFlightSummaries.delete(cacheKey);
  }
}
