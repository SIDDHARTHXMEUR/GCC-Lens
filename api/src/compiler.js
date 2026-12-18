import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const MAX_CODE_BYTES = 50 * 1024;
const COMPILE_TIMEOUT_MS = 10_000;
const VALID_LANGS = new Set(['c', 'cpp']);
const VALID_OPT_LEVELS = new Set(['O0', 'O1', 'O2', 'O3', 'Os']);
const EXCLUDED_PASS_NAMES = new Set(['tu', 'class', 'statistics']);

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

function normalizeText(text) {
  return (text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function sanitizePaths(text, tmpDir) {
  let out = normalizeText(text);
  if (!tmpDir) return out;
  const variants = new Set([
    tmpDir,
    tmpDir.replace(/\\/g, '/'),
    tmpDir.replace(/\//g, '\\')
  ]);
  for (const variant of variants) {
    if (!variant) continue;
    const escaped = variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escaped + '[\\\\/]?', 'gi'), '');
  }
  return out;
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

  const includePattern = /^\s*#\s*(?:include|include_next|import)\s*[<"]([^>"]+)[>"]/gm;
  let match;
  while ((match = includePattern.exec(code)) !== null) {
    const target = match[1].trim();
    if (
      target.startsWith('/') ||
      target.startsWith('\\') ||
      /^[a-zA-Z]:/.test(target) ||
      target.includes('..')
    ) {
      return `Blocked unsafe #include path: "${target}". Absolute paths and ".." segments are not permitted.`;
    }
  }

  return null;
}

function execCommand(cmd, args, cwd, timeoutMs = COMPILE_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });

    const stdoutChunks = [];
    const stderrChunks = [];
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore if already exited
      }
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

function countAssemblyInstructions(asmText) {
  const lines = normalizeText(asmText).split('\n');
  let count = 0;
  for (const rawLine of lines) {
    const withoutComment = rawLine.replace(/#.*$/, '').trim();
    if (!withoutComment) continue;
    if (withoutComment.startsWith('.') || withoutComment.startsWith('/')) continue;
    if (withoutComment.endsWith(':')) continue;
    count += 1;
  }
  return count;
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
    .update(`${lang}:${optLevel}:${code}`)
    .digest('hex');

  const cached = compileCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const compiler = lang === 'cpp' ? 'g++' : 'gcc';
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
          '-g',
          '-fverbose-asm',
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
    const [objdumpRes, objStat, asmRaw, entries] = await Promise.all([
      execCommand('objdump', ['-d', '-C', 'main.o'], tmpDir),
      fs.stat(objPath),
      fs.readFile(path.join(tmpDir, 'main.s'), 'utf8'),
      fs.readdir(tmpDir)
    ]);

    const treeFiles = [];
    let gimpleFile = null;
    let optimizedFile = null;
    let rtlFile = null;
    let optimizedDotFile = null;
    let cfgDotFile = null;

    for (const entry of entries) {
      if (entry.endsWith('.optimized.dot')) {
        optimizedDotFile = entry;
        continue;
      }
      if (entry.endsWith('.cfg.dot')) {
        cfgDotFile = entry;
        continue;
      }
      if (entry.endsWith('.dot')) continue;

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

    const [gimple, optimized, rtl, dotRaw, passesRaw] = await Promise.all([
      readSafe(gimpleFile),
      readSafe(optimizedFile),
      readSafe(rtlFile),
      readSafe(optimizedDotFile || cfgDotFile),
      Promise.all(
        treeFiles.map(async (item) => ({
          index: item.index,
          name: item.name,
          content: await readSafe(item.entry)
        }))
      )
    ]);

    const passes = passesRaw.filter((p) => p.content.trim().length > 0);
    const assembly = sanitizePaths(asmRaw, tmpDir);
    const disassembly = sanitizePaths(objdumpRes.stdout || objdumpRes.stderr, tmpDir);
    const preprocessed = sanitizePaths(preprocessRes.stdout, tmpDir);
    const cfg = dotRaw ? extractFunctionCfgs(dotRaw) : {};

    const result = {
      ok: true,
      preprocessed,
      gimple,
      optimized,
      rtl,
      assembly,
      disassembly,
      passes,
      cfg,
      stats: {
        asmInstructions: countAssemblyInstructions(assembly),
        objectBytes: objStat.size
      },
      errors: ''
    };

    compileCache.set(cacheKey, result);
    return result;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
