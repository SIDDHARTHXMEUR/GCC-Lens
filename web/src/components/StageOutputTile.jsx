import { useEffect, useMemo, useState } from 'react';
import {
  describeInstruction,
  describeInstructionPair,
  describeSourceLine
} from '../data/glossary';
import { JargonText } from './JargonText';

const PAIR_COLORS = [
  '#0F2B21',
  '#5D7A4E',
  '#C9573B',
  '#8C6E3B',
  '#3A6657',
  '#6E5744'
];

const ASM_OPCODE_RE = /^(movabs|mov|cmov|lea|add|sub|imul|mul|idiv|div|inc|dec|cmp|test|xor|and|or|not|neg|sal|shl|sar|shr|push|pop|call|ret|jmp|je|jne|jg|jge|jl|jle|ja|jae|jb|jbe|nop|cdq|cqo|cltq|leave|endbr64|pxor|movdqa|movups|paddd|set\w*)[bwlqsd]?\b/i;
const GIMPLE_KW_RE = /\b(if|else|goto|return|int|void|char|short|long|float|double|unsigned|signed|struct|const|static|set|insn|call_insn|jump_insn|note|code_label|barrier|parallel|reg|mem|plus|minus|mult|const_int)\b/;

function HighlightedCodeLine({ line, mode }) {
  if (!line) return ' ';
  if (mode === 'assembly') {
    const trimmed = line.trim();
    if (trimmed.endsWith(':')) {
      return <span className="font-medium text-[#A4432A]">{line}</span>;
    }
    const leadWs = line.match(/^\s*/)?.[0] || '';
    const tokens = trimmed.split(/(\s+|,|(?:\(|\)))/);
    let sawOpcode = false;
    return (
      <>
        {leadWs}
        {tokens.map((tok, i) => {
          if (!tok) return null;
          if (/^\s+$|^[,()]$/.test(tok)) {
            return <span key={i} className="text-[#55635A]">{tok}</span>;
          }
          if (!sawOpcode && ASM_OPCODE_RE.test(tok)) {
            sawOpcode = true;
            return <span key={i} className="font-semibold text-[#0F2B21]">{tok}</span>;
          }
          if (/^%[a-z0-9]+$/i.test(tok)) {
            return <span key={i} className="text-[#356352]">{tok}</span>;
          }
          if (/^\$-?(?:0x[0-9a-f]+|\d+)$/i.test(tok)) {
            return <span key={i} className="font-semibold text-[#111A14]">{tok}</span>;
          }
          if (/^\.L[\w.$]*$|^__?main$/i.test(tok)) {
            return <span key={i} className="font-medium text-[#A4432A]">{tok}</span>;
          }
          return <span key={i} className="text-[#111A14]">{tok}</span>;
        })}
      </>
    );
  }

  if (mode === 'gimple' || mode === 'rtl') {
    const trimmed = line.trim();
    if (trimmed.startsWith(';;') || trimmed.startsWith('//')) {
      return <span className="italic text-[#6A766D]">{line}</span>;
    }
    const parts = line.split(/(<bb\s+\d+>|\blabel_\d+\b|\b(?:0x[0-9a-f]+|-?\d+)\b|\b[A-Za-z_]\w*\b)/gi);
    return (
      <>
        {parts.map((part, i) => {
          if (!part) return null;
          if (/^<bb\s+\d+>$|^label_\d+$/i.test(part)) {
            return <span key={i} className="font-medium text-[#A4432A]">{part}</span>;
          }
          if (/^(?:0x[0-9a-f]+|-?\d+)$/i.test(part)) {
            return <span key={i} className="font-semibold text-[#111A14]">{part}</span>;
          }
          if (GIMPLE_KW_RE.test(part) && part.length <= 12 && /^[a-z_]+$/i.test(part)) {
            return <span key={i} className="font-medium text-[#0F2B21]">{part}</span>;
          }
          return <span key={i} className="text-[#111A14]">{part}</span>;
        })}
      </>
    );
  }

  return line;
}

function getErrorFixHint(errorText) {
  if (!errorText) return '';
  if (/expected\s+['"]?;['"]?/i.test(errorText)) {
    return 'A statement on or just above the marked line is missing a semicolon (;).';
  }
  if (/undeclared\s*\(first use|was not declared in this scope/i.test(errorText)) {
    return 'Check for a typo in the variable/function name, or declare it with a type (like int) before using it.';
  }
  if (/implicit declaration of function/i.test(errorText)) {
    return 'Include the matching standard header (for example #include <stdio.h>) or define the function above where it is called.';
  }
  if (/expected\s+['"]?\}['"]?|expected declaration or statement at end of input/i.test(errorText)) {
    return 'A curly brace { ... } is opened without a matching closing brace }.';
  }
  if (/expected\s+['"]?\)['"]?/i.test(errorText)) {
    return 'A parenthesis ( ... ) is missing its closing ) on the marked line.';
  }
  if (/too few arguments|too many arguments/i.test(errorText)) {
    return 'The number of values passed into the function call does not match its definition.';
  }
  if (/lvalue required/i.test(errorText)) {
    return 'You can only assign a value to a variable (use == instead of = when comparing inside an if).';
  }
  if (/division by zero/i.test(errorText)) {
    return 'Check the divisor — dividing by literal 0 is undefined in C and C++.';
  }
  return '';
}

function CodeToAsmMapper({
  sourceLines,
  groups,
  highlightedLine,
  highlightedLines,
  onHoverSourceLine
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
        <p className="font-sans text-sm text-[#55635A]">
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
              className={`grid grid-cols-1 gap-3 px-2 py-3.5 transition-colors md:grid-cols-12 ${
                isHighlighted ? 'bg-[#DDE3D0]/70' : 'hover:bg-[#F1EDE0]/70'
              }`}
            >
              {/* Source line + Plain-English meaning */}
              <div
                className="flex flex-col gap-1 border-l-2 pl-3 md:col-span-5"
                style={{ borderLeftColor: color }}
              >
                <div className="flex items-start gap-2">
                  <span className="mono-label mt-0.5 shrink-0 text-[#55635A]">
                    {group.sourceLine > 0 ? `L${group.sourceLine}` : 'SETUP'}
                  </span>
                  <code className="break-words font-mono text-[12.5px] leading-snug text-[#111A14]">
                    {srcText}
                  </code>
                </div>
                <p className="pl-0 font-sans text-xs leading-relaxed text-[#55635A]">
                  {englishSummary}
                </p>
              </div>

              {/* Assembly instructions + meanings */}
              <div
                className="space-y-1.5 border-l-2 pl-3 md:col-span-7"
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
                      className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5"
                    >
                      <code className="font-mono text-[12.5px]">
                        <HighlightedCodeLine line={instr} mode="assembly" />
                      </code>
                      {meaning && (
                        <span className="font-sans text-xs text-[#55635A]">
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
            className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-4 py-2 font-mono text-xs text-[#111A14] hover:bg-[#DDE3D0]"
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
    <div className="tile-sage px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="mono-label text-[#55635A]">
          Stage {stage.num} · Plain English
        </span>
        {(onPrevStage || onNextStage) && (
          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <button
              type="button"
              onClick={onPrevStage}
              disabled={!hasPrev}
              className="rounded-[8px] border border-[#C5CCB6] bg-[#F7F4EA] px-2.5 py-1 text-[#111A14] transition-colors hover:bg-[#F1EDE0] disabled:opacity-35"
            >
              &lt;- Prev
            </button>
            <button
              type="button"
              onClick={onNextStage}
              disabled={!hasNext}
              className="rounded-[8px] border border-[#C5CCB6] bg-[#F7F4EA] px-2.5 py-1 text-[#111A14] transition-colors hover:bg-[#F1EDE0] disabled:opacity-35"
            >
              Next -&gt;
            </button>
          </div>
        )}
      </div>
      <p className="mt-2 font-serif text-xl leading-snug text-[#111A14] sm:text-2xl">
        <JargonText text={stage.inSimpleWords} />
      </p>
      <p className="mt-2 font-sans text-sm leading-relaxed text-[#55635A]">
        {stage.explanation}
      </p>
    </div>
  );
}

export function StageOutputTile({
  stage,
  code,
  compileResult,
  loading,
  slowLoading,
  errorText,
  highlightedLine,
  highlightedLines,
  onHoverSourceLine,
  optLevel,
  o0AssemblyClean
}) {
  const [showRaw, setShowRaw] = useState(false);
  const [showMachineBytes, setShowMachineBytes] = useState(false);
  const [showObjectTech, setShowObjectTech] = useState(false);
  const [showO0Ghost, setShowO0Ghost] = useState(false);
  const [asmViewMode, setAsmViewMode] = useState('mapped');
  const [showAllLines, setShowAllLines] = useState(false);
  const [copied, setCopied] = useState(false);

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

  function handleDownloadAsm() {
    if (!outputText) return;
    const blob = new Blob([outputText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gcc-lens-${optLevel || 'O0'}.s`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const isObjectCard =
    stage.id === 'disassembly' && !loading && !errorText && compileResult?.ok;

  const MAX_LINES = 40;

  return (
    <section aria-label={`${stage.title} output`} className="tile-cream overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b hairline-cream px-5 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="mono-label text-[#55635A]">
            {stage.num} · {stage.title} Output
          </span>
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
                className={`rounded-[8px] px-2.5 py-1 font-mono text-xs ${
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
                className={`rounded-[8px] px-2.5 py-1 font-mono text-xs ${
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
              className={`rounded-[10px] border px-3 py-1.5 font-mono text-xs transition-colors ${
                showO0Ghost
                  ? 'border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]'
                  : 'border-[#CFCABA] bg-[#F7F4EA] text-[#111A14] hover:bg-[#F1EDE0]'
              }`}
            >
              {showO0Ghost ? 'Hide -O0 overlay' : 'Compare -O0'}
            </button>
          )}

          {stage.id === 'disassembly' && showObjectTech && !showRaw && (
            <button
              type="button"
              onClick={() => setShowMachineBytes((v) => !v)}
              aria-pressed={showMachineBytes}
              className={`rounded-[10px] border px-3 py-1.5 font-mono text-xs transition-colors ${
                showMachineBytes
                  ? 'border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]'
                  : 'border-[#CFCABA] bg-[#F7F4EA] text-[#111A14] hover:bg-[#F1EDE0]'
              }`}
            >
              {showMachineBytes ? 'Hide machine bytes' : 'Show machine bytes'}
            </button>
          )}

          {allowRawToggle && (
            <button
              type="button"
              onClick={() => setShowRaw((v) => !v)}
              aria-pressed={showRaw}
              className={`rounded-[10px] border px-3 py-1.5 font-mono text-xs transition-colors ${
                showRaw
                  ? 'border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]'
                  : 'border-[#CFCABA] bg-[#F7F4EA] text-[#111A14] hover:bg-[#F1EDE0]'
              }`}
            >
              {showRaw ? 'Showing raw' : 'Show raw output'}
            </button>
          )}

          {stage.id === 'assembly' && outputText && (
            <button
              type="button"
              onClick={handleDownloadAsm}
              aria-label="Download assembly .s file"
              className="rounded-[10px] border hairline-cream px-3 py-1.5 font-mono text-xs uppercase text-[#111A14] transition-colors hover:bg-[#F1EDE0]"
            >
              Save .s
            </button>
          )}

          <button
            type="button"
            onClick={handleCopy}
            disabled={!outputText}
            aria-label="Copy stage output"
            className="rounded-[10px] border hairline-cream px-3 py-1.5 font-mono text-xs uppercase text-[#111A14] transition-colors hover:bg-[#F1EDE0] disabled:opacity-40"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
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

      {!loading && errorText && stage.id !== 'source' && (() => {
        const hint = getErrorFixHint(errorText);
        return (
          <div className="m-5 rounded-[10px] border border-[#CFCABA] border-l-4 border-l-[#C9573B] bg-[#F1EDE0] p-5">
            <p className="mono-label text-[#111A14]">GCC could not compile this code</p>
            {hint ? (
              <p className="mt-2 rounded-[8px] border border-[#E2C2B8] bg-[#F7F4EA] px-3 py-2 font-sans text-sm leading-relaxed text-[#111A14]">
                <strong className="font-medium text-[#9E3F27]">How to fix:</strong> {hint}
              </p>
            ) : (
              <p className="mt-1 font-sans text-base text-[#55635A]">
                Check the line marked in red inside the code editor, fix the typo, and click Compile.
              </p>
            )}
            <pre className="mt-3 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-[#55635A]">
              {errorText}
            </pre>
          </div>
        );
      })()}

      {!loading && !errorText && !outputText && stage.id !== 'source' && (
        <div className="px-6 py-8 text-center">
          <p className="font-serif text-2xl text-[#111A14]">
            Ready to compile your code.
          </p>
          <p className="mt-1.5 font-sans text-base text-[#55635A]">
            Pick an example above or press Compile to inspect this stage.
          </p>
        </div>
      )}

      {isObjectCard && (
        <div className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border hairline-cream bg-[#F1EDE0]/70 p-5">
            <div>
              <h3 className="font-serif text-2xl text-[#111A14]">
                This is the final file the computer runs
              </h3>
              <p className="mt-1 font-sans text-base text-[#55635A]">
                All of your code has been packed into compact machine numbers inside the object file.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-[10px] border hairline-cream bg-[#F7F4EA] px-4 py-2.5">
                <span className="mono-label text-[#55635A]">Program size</span>
                <div className="font-serif text-3xl italic text-[#0F2B21]">
                  {compileResult.stats?.textBytes ?? compileResult.stats?.objectBytes ?? 0} B
                </div>
              </div>
              <div className="rounded-[10px] border hairline-cream bg-[#F7F4EA] px-4 py-2.5">
                <span className="mono-label text-[#55635A]">Instructions</span>
                <div className="font-serif text-3xl italic text-[#0F2B21]">
                  {compileResult.stats?.asmInstructions ?? 0}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowObjectTech((v) => !v)}
                aria-expanded={showObjectTech}
                className="rounded-[10px] border hairline-cream bg-[#F7F4EA] px-3.5 py-2 font-mono text-xs text-[#111A14] hover:bg-[#DDE3D0]"
              >
                {showObjectTech ? 'Hide disassembly' : 'See disassembly'}
              </button>
            </div>
          </div>

          {showObjectTech && (
            <div className="mt-4 rounded-[10px] border hairline-cream bg-[#F7F4EA] px-3 py-3">
              <table className="w-full border-collapse font-mono text-[12.5px] leading-[1.65]">
                <tbody>
                  {(lines.length > MAX_LINES && !showAllLines ? lines.slice(0, MAX_LINES) : lines).map((line, idx) => (
                    <tr key={idx} className="hover:bg-[#F1EDE0]">
                      <td className="w-10 select-none pr-3 text-right align-top text-[#55635A]">
                        {idx + 1}
                      </td>
                      <td className="whitespace-pre-wrap break-all pr-4 text-[#111A14]">
                      <HighlightedCodeLine
                        line={line}
                        mode={
                          showRaw
                            ? 'plain'
                            : stage.id === 'assembly'
                              ? 'assembly'
                              : stage.id === 'gimple'
                                ? 'gimple'
                                : stage.id === 'rtl'
                                  ? 'rtl'
                                  : 'plain'
                        }
                      />
                    </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {lines.length > MAX_LINES && (
                <div className="mt-3 flex justify-center border-t hairline-cream pt-3">
                  <button
                    type="button"
                    onClick={() => setShowAllLines((v) => !v)}
                    className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-4 py-1.5 font-mono text-xs text-[#111A14] hover:bg-[#DDE3D0]"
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
          <div className="grid grid-cols-1 divide-y divide-[#CFCABA] border-b hairline-cream bg-[#F1EDE0]/45 md:grid-cols-2 md:divide-x md:divide-y-0">
            <div className="p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="mono-label text-[#55635A]">Without optimization (-O0)</span>
                <span className="font-mono text-[11px] text-[#9E3F27]">red = removed</span>
              </div>
              <pre className="whitespace-pre-wrap font-mono text-[12px] leading-relaxed">
                {o0AssemblyClean.split('\n').map((line, i) => {
                  const trimmed = line.trim();
                  const removed = trimmed && !trimmed.endsWith(':') && !activeLineSet.has(trimmed);
                  return (
                    <div
                      key={i}
                      className={removed ? 'bg-[#F3DFD9] px-2 text-[#111A14]' : 'px-2 text-[#55635A]'}
                    >
                      {removed ? `- ${line}` : `  ${line}`}
                    </div>
                  );
                })}
              </pre>
            </div>
            <div className="p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="mono-label text-[#111A14]">Current (-{optLevel})</span>
                <span className="font-mono text-[11px] text-[#0F2B21]">green = kept / new</span>
              </div>
              <pre className="whitespace-pre-wrap font-mono text-[12px] leading-relaxed">
                {lines.map((line, i) => {
                  const trimmed = line.trim();
                  const added = trimmed && !trimmed.endsWith(':') && !o0LineSet.has(trimmed);
                  return (
                    <div
                      key={i}
                      className={added ? 'bg-[#E4EBD6] px-2 text-[#111A14]' : 'px-2 text-[#111A14]'}
                    >
                      {added ? `+ ${line}` : `  ${line}`}
                    </div>
                  );
                })}
              </pre>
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
          />
        )}

      {!loading &&
        !isObjectCard &&
        (stage.id === 'source' ||
          (!errorText &&
            outputText &&
            !(stage.id === 'assembly' && !showRaw && asmViewMode === 'mapped' && asmGroups.length > 0))) && (
          <div className="bg-[#F7F4EA] px-3 py-3">
            <table className="w-full border-collapse font-mono text-[12.5px] leading-[1.65]">
              <tbody>
                {(lines.length > MAX_LINES && !showAllLines ? lines.slice(0, MAX_LINES) : lines).map((line, idx) => (
                  <tr key={idx} className="hover:bg-[#F1EDE0]">
                    <td className="w-10 select-none pr-3 text-right align-top text-[#55635A]">
                      {idx + 1}
                    </td>
                    <td className="whitespace-pre-wrap break-all pr-4 text-[#111A14]">
                      <HighlightedCodeLine
                        line={line}
                        mode={
                          showRaw
                            ? 'plain'
                            : stage.id === 'assembly'
                              ? 'assembly'
                              : stage.id === 'gimple'
                                ? 'gimple'
                                : stage.id === 'rtl'
                                  ? 'rtl'
                                  : 'plain'
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {lines.length > MAX_LINES && (
              <div className="mt-3 flex justify-center border-t hairline-cream pt-3">
                <button
                  type="button"
                  onClick={() => setShowAllLines((v) => !v)}
                  className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-4 py-1.5 font-mono text-xs text-[#111A14] hover:bg-[#DDE3D0]"
                >
                  {showAllLines ? `Show first ${MAX_LINES} lines` : `Show all (${lines.length} lines)`}
                </button>
              </div>
            )}
          </div>
        )}
    </section>
  );
}
