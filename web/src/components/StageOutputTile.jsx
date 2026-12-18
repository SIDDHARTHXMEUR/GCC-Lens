import { useMemo, useState } from 'react';
import { describeInstruction } from '../data/glossary';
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

  return (
    <div className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b hairline-cream pb-3">
        <p className="font-sans text-base text-[#55635A]">
          <JargonText text="Each source line on the left matches the CPU instructions it produced on the right. Hover either side to highlight the match." />
        </p>
      </div>

      <div className="space-y-3">
        {groups.map((group, idx) => {
          const color = PAIR_COLORS[idx % PAIR_COLORS.length];
          const srcIdx = group.sourceLine > 0 ? group.sourceLine - 1 : -1;
          const srcText =
            srcIdx >= 0 && srcIdx < sourceLines.length
              ? sourceLines[srcIdx].trim() || '(blank line)'
              : 'Function setup (stack & frame)';
          const matchKey = `${idx}-${group.sourceLine}`;
          const isHovered = hoveredLine === matchKey;

          return (
            <div
              key={matchKey}
              onMouseEnter={() => setHoveredLine(matchKey)}
              onMouseLeave={() => setHoveredLine(null)}
              className={`grid grid-cols-1 gap-3 rounded-[10px] border p-3 transition-colors md:grid-cols-12 ${
                isHovered
                  ? 'border-[#0F2B21] bg-[#DDE3D0]/55'
                  : 'border-[#CFCABA] bg-[#F1EDE0]/55'
              }`}
            >
              {/* Left: Source line */}
              <div
                className="flex items-start gap-3 border-l-4 pl-3 md:col-span-5"
                style={{ borderLeftColor: color }}
              >
                <span className="mono-label mt-0.5 shrink-0 text-[#55635A]">
                  {group.sourceLine > 0 ? `L${group.sourceLine}` : 'SETUP'}
                </span>
                <code className="break-all font-mono text-[13px] leading-relaxed text-[#111A14]">
                  {srcText}
                </code>
              </div>

              {/* Right: Machine instructions + plain-English meaning */}
              <div
                className="space-y-1.5 border-l-4 pl-3 md:col-span-7"
                style={{ borderLeftColor: color }}
              >
                {group.instructions.map((instr, iIdx) => {
                  const meaning = describeInstruction(instr);
                  return (
                    <div
                      key={iIdx}
                      className="flex flex-wrap items-baseline justify-between gap-2"
                    >
                      <code className="font-mono text-[13px] text-[#111A14]">
                        {instr}
                      </code>
                      {meaning && (
                        <span className="font-sans text-sm text-[#55635A]">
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
    </div>
  );
}

export function StageOutputTile({
  stage,
  code,
  compileResult,
  loading,
  errorText,
  beginnerMode
}) {
  const [showRaw, setShowRaw] = useState(false);
  const [showTechNote, setShowTechNote] = useState(false);
  const [asmViewMode, setAsmViewMode] = useState('mapped'); // 'mapped' | 'list'
  const [copied, setCopied] = useState(false);

  const hasRawVariant =
    stage.id === 'gimple' ||
    stage.id === 'rtl' ||
    stage.id === 'assembly' ||
    stage.id === 'disassembly';

  const outputText = useMemo(() => {
    if (!stage) return '';
    if (stage.id === 'source') return code;
    if (!compileResult?.ok) return '';
    if (!showRaw && stage.cleanField && compileResult[stage.cleanField]) {
      return compileResult[stage.cleanField];
    }
    return compileResult[stage.apiField] || '';
  }, [stage, code, compileResult, showRaw]);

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

  return (
    <section aria-label={`${stage.title} output`} className="space-y-4">
      {/* "In simple words" Sage Tile */}
      <div className="tile-sage px-6 py-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <span className="mono-label text-[#55635A]">
              ({stage.num}) In simple words
            </span>
            <h2 className="mt-1 font-serif text-3xl tracking-tight text-[#111A14]">
              {stage.title}: <JargonText text={stage.inSimpleWords} />
            </h2>
          </div>

          {beginnerMode && (
            <button
              type="button"
              onClick={() => setShowTechNote((v) => !v)}
              className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3 py-1.5 font-mono text-xs text-[#111A14] hover:bg-[#F1EDE0]"
            >
              {showTechNote ? 'Hide compiler note' : 'Compiler note'}
            </button>
          )}
        </div>

        {(!beginnerMode || showTechNote) && (
          <p className="mt-3 border-t hairline-sage pt-3 font-sans text-base leading-relaxed text-[#55635A]">
            <strong className="font-medium text-[#111A14]">Technical note:</strong>{' '}
            <JargonText text={stage.explanation} />
          </p>
        )}
      </div>

      {/* Main Code / Output Tile */}
      <div className="tile-cream overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b hairline-cream px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="mono-label text-[#55635A]">
              ({stage.num}) {stage.title} Output
            </span>
            {displayedCount > 0 && (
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
                  Line Mapping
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
                  Plain List
                </button>
              </div>
            )}

            {hasRawVariant && (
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
                {showRaw ? 'Showing raw output' : 'Show raw output'}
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
            <p className="mono-label text-[#55635A]">Waking the compiler...</p>
            <div className="h-[2px] w-full overflow-hidden bg-[#CFCABA]">
              <div className="h-full w-1/3 animate-pulse bg-[#0F2B21]" />
            </div>
            <div className="space-y-2 pt-2">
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
              Check the line marked in red inside the code editor above, fix the typo, and press Compile again.
            </p>
            <pre className="mt-3 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-[#111A14]">
              {errorText}
            </pre>
          </div>
        )}

        {!loading && !errorText && !outputText && stage.id !== 'source' && (
          <div className="px-6 py-12 text-center">
            <p className="font-serif text-2xl text-[#111A14]">
              Ready to watch GCC work on your code.
            </p>
            <p className="mt-2 font-sans text-base text-[#55635A]">
              Pick an example above or write your own C / C++, then click Compile.
            </p>
          </div>
        )}

        {!loading &&
          stage.id === 'assembly' &&
          !showRaw &&
          asmViewMode === 'mapped' &&
          !errorText &&
          asmGroups.length > 0 && (
            <div className="code-scroll max-h-[480px] overflow-auto">
              <CodeToAsmMapper sourceLines={sourceLines} groups={asmGroups} />
            </div>
          )}

        {!loading &&
          (stage.id === 'source' ||
            (!errorText &&
              outputText &&
              !(stage.id === 'assembly' && !showRaw && asmViewMode === 'mapped' && asmGroups.length > 0))) && (
            <div className="code-scroll max-h-[460px] overflow-auto bg-[#F7F4EA] px-3 py-3">
              <table className="w-full border-collapse font-mono text-[13px] leading-[1.65]">
                <tbody>
                  {lines.map((line, idx) => (
                    <tr key={idx} className="hover:bg-[#F1EDE0]">
                      <td className="w-12 select-none pr-4 text-right align-top text-[#55635A]">
                        {idx + 1}
                      </td>
                      <td className="whitespace-pre pr-4 text-[#111A14]">{line || ' '}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </div>
    </section>
  );
}
