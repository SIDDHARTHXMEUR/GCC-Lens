import { useMemo, useState } from 'react';
import { describeInstruction, describeSourceLine } from '../data/glossary';
import { JargonText } from './JargonText';

const PAIR_COLORS = [
  '#0F2B21',
  '#5D7A4E',
  '#C9573B',
  '#8C6E3B',
  '#3A6657',
  '#6E5744'
];

function CodeToAsmMapper({ sourceLines, groups }) {
  const [hoveredLine, setHoveredLine] = useState(null);
  const [showAllGroups, setShowAllGroups] = useState(false);

  const MAX_GROUPS = 24;
  const isTruncated = groups.length > MAX_GROUPS && !showAllGroups;
  const visibleGroups = isTruncated ? groups.slice(0, MAX_GROUPS) : groups;

  return (
    <div className="p-4">
      <div className="mb-3 border-b hairline-cream pb-2.5">
        <p className="font-sans text-sm text-[#55635A]">
          <JargonText text="Three columns: your C line, what it means in plain English, and the CPU instructions GCC built for it. Hover any row to highlight." />
        </p>
      </div>

      <div className="space-y-2.5">
        {visibleGroups.map((group, idx) => {
          const color = PAIR_COLORS[idx % PAIR_COLORS.length];
          const srcIdx = group.sourceLine > 0 ? group.sourceLine - 1 : -1;
          const srcText =
            srcIdx >= 0 && srcIdx < sourceLines.length
              ? sourceLines[srcIdx].trim() || '(blank line)'
              : 'Function setup';
          const englishSummary = describeSourceLine(srcText, group.sourceLine);
          const matchKey = `${idx}-${group.sourceLine}`;
          const isHovered = hoveredLine === matchKey;

          return (
            <div
              key={matchKey}
              onMouseEnter={() => setHoveredLine(matchKey)}
              onMouseLeave={() => setHoveredLine(null)}
              className={`grid grid-cols-1 gap-3 rounded-[10px] border p-3 transition-colors lg:grid-cols-12 ${
                isHovered
                  ? 'border-[#0F2B21] bg-[#DDE3D0]/65'
                  : 'border-[#CFCABA] bg-[#F1EDE0]/55'
              }`}
            >
              {/* Column 1: C Source line */}
              <div
                className="flex items-start gap-2.5 border-l-4 pl-2.5 lg:col-span-4"
                style={{ borderLeftColor: color }}
              >
                <span className="mono-label mt-0.5 shrink-0 text-[#55635A]">
                  {group.sourceLine > 0 ? `L${group.sourceLine}` : 'SETUP'}
                </span>
                <code className="break-all font-mono text-[12.5px] leading-relaxed text-[#111A14]">
                  {srcText}
                </code>
              </div>

              {/* Column 2: Plain-English sentence */}
              <div className="border-l border-[#CFCABA] pl-3 font-sans text-sm leading-relaxed text-[#111A14] lg:col-span-3">
                {englishSummary}
              </div>

              {/* Column 3: Assembly instructions + meanings */}
              <div
                className="space-y-1 border-l-4 pl-2.5 lg:col-span-5"
                style={{ borderLeftColor: color }}
              >
                {group.instructions.map((instr, iIdx) => {
                  const meaning = describeInstruction(instr);
                  return (
                    <div
                      key={iIdx}
                      className="flex flex-wrap items-baseline justify-between gap-2"
                    >
                      <code className="font-mono text-[12.5px] text-[#111A14]">
                        {instr}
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

export function StageOutputTile({
  stage,
  code,
  compileResult,
  loading,
  slowLoading,
  errorText,
  beginnerMode
}) {
  const [showRaw, setShowRaw] = useState(false);
  const [showMachineBytes, setShowMachineBytes] = useState(false);
  const [showObjectTech, setShowObjectTech] = useState(false);
  const [showTechNote, setShowTechNote] = useState(false);
  const [asmViewMode, setAsmViewMode] = useState('mapped');
  const [showAllLines, setShowAllLines] = useState(false);
  const [copied, setCopied] = useState(false);

  const allowRawToggle =
    !beginnerMode &&
    (stage.id === 'gimple' ||
      stage.id === 'rtl' ||
      stage.id === 'assembly' ||
      stage.id === 'disassembly');

  const effectiveRaw = !beginnerMode && showRaw;

  const outputText = useMemo(() => {
    if (!stage) return '';
    if (stage.id === 'source') return code;
    if (!compileResult?.ok) return '';
    if (stage.id === 'disassembly') {
      if (effectiveRaw) return compileResult.disassembly || '';
      if (showMachineBytes) return compileResult.disassemblyClean || compileResult.disassembly || '';
      return compileResult.disassemblyNoBytes || compileResult.disassemblyClean || '';
    }
    if (!effectiveRaw && stage.cleanField && compileResult[stage.cleanField]) {
      return compileResult[stage.cleanField];
    }
    return compileResult[stage.apiField] || '';
  }, [stage, code, compileResult, effectiveRaw, showMachineBytes]);

  const lines = useMemo(() => {
    if (!outputText) return [];
    return outputText.split('\n');
  }, [outputText]);

  const sourceLines = useMemo(() => (code || '').split('\n'), [code]);

  const asmGroups = useMemo(() => {
    if (stage.id !== 'assembly' || !compileResult?.ok) return [];
    return compileResult.asmLineGroups || [];
  }, [stage.id, compileResult]);

  const displayedCount =
    stage.id === 'assembly' && !effectiveRaw && asmViewMode === 'mapped' && asmGroups.length > 0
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

  const isBeginnerObjectCard =
    stage.id === 'disassembly' && beginnerMode && !loading && !errorText && compileResult?.ok;

  return (
    <div className="space-y-4">
      {/* "In simple words" Sage Box */}
      <div className="tile-sage px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <span className="mono-label text-[#55635A]">
              ({stage.num}) In simple words
            </span>
            <p className="mt-1 font-serif text-2xl leading-snug text-[#111A14]">
              <JargonText text={stage.inSimpleWords} />
            </p>
          </div>

          {beginnerMode && (
            <button
              type="button"
              onClick={() => setShowTechNote((v) => !v)}
              className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3 py-1.5 font-mono text-xs text-[#111A14] hover:bg-[#F1EDE0]"
            >
              {showTechNote ? 'Hide note' : 'Tech note'}
            </button>
          )}
        </div>

        {(!beginnerMode || showTechNote) && (
          <p className="mt-2.5 border-t hairline-sage pt-2.5 font-sans text-sm leading-relaxed text-[#55635A]">
            <strong className="font-medium text-[#111A14]">Technical note:</strong>{' '}
            <JargonText text={stage.explanation} />
          </p>
        )}
      </div>

      {/* Output Card */}
      <div className="tile-cream overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b hairline-cream px-5 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="mono-label text-[#55635A]">
              ({stage.num}) {stage.title} Output
            </span>
            {displayedCount > 0 && !isBeginnerObjectCard && (
              <span className="tag-chip border hairline-cream text-[#55635A]">
                {displayedCount} {displayedCount === 1 ? 'line' : 'lines'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {stage.id === 'assembly' && !effectiveRaw && asmGroups.length > 0 && (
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

            {stage.id === 'disassembly' && (!beginnerMode || showObjectTech) && !effectiveRaw && (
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

        {/* Loading State: subtle spinner for fast compiles, "Waking the compiler..." only > 2.5s */}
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
              <div className="h-4 w-2/3 animate-pulse rounded bg-[#E6E0CE]" />
            </div>
          </div>
        )}

        {!loading && errorText && stage.id !== 'source' && (
          <div className="m-5 rounded-[10px] border border-[#CFCABA] border-l-4 border-l-[#C9573B] bg-[#F1EDE0] p-5">
            <p className="mono-label text-[#111A14]">GCC could not compile this code</p>
            <p className="mt-1 font-sans text-base text-[#55635A]">
              Check the line marked in red inside the code editor, fix the typo, and click Compile.
            </p>
            <pre className="mt-3 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-[#111A14]">
              {errorText}
            </pre>
          </div>
        )}

        {!loading && !errorText && !outputText && stage.id !== 'source' && (
          <div className="px-6 py-10 text-center">
            <p className="font-serif text-2xl text-[#111A14]">
              Ready to compile your code.
            </p>
            <p className="mt-1.5 font-sans text-base text-[#55635A]">
              Pick an example above or press Compile to inspect this stage.
            </p>
          </div>
        )}

        {/* Beginner Object Summary Card */}
        {isBeginnerObjectCard && (
          <div className="p-6">
            <div className="rounded-[12px] border hairline-cream bg-[#F1EDE0]/70 p-5">
              <h3 className="font-serif text-2xl text-[#111A14]">
                This is the final file the computer runs
              </h3>
              <p className="mt-1.5 font-sans text-base text-[#55635A]">
                All of your code has been packed into compact machine numbers inside the object file.
              </p>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-[10px] border hairline-cream bg-[#F7F4EA] p-4">
                  <span className="mono-label text-[#55635A]">Program size (.text)</span>
                  <div className="mt-1 font-serif text-4xl italic text-[#0F2B21]">
                    {compileResult.stats?.textBytes ?? compileResult.stats?.objectBytes ?? 0} B
                  </div>
                </div>
                <div className="rounded-[10px] border hairline-cream bg-[#F7F4EA] p-4">
                  <span className="mono-label text-[#55635A]">CPU instructions</span>
                  <div className="mt-1 font-serif text-4xl italic text-[#0F2B21]">
                    {compileResult.stats?.asmInstructions ?? 0}
                  </div>
                </div>
              </div>

              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => setShowObjectTech((v) => !v)}
                  aria-expanded={showObjectTech}
                  className="rounded-[10px] border hairline-cream bg-[#F7F4EA] px-3.5 py-2 font-mono text-xs text-[#111A14] hover:bg-[#DDE3D0]"
                >
                  {showObjectTech ? 'Hide technical view' : 'See the technical view'}
                </button>
              </div>
            </div>

            {showObjectTech && (
              <div className="mt-4 rounded-[10px] border hairline-cream bg-[#F7F4EA] px-3 py-3">
                <table className="w-full border-collapse font-mono text-[12.5px] leading-[1.65]">
                  <tbody>
                    {(lines.length > 60 && !showAllLines ? lines.slice(0, 60) : lines).map((line, idx) => (
                      <tr key={idx} className="hover:bg-[#F1EDE0]">
                        <td className="w-10 select-none pr-3 text-right align-top text-[#55635A]">
                          {idx + 1}
                        </td>
                        <td className="whitespace-pre-wrap break-all pr-4 text-[#111A14]">{line || ' '}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {lines.length > 60 && (
                  <div className="mt-3 flex justify-center border-t hairline-cream pt-3">
                    <button
                      type="button"
                      onClick={() => setShowAllLines((v) => !v)}
                      className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-4 py-1.5 font-mono text-xs text-[#111A14] hover:bg-[#DDE3D0]"
                    >
                      {showAllLines ? 'Show first 60 lines' : `Show all (${lines.length} lines)`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 3-Column Assembly Translation */}
        {!loading &&
          stage.id === 'assembly' &&
          !effectiveRaw &&
          asmViewMode === 'mapped' &&
          !errorText &&
          asmGroups.length > 0 && (
            <CodeToAsmMapper sourceLines={sourceLines} groups={asmGroups} />
          )}

        {/* Standard Code Table (grows naturally up to 60 lines with Show all button) */}
        {!loading &&
          !isBeginnerObjectCard &&
          (stage.id === 'source' ||
            (!errorText &&
              outputText &&
              !(stage.id === 'assembly' && !effectiveRaw && asmViewMode === 'mapped' && asmGroups.length > 0))) && (
            <div className="bg-[#F7F4EA] px-3 py-3">
              <table className="w-full border-collapse font-mono text-[12.5px] leading-[1.65]">
                <tbody>
                  {(lines.length > 60 && !showAllLines ? lines.slice(0, 60) : lines).map((line, idx) => (
                    <tr key={idx} className="hover:bg-[#F1EDE0]">
                      <td className="w-10 select-none pr-3 text-right align-top text-[#55635A]">
                        {idx + 1}
                      </td>
                      <td className="whitespace-pre-wrap break-all pr-4 text-[#111A14]">{line || ' '}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {lines.length > 60 && (
                <div className="mt-3 flex justify-center border-t hairline-cream pt-3">
                  <button
                    type="button"
                    onClick={() => setShowAllLines((v) => !v)}
                    className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-4 py-1.5 font-mono text-xs text-[#111A14] hover:bg-[#DDE3D0]"
                  >
                    {showAllLines ? 'Show first 60 lines' : `Show all (${lines.length} lines)`}
                  </button>
                </div>
              )}
            </div>
          )}
      </div>
    </div>
  );
}
