import { useEffect, useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import {
  describeInstruction,
  describeInstructionPair,
  describeSourceLine
} from '../data/glossary';
import { cleanGimpleLine, countLoopsInCfg } from '../lib/analysis';
import { parseDotCfg } from '../lib/dotParser';
import { explainCompileError } from '../lib/errorHelper';
import { TwoVoiceText } from './JargonText';

const PAIR_COLORS = [
  '#0F2B21',
  '#5D7A4E',
  '#C9573B',
  '#8C6E3B',
  '#3A6657',
  '#6E5744'
];

function detectLoopSourceLinesFromCfg(cfgObj, code) {
  const loopSrcLines = new Set();
  if (!cfgObj || !code) return loopSrcLines;
  const srcLines = code.replace(/\r\n/g, '\n').split('\n');

  for (const dot of Object.values(cfgObj)) {
    const g = parseDotCfg(dot);
    if (!g || g.loopCount === 0) continue;
    const loopNodeIds = new Set();
    for (const e of g.edges) {
      if (e.isBackEdge) {
        loopNodeIds.add(e.source);
        loopNodeIds.add(e.target);
      }
    }
    const loopTokens = new Set();
    for (const n of g.nodes) {
      if (!loopNodeIds.has(n.id)) continue;
      for (const line of n.lines || []) {
        const cleaned = cleanGimpleLine(line);
        for (const m of cleaned.matchAll(/\b([A-Za-z_]\w*)\b/g)) {
          if (!['if', 'else', 'jump', 'to', 'next', 'step', 'return', 'pick', 'value', 'PHI', 'temp'].includes(m[1])) {
            loopTokens.add(m[1]);
          }
        }
      }
    }

    srcLines.forEach((raw, idx) => {
      const t = raw.trim();
      if (!t || t === '{' || t === '}') return;
      if (/\b(?:for|while)\s*\(/.test(t)) {
        loopSrcLines.add(idx + 1);
        return;
      }
      if (/^[A-Za-z_]\w*\s*(?:\+=|-=|\*=|\/=|\+\+|--|=)/.test(t)) {
        for (const tok of loopTokens) {
          if (new RegExp(`\\b${tok}\\b`).test(t)) {
            loopSrcLines.add(idx + 1);
            return;
          }
        }
      }
    });
  }
  return loopSrcLines;
}

function groupBelongsToLoop(group, loopSrcLines, cfgLoopCount) {
  if (!cfgLoopCount) return false;
  if (group.sourceLine > 0 && loopSrcLines.has(group.sourceLine)) return true;
  // Also check if assembly instructions in this group end in a conditional backward jump or follow a loop label with cmp+jle/jl/jne
  const instrs = group.instructions || [];
  const hasLoopJump = instrs.some((ins) => /^(?:jle|jl|jge|jg|jne|jnz)\s+\.L\d+/i.test(ins.trim()));
  const hasCmp = instrs.some((ins) => /^(?:cmp|test)[bwlq]?\b/i.test(ins.trim()));
  if (hasLoopJump && hasCmp && group.sourceLine > 0) return true;
  return false;
}

function CodeToAsmMapper({
  sourceLines,
  groups,
  highlightedLine,
  highlightedLines,
  onHoverSourceLine,
  loopSrcLines,
  cfgLoopCount
}) {
  const [hoveredKey, setHoveredKey] = useState(null);
  const [showAllGroups, setShowAllGroups] = useState(false);

  const MAX_GROUPS = 16;
  const isTruncated = groups.length > MAX_GROUPS && !showAllGroups;
  const visibleGroups = isTruncated ? groups.slice(0, MAX_GROUPS) : groups;
  const hlSet = useMemo(() => new Set(highlightedLines || []), [highlightedLines]);

  return (
    <div className="px-6 py-4">
      <div className="border-b hairline-cream pb-3">
        <p className="font-sans text-small text-[#55635A]">
          Your source line, what it means in plain English, and the CPU instructions GCC emitted. Hover any row or editor line to highlight the match.
        </p>
      </div>

      <div className="divide-y hairline-cream">
        {visibleGroups.map((group, idx) => {
          const color = PAIR_COLORS[idx % PAIR_COLORS.length];
          const srcIdx = group.sourceLine > 0 ? group.sourceLine - 1 : -1;
          const srcText =
            srcIdx >= 0 && srcIdx < sourceLines.length
              ? sourceLines[srcIdx].trim() || '(blank line)'
              : 'Function setup';
          const englishSummary = describeSourceLine(srcText, group.sourceLine, group.instructions);
          const matchKey = `${idx}-${group.sourceLine}`;
          const isHighlighted =
            hoveredKey === matchKey ||
            (highlightedLine && group.sourceLine === highlightedLine) ||
            (group.sourceLine > 0 && hlSet.has(group.sourceLine));
          const inLoop = groupBelongsToLoop(group, loopSrcLines, cfgLoopCount);

          return (
            <div
              key={matchKey}
              onMouseEnter={() => {
                setHoveredKey(matchKey);
                if (group.sourceLine > 0) onHoverSourceLine?.(group.sourceLine);
              }}
              onMouseLeave={() => {
                setHoveredKey(null);
                onHoverSourceLine?.(null);
              }}
              className={`grid grid-cols-1 gap-3 px-2 py-3.5 transition-colors lg:grid-cols-12 ${
                isHighlighted
                  ? 'bg-[#DDE3D0]/85'
                  : inLoop
                    ? 'bg-[#E9E4CE]/70 hover:bg-[#DDE3D0]/65'
                    : 'hover:bg-[#F1EDE0]/70'
              }`}
            >
              {/* Column 1: C Source line */}
              <div
                className="flex flex-col gap-1 border-l-2 pl-3 lg:col-span-4"
                style={{ borderLeftColor: color }}
              >
                <div className="flex items-start gap-2.5">
                  <span className="mono-label mt-0.5 shrink-0 text-[#55635A]">
                    {group.sourceLine > 0 ? `L${group.sourceLine}` : 'SETUP'}
                  </span>
                  <code className="break-words font-mono text-code leading-relaxed text-[#111A14]">
                    {srcText}
                  </code>
                </div>
                {inLoop && (
                  <span className="w-fit rounded-[6px] border border-[#C5CCB6] bg-[#DDE3D0] px-2 py-0.5 font-mono text-label font-medium text-[#0F2B21]">
                    This part repeats
                  </span>
                )}
              </div>

              {/* Column 2: Plain-English sentence */}
              <div className="font-sans text-small leading-relaxed text-[#111A14] lg:border-l lg:border-[#CFCABA] lg:pl-4 lg:col-span-3">
                {englishSummary}
              </div>

              {/* Column 3: Assembly instructions + meanings */}
              <div
                className="space-y-1.5 border-l-2 pl-3 lg:col-span-5"
                style={{ borderLeftColor: color }}
              >
                {group.instructions.map((instr, iIdx) => {
                  const pairMeaning =
                    iIdx > 0
                      ? describeInstructionPair(group.instructions[iIdx - 1], instr)
                      : '';
                  const meaning = pairMeaning || describeInstruction(instr);
                  return (
                    <div
                      key={iIdx}
                      className="flex flex-wrap items-baseline justify-between gap-2"
                    >
                      <code className="font-mono text-code text-[#111A14]">
                        {instr}
                      </code>
                      {meaning && (
                        <span className="font-sans text-label text-[#55635A]">
                          {meaning}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {groups.length > MAX_GROUPS && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => setShowAllGroups((v) => !v)}
            className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-4 py-2 font-mono text-label text-[#111A14] hover:bg-[#DDE3D0]"
          >
            {showAllGroups ? 'Show fewer rows' : `Show all (${groups.length} groups)`}
          </button>
        </div>
      )}
    </div>
  );
}

export function StageSimpleWordsBox({
  stage,
  hasPrev = false,
  hasNext = false,
  onPrevStage,
  onNextStage
}) {
  return (
    <div className="tile-cream px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <span className="font-mono text-label uppercase tracking-[0.08em] text-[#4A5A50]">
            ({stage.num})
          </span>
          <span className="font-serif text-h3 text-[#111A14]">{stage.plain}</span>
          <span className="font-mono text-label text-[#4A5A50]">{stage.tech}</span>
        </div>
        {(onPrevStage || onNextStage) && (
          <div className="flex items-center gap-1.5 font-mono text-label">
            <button
              type="button"
              onClick={onPrevStage}
              disabled={!hasPrev}
              aria-label="Previous compiler stage"
              className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-2.5 py-1 text-[#111A14] transition-colors hover:bg-[#DDE3D0] disabled:opacity-35"
            >
              ← Prev
            </button>
            <button
              type="button"
              onClick={onNextStage}
              disabled={!hasNext}
              aria-label="Next compiler stage"
              className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-2.5 py-1 text-[#111A14] transition-colors hover:bg-[#DDE3D0] disabled:opacity-35"
            >
              Next →
            </button>
          </div>
        )}
      </div>

      <p className="mt-2 font-serif text-h3 leading-snug text-[#111A14] sm:text-h2">
        <TwoVoiceText text={stage.sentence} />
      </p>
    </div>
  );
}

function buildGccCommandForStage(stageId, lang, optLevel) {
  const compiler = lang === 'cpp' ? 'g++' : 'gcc';
  const file = lang === 'cpp' ? 'main.cpp' : 'main.c';
  const opt = `-${optLevel || 'O0'}`;
  switch (stageId) {
    case 'source':
      return '';
    case 'preprocessed':
      return `${compiler} ${opt} -E ${file}`;
    case 'gimple':
      return `${compiler} ${opt} -c -fdump-tree-gimple ${file}`;
    case 'rtl':
      return `${compiler} ${opt} -c -fdump-rtl-expand ${file}`;
    case 'assembly':
      return `${compiler} ${opt} -S ${file}`;
    case 'disassembly':
      return `${compiler} ${opt} -c ${file} -o main.o && objdump -d -C main.o`;
    default:
      return '';
  }
}

export function StageOutputTile({
  stage,
  code,
  lang = 'c',
  compileResult,
  loading,
  slowLoading,
  errorText,
  highlightedLine,
  highlightedLines,
  onHoverSourceLine,
  optLevel,
  o0AssemblyClean,
  justCompiled = false,
  onCopyShareLink
}) {
  const sectionRef = useRef(null);
  const [showRaw, setShowRaw] = useState(false);
  const [showMachineBytes, setShowMachineBytes] = useState(false);
  const [showObjectTech, setShowObjectTech] = useState(false);
  const [showO0Ghost, setShowO0Ghost] = useState(false);
  const [wipePercent, setWipePercent] = useState(50);
  const [asmViewMode, setAsmViewMode] = useState('mapped');
  const [showAllLines, setShowAllLines] = useState(false);
  const [showRawGccError, setShowRawGccError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [savingImage, setSavingImage] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const friendlyError = useMemo(
    () => (errorText ? explainCompileError(errorText) : null),
    [errorText]
  );

  useEffect(() => {
    setShowRawGccError(false);
  }, [errorText]);

  const allowRawToggle =
    stage.id === 'preprocessed' ||
    stage.id === 'gimple' ||
    stage.id === 'rtl' ||
    stage.id === 'assembly' ||
    stage.id === 'disassembly';

  const outputText = useMemo(() => {
    if (!stage) return '';
    if (stage.id === 'source') return code;
    if (!compileResult?.ok) return '';
    if (stage.id === 'disassembly') {
      if (showRaw) return compileResult.disassembly || '';
      if (showMachineBytes) return compileResult.disassemblyClean || compileResult.disassembly || '';
      return compileResult.disassemblyNoBytes || compileResult.disassemblyClean || '';
    }
    if (!showRaw && stage.cleanField && compileResult[stage.cleanField]) {
      return compileResult[stage.cleanField];
    }
    return compileResult[stage.apiField] || '';
  }, [stage, code, compileResult, showRaw, showMachineBytes]);

  const lines = useMemo(() => {
    if (!outputText) return [];
    return outputText.split('\n');
  }, [outputText]);

  const activeLineSet = useMemo(
    () => new Set(lines.map((l) => l.trim()).filter(Boolean)),
    [lines]
  );
  const o0LineSet = useMemo(
    () =>
      new Set(
        (o0AssemblyClean || '')
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
      ),
    [o0AssemblyClean]
  );

  useEffect(() => {
    setShowAllLines(false);
  }, [stage.id, outputText]);

  const sourceLines = useMemo(() => (code || '').split('\n'), [code]);

  const asmGroups = useMemo(() => {
    if (stage.id !== 'assembly' || !compileResult?.ok) return [];
    return compileResult.asmLineGroups || [];
  }, [stage.id, compileResult]);

  const cfgLoopCount = useMemo(
    () => (compileResult?.ok ? countLoopsInCfg(compileResult.cfg) : 0),
    [compileResult]
  );

  const loopSrcLines = useMemo(
    () => (stage.id === 'assembly' && compileResult?.ok ? detectLoopSourceLinesFromCfg(compileResult.cfg, code) : new Set()),
    [stage.id, compileResult, code]
  );

  const displayedCount =
    stage.id === 'assembly' && !showRaw && asmViewMode === 'mapped' && asmGroups.length > 0
      ? asmGroups.reduce((acc, g) => acc + g.instructions.length, 0)
      : lines.length;

  async function handleCopy() {
    if (!outputText) return;
    try {
      await navigator.clipboard.writeText(outputText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  function handleDownloadText() {
    if (!outputText) return;
    const ext = stage.id === 'assembly' ? 's' : 'txt';
    const blob = new Blob([outputText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gcc-lens-${stage.id}-${optLevel || 'O0'}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCopyCommand(cmd) {
    if (!cmd) return;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  async function handleSaveImage() {
    if (!sectionRef.current || savingImage) return;
    setSavingImage(true);
    try {
      const dataUrl = await toPng(sectionRef.current, {
        backgroundColor: '#F1EDE0',
        pixelRatio: 2
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `gcc-lens-${stage.id}-${optLevel || 'O0'}.png`;
      a.click();
    } catch {
      // Canvas export unavailable
    } finally {
      setSavingImage(false);
    }
  }

  const isObjectCard =
    stage.id === 'disassembly' && !loading && !errorText && compileResult?.ok;

  const MAX_LINES = 60;

  const stageLabel = stage.plain;
  const gccCommand = buildGccCommandForStage(stage.id, lang, optLevel);

  return (
    <section
      ref={sectionRef}
      id="stage-results"
      aria-label={`${stageLabel} output`}
      className={`tile-paper flex h-full scroll-mt-24 flex-col justify-between overflow-hidden transition-all duration-300 ${
        justCompiled ? 'ring-2 ring-[#CDF25A]' : ''
      }`}
    >
      <div className="border-b hairline-cream px-5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="mono-label text-[#4A5A50]">
              ({stage.num})
            </span>
            <span className="font-serif text-h3 text-[#111A14]">{stage.plain}</span>
            <span className="font-mono text-label text-[#4A5A50]">{stage.tech}</span>
            {displayedCount > 0 && !isObjectCard && (
              <span className="tag-chip border hairline-cream text-[#55635A]">
                {displayedCount} {displayedCount === 1 ? 'line' : 'lines'}
              </span>
            )}
          </div>

        <div className="flex flex-wrap items-center gap-2">
          {stage.id === 'assembly' && !showRaw && asmGroups.length > 0 && (
            <div
              role="group"
              aria-label="Assembly display layout"
              className="inline-flex rounded-[10px] border hairline-cream bg-[#F1EDE0] p-0.5"
            >
              <button
                type="button"
                onClick={() => setAsmViewMode('mapped')}
                aria-pressed={asmViewMode === 'mapped'}
                className={`rounded-[8px] px-2.5 py-1 font-mono text-label ${
                  asmViewMode === 'mapped'
                    ? 'bg-[#0F2B21] text-[#CDF25A]'
                    : 'text-[#55635A] hover:text-[#111A14]'
                }`}
              >
                3-Column Guide
              </button>
              <button
                type="button"
                onClick={() => setAsmViewMode('list')}
                aria-pressed={asmViewMode === 'list'}
                className={`rounded-[8px] px-2.5 py-1 font-mono text-label ${
                  asmViewMode === 'list'
                    ? 'bg-[#0F2B21] text-[#CDF25A]'
                    : 'text-[#55635A] hover:text-[#111A14]'
                }`}
              >
                List
              </button>
            </div>
          )}

          {stage.id === 'assembly' && !showRaw && optLevel && optLevel !== 'O0' && o0AssemblyClean && (
            <button
              type="button"
              onClick={() => setShowO0Ghost((v) => !v)}
              aria-pressed={showO0Ghost}
              className={`rounded-[10px] border px-3 py-1.5 font-mono text-label transition-colors ${
                showO0Ghost
                  ? 'border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]'
                  : 'border-[#CFCABA] bg-[#F7F4EA] text-[#111A14] hover:bg-[#F1EDE0]'
              }`}
            >
              {showO0Ghost ? 'Hide wipe slider' : 'Before / after slider'}
            </button>
          )}

          {stage.id === 'disassembly' && showObjectTech && !showRaw && (
            <button
              type="button"
              onClick={() => setShowMachineBytes((v) => !v)}
              aria-pressed={showMachineBytes}
              className={`rounded-[10px] border px-3 py-1.5 font-mono text-label transition-colors ${
                showMachineBytes
                  ? 'border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]'
                  : 'border-[#CFCABA] bg-[#F7F4EA] text-[#111A14] hover:bg-[#F1EDE0]'
              }`}
            >
              {showMachineBytes ? 'Hide machine bytes' : 'Show machine bytes'}
            </button>
          )}

          {allowRawToggle && (
            <div
              role="group"
              aria-label="Output view mode"
              className="inline-flex rounded-[10px] border hairline-cream bg-[#F1EDE0] p-0.5"
            >
              {[
                { raw: false, label: 'Guide' },
                { raw: true, label: 'Raw' }
              ].map((opt) => {
                const selected = showRaw === opt.raw;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setShowRaw(opt.raw)}
                    aria-pressed={selected}
                    className={`rounded-[8px] px-2.5 py-1 font-mono text-label transition-colors ${
                      selected
                        ? 'bg-[#0F2B21] text-[#CDF25A]'
                        : 'text-[#55635A] hover:text-[#111A14]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={handleCopy}
            disabled={!outputText}
            aria-label="Copy stage output"
            className="h-9 rounded-[10px] border hairline-cream px-3 font-mono text-label uppercase text-[#111A14] transition-colors hover:bg-[#F1EDE0] disabled:opacity-40"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              aria-label="More output actions"
              className="h-9 rounded-[10px] border hairline-cream px-3 font-mono text-label uppercase text-[#111A14] transition-colors hover:bg-[#F1EDE0]"
            >
              More
            </button>
            {moreOpen && (
              <div
                role="menu"
                onMouseLeave={() => setMoreOpen(false)}
                className="absolute right-0 top-full z-40 mt-2 flex w-52 flex-col gap-1 rounded-[12px] border border-[#CFCABA] bg-[#F7F4EA] p-1.5"
              >
                {outputText && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false);
                      handleDownloadText();
                    }}
                    className="rounded-[8px] px-3 py-2 text-left font-mono text-label text-[#111A14] hover:bg-[#E7ECDD]"
                  >
                    {stage.id === 'assembly' ? 'Save .S' : 'Save .txt'}
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  disabled={savingImage}
                  onClick={() => {
                    setMoreOpen(false);
                    handleSaveImage();
                  }}
                  className="rounded-[8px] px-3 py-2 text-left font-mono text-label text-[#111A14] hover:bg-[#E7ECDD] disabled:opacity-40"
                >
                  {savingImage ? 'Saving...' : 'Save image'}
                </button>
                {onCopyShareLink && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false);
                      onCopyShareLink();
                    }}
                    className="rounded-[8px] px-3 py-2 text-left font-mono text-label text-[#111A14] hover:bg-[#E7ECDD]"
                  >
                    Copy share link
                  </button>
                )}
                {gccCommand && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false);
                      handleCopyCommand(gccCommand);
                    }}
                    className="rounded-[8px] px-3 py-2 text-left font-mono text-label text-[#111A14] hover:bg-[#E7ECDD]"
                  >
                    Copy GCC command
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        </div>
        <p className="mt-1.5 font-sans text-small text-[#55635A]">
          <TwoVoiceText text={stage.sentence} />
        </p>
      </div>

      {loading && (
        <div className="space-y-3 p-6">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#CFCABA] border-t-[#0F2B21]"
            />
            <span className="mono-label text-[#55635A]">
              {slowLoading ? 'Waking the compiler...' : 'Compiling...'}
            </span>
          </div>
          <div className="space-y-2 pt-1">
            <div className="h-4 w-3/4 animate-pulse rounded bg-[#E6E0CE]" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-[#E6E0CE]" />
          </div>
        </div>
      )}

      {!loading && errorText && friendlyError && stage.id !== 'source' && (
        <div
          role="alert"
          className="m-5 rounded-[12px] border border-[#CFCABA] border-l-4 border-l-[#C9573B] bg-[#F1EDE0] p-6"
        >
          <span className="mono-label text-[#C9573B]">Compile Error</span>
          <h3 className="mt-1 font-serif text-h2 text-[#111A14]">{friendlyError.title}</h3>
          <p className="mt-2 font-sans text-body leading-relaxed text-[#111A14]">
            {friendlyError.plain}
          </p>

          <div className="mt-3.5 rounded-[10px] border hairline-sage bg-[#DDE3D0]/85 px-4 py-3">
            <span className="mono-label text-[#0F2B21]">How to fix</span>
            <p className="mt-1 font-sans text-small leading-relaxed text-[#111A14]">
              {friendlyError.hint}
            </p>
          </div>

          <div className="mt-4">
            <button
              type="button"
              onClick={() => setShowRawGccError((v) => !v)}
              aria-expanded={showRawGccError}
              className="rounded-[10px] border hairline-cream bg-[#F7F4EA] px-3.5 py-2 font-mono text-label text-[#111A14] hover:bg-[#DDE3D0]"
            >
              {showRawGccError ? "Hide GCC's message" : "Show GCC's message"}
            </button>
            {showRawGccError && (
              <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-[10px] border hairline-cream bg-[#F7F4EA] p-4 font-mono text-label leading-relaxed text-[#111A14]">
                {errorText}
              </pre>
            )}
          </div>
        </div>
      )}

      {!loading && !errorText && !outputText && stage.id !== 'source' && (
        <div className="px-6 py-8 text-center">
          <p className="font-serif text-h2 text-[#111A14]">
            Ready to compile your code.
          </p>
          <p className="mt-1.5 font-sans text-body text-[#55635A]">
            Pick an example above or press Compile to inspect this stage.
          </p>
        </div>
      )}

      {isObjectCard && (
        <div className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border hairline-cream bg-[#F1EDE0]/70 p-5">
            <div>
              <h3 className="font-serif text-h2 text-[#111A14]">
                This is the final file the computer runs
              </h3>
              <p className="mt-1 font-sans text-body text-[#55635A]">
                All of your code has been packed into compact machine numbers inside the object file.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-[10px] border hairline-cream bg-[#F7F4EA] px-4 py-2.5">
                <span className="mono-label text-[#55635A]">Program size</span>
                <div className="font-serif text-h2 italic text-[#0F2B21]">
                  {compileResult.stats?.textBytes ?? compileResult.stats?.objectBytes ?? 0} B
                </div>
              </div>
              <div className="rounded-[10px] border hairline-cream bg-[#F7F4EA] px-4 py-2.5">
                <span className="mono-label text-[#55635A]">Instructions</span>
                <div className="font-serif text-h2 italic text-[#0F2B21]">
                  {compileResult.stats?.asmInstructions ?? 0}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowObjectTech((v) => !v)}
                aria-expanded={showObjectTech}
                className="rounded-[10px] border hairline-cream bg-[#F7F4EA] px-3.5 py-2 font-mono text-label text-[#111A14] hover:bg-[#DDE3D0]"
              >
                {showObjectTech ? 'Hide disassembly' : 'See disassembly'}
              </button>
            </div>
          </div>

          {showObjectTech && (
            <div className="mt-4 rounded-[10px] border hairline-cream bg-[#F7F4EA] px-3 py-3">
              <table className="w-full border-collapse font-mono text-code leading-code">
                <tbody>
                  {(lines.length > MAX_LINES && !showAllLines ? lines.slice(0, MAX_LINES) : lines).map((line, idx) => (
                    <tr key={idx} className="hover:bg-[#F1EDE0]">
                      <td className="w-10 select-none pr-3 text-right align-top text-[#55635A]">
                        {idx + 1}
                      </td>
                      <td className="whitespace-pre-wrap break-all pr-4 text-[#111A14]">{line || ' '}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {lines.length > MAX_LINES && (
                <div className="mt-3 flex justify-center border-t hairline-cream pt-3">
                  <button
                    type="button"
                    onClick={() => setShowAllLines((v) => !v)}
                    className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-4 py-1.5 font-mono text-label text-[#111A14] hover:bg-[#DDE3D0]"
                  >
                    {showAllLines ? `Show first ${MAX_LINES} lines` : `Show all (${lines.length} lines)`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!loading &&
        stage.id === 'assembly' &&
        !showRaw &&
        showO0Ghost &&
        optLevel !== 'O0' &&
        o0AssemblyClean &&
        !errorText && (
          <div className="border-b hairline-cream bg-[#F1EDE0]/55 p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="mono-label text-[#55635A]">
                  Before / After Wipe Slider
                </span>
                <span className="tag-chip border hairline-cream bg-[#F7F4EA] text-[#111A14]">
                  Left: -O0 ({wipePercent}%) · Right: -{optLevel} ({100 - wipePercent}%)
                </span>
              </div>
              <div className="flex items-center gap-2 font-mono text-label">
                <button
                  type="button"
                  onClick={() => setWipePercent(100)}
                  className="rounded-[8px] border hairline-cream bg-[#F7F4EA] px-2.5 py-1 text-[#111A14] hover:bg-[#DDE3D0]"
                >
                  All -O0
                </button>
                <button
                  type="button"
                  onClick={() => setWipePercent(50)}
                  className="rounded-[8px] border hairline-cream bg-[#F7F4EA] px-2.5 py-1 text-[#111A14] hover:bg-[#DDE3D0]"
                >
                  50 / 50
                </button>
                <button
                  type="button"
                  onClick={() => setWipePercent(0)}
                  className="rounded-[8px] border hairline-cream bg-[#F7F4EA] px-2.5 py-1 text-[#111A14] hover:bg-[#DDE3D0]"
                >
                  All -{optLevel}
                </button>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-[12px] border border-[#CFCABA] bg-[#F7F4EA]">
              {/* Base right pane: optimized level */}
              <div className="p-4">
                <div className="mb-2 flex items-center justify-between border-b hairline-cream pb-2">
                  <span className="mono-label text-[#0F2B21]">After (-{optLevel})</span>
                  <span className="font-mono text-label text-[#0F2B21]">
                    {lines.length} lines
                  </span>
                </div>
                <pre className="whitespace-pre-wrap font-mono text-label leading-relaxed">
                  {lines.map((line, i) => {
                    const trimmed = line.trim();
                    const added = trimmed && !trimmed.endsWith(':') && !o0LineSet.has(trimmed);
                    return (
                      <div
                        key={i}
                        className={
                          added
                            ? 'border-l-4 border-l-[#0F2B21] bg-[#E4EBD6] px-2 text-[#111A14]'
                            : 'px-2 text-[#111A14]'
                        }
                      >
                        {added ? `+ ${line}` : `  ${line}`}
                      </div>
                    );
                  })}
                </pre>
              </div>

              {/* Top clipped left pane: -O0 baseline */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[#EFEBE0] p-4"
                style={{ clipPath: `inset(0 ${100 - wipePercent}% 0 0)` }}
              >
                <div className="mb-2 flex items-center justify-between border-b border-[#CFCABA] pb-2">
                  <span className="mono-label text-[#9E3F27]">Before (-O0)</span>
                  <span className="font-mono text-label text-[#55635A]">
                    {o0AssemblyClean.split('\n').length} lines
                  </span>
                </div>
                <pre className="whitespace-pre-wrap font-mono text-label leading-relaxed">
                  {o0AssemblyClean.split('\n').map((line, i) => {
                    const trimmed = line.trim();
                    const removed = trimmed && !trimmed.endsWith(':') && !activeLineSet.has(trimmed);
                    return (
                      <div
                        key={i}
                        className={
                          removed
                            ? 'border-l-4 border-dashed border-l-[#C9573B] bg-[#F3DFD9] px-2 text-[#111A14]'
                            : 'px-2 text-[#3A4740]'
                        }
                      >
                        {removed ? `- ${line}` : `  ${line}`}
                      </div>
                    );
                  })}
                </pre>
              </div>

              {/* Vertical divider line */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 w-[2px] bg-[#0F2B21]"
                style={{ left: `${wipePercent}%` }}
              />
            </div>

            <div className="mt-3 flex items-center gap-3">
              <span className="font-mono text-label text-[#55635A]">-O0</span>
              <input
                type="range"
                aria-label="Drag divider to compare before and after assembly"
                min={0}
                max={100}
                value={wipePercent}
                onChange={(e) => setWipePercent(Number(e.target.value))}
                className="w-full cursor-ew-resize accent-[#0F2B21]"
              />
              <span className="font-mono text-label text-[#0F2B21]">-{optLevel}</span>
            </div>
          </div>
        )}

      {!loading &&
        stage.id === 'assembly' &&
        !showRaw &&
        asmViewMode === 'mapped' &&
        !errorText &&
        asmGroups.length > 0 && (
          <CodeToAsmMapper
            sourceLines={sourceLines}
            groups={asmGroups}
            highlightedLine={highlightedLine}
            highlightedLines={highlightedLines}
            onHoverSourceLine={onHoverSourceLine}
            loopSrcLines={loopSrcLines}
            cfgLoopCount={cfgLoopCount}
          />
        )}

      {!loading &&
        !isObjectCard &&
        (stage.id === 'source' ||
          (!errorText &&
            outputText &&
            !(stage.id === 'assembly' && !showRaw && asmViewMode === 'mapped' && asmGroups.length > 0))) && (
          <div className="overflow-x-auto bg-[#F7F4EA] px-3 py-3">
            <table className="w-full border-collapse font-mono text-code leading-code">
              <tbody>
                {(lines.length > MAX_LINES && !showAllLines ? lines.slice(0, MAX_LINES) : lines).map((line, idx) => (
                  <tr key={idx} className="hover:bg-[#F1EDE0]">
                    <td className="w-10 select-none pr-3 text-right align-top text-[#55635A]">
                      {idx + 1}
                    </td>
                    <td className="whitespace-pre-wrap break-all pr-4 text-[#111A14]">{line || ' '}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {lines.length > MAX_LINES && (
              <div className="mt-3 flex justify-center border-t hairline-cream pt-3">
                <button
                  type="button"
                  onClick={() => setShowAllLines((v) => !v)}
                  className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-4 py-1.5 font-mono text-label text-[#111A14] hover:bg-[#DDE3D0]"
                >
                  {showAllLines ? `Show first ${MAX_LINES} lines` : `Show all (${lines.length} lines)`}
                </button>
              </div>
            )}
          </div>
        )}

      {gccCommand && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t hairline-cream bg-[#F1EDE0]/65 px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono-label text-[#55635A]">GCC command</span>
            <code className="rounded-[6px] border hairline-cream bg-[#F7F4EA] px-2.5 py-1 font-mono text-label text-[#111A14]">
              {gccCommand}
            </code>
          </div>
          <button
            type="button"
            onClick={() => handleCopyCommand(gccCommand)}
            aria-label="Copy GCC command"
            className="rounded-[8px] border hairline-cream bg-[#F7F4EA] px-3 py-1 font-mono text-label text-[#111A14] transition-colors hover:bg-[#DDE3D0]"
          >
            {copiedCmd ? 'Copied command' : 'Copy command'}
          </button>
        </div>
      )}
    </section>
  );
}
