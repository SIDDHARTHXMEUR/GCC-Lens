import { useEffect, useMemo, useState } from 'react';
import {
  describePassMeta,
  FRIENDLY_PHASES,
  isInternalPass
} from '../data/passDescriptions';
import { cleanGimpleText } from '../lib/analysis';
import { JargonText } from './JargonText';

function computeLineDiffStats(prevText, currText) {
  const prevRawLines = (prevText || '').split('\n');
  const currRawLines = (currText || '').split('\n');
  const prevSet = new Set(prevRawLines.map((l) => l.trim()).filter(Boolean));
  const currSet = new Set(currRawLines.map((l) => l.trim()).filter(Boolean));

  const addedIdx = new Set();
  if (prevText) {
    currRawLines.forEach((line, idx) => {
      const t = line.trim();
      if (t && !prevSet.has(t)) {
        addedIdx.add(idx);
      }
    });
  }

  let removedCount = 0;
  if (prevText) {
    for (const l of prevSet) {
      if (!currSet.has(l)) removedCount += 1;
    }
  }

  return {
    addedIdx,
    addedCount: addedIdx.size,
    removedCount,
    totalDiffCount: addedIdx.size + removedCount
  };
}

export function PassesTab({ passes, loading, optLevel, compileResult, beginnerMode = true }) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [showEverything, setShowEverything] = useState(false);
  const [showAllPassLines, setShowAllPassLines] = useState(false);

  const visibleBasePasses = useMemo(() => {
    if (!passes?.length) return [];
    const filtered = !showEverything
      ? passes.filter((p) => !isInternalPass(p.name))
      : passes;

    return filtered.map((p, idx) => {
      const rawText = p.cleanContent || p.content || '';
      const fullText = p.content || p.cleanContent || '';
      const text = !showEverything ? cleanGimpleText(rawText) : fullText;
      const prevRaw =
        idx > 0 ? filtered[idx - 1].cleanContent || filtered[idx - 1].content || '' : '';
      const prevFull =
        idx > 0 ? filtered[idx - 1].content || filtered[idx - 1].cleanContent || '' : '';
      const prevText =
        idx > 0 ? (!showEverything ? cleanGimpleText(prevRaw) : prevFull) : '';
      const diff = computeLineDiffStats(prevText, text);
      const changed = idx === 0 ? true : diff.totalDiffCount > 0;
      const meta = describePassMeta(p.name);
      return {
        ...p,
        displayContent: text,
        changedLines: diff.addedIdx,
        addedCount: diff.addedCount,
        removedCount: diff.removedCount,
        totalDiffCount: diff.totalDiffCount,
        changed,
        phaseId: meta.phaseId,
        plainTitle: meta.plainTitle,
        description: meta.description
      };
    });
  }, [passes, showEverything]);

  const visiblePasses = useMemo(() => {
    if (showEverything) return visibleBasePasses;
    return visibleBasePasses.filter((p) => p.changed);
  }, [visibleBasePasses, showEverything]);

  useEffect(() => {
    setSelectedIdx((prev) =>
      visiblePasses.length ? Math.min(prev, visiblePasses.length - 1) : 0
    );
  }, [visiblePasses]);

  useEffect(() => {
    function onWindowKeyDown(e) {
      if (!visiblePasses.length) return;
      const target = e.target;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable ||
        target?.closest?.('.monaco-editor')
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelectedIdx((i) => Math.min(visiblePasses.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedIdx((i) => Math.max(0, i - 1));
      }
    }
    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [visiblePasses.length]);

  const currentPass = visiblePasses[selectedIdx] || null;
  const passLines = useMemo(() => {
    if (!currentPass?.displayContent) return [];
    return currentPass.displayContent.split('\n');
  }, [currentPass]);

  useEffect(() => {
    setShowAllPassLines(false);
  }, [selectedIdx, currentPass?.name]);

  function handleKeyDown(e) {
    if (!visiblePasses.length) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(visiblePasses.length - 1, i + 1));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - 1));
    }
  }

  if (loading) {
    return (
      <section aria-label="The optimizer step by step" className="tile-cream space-y-3 p-6">
        <p className="mono-label text-[#55635A]">Loading optimization passes...</p>
        <div className="h-36 animate-pulse rounded bg-[#E6E0CE]" />
      </section>
    );
  }

  if (compileResult && !compileResult.ok) {
    return (
      <section aria-label="The optimizer step by step" className="tile-cream border-l-4 border-l-[#C9573B] p-6">
        <p className="mono-label text-[#111A14]">No passes to show</p>
        <p className="mt-2 font-sans text-base text-[#55635A]">
          Your code has a syntax error, so GCC stopped before running its optimization steps.
        </p>
      </section>
    );
  }

  if (!visiblePasses.length) {
    return (
      <section aria-label="The optimizer step by step" className="tile-cream p-10 text-center">
        <p className="font-serif text-2xl text-[#111A14]">No optimization passes to show yet.</p>
        <p className="mt-2 font-sans text-base text-[#55635A]">
          Click Compile above, or switch from -O0 to -O2 / -O3 to watch GCC optimize step by step.
        </p>
      </section>
    );
  }

  const activePhase = FRIENDLY_PHASES.find((ph) => ph.id === currentPass.phaseId) || FRIENDLY_PHASES[0];

  return (
    <section
      aria-label="The optimizer step by step"
      className="space-y-6"
      onKeyDown={handleKeyDown}
    >
      {/* 5 Friendly Phases + Filter Toggle */}
      <div className="tile-sage space-y-4 px-6 py-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="mono-label text-[#55635A]">Optimization Passes · -{optLevel}</span>
            <p className="mt-1 font-sans text-base text-[#111A14]">
              <JargonText
                text={`Showing ${visiblePasses.length} meaningful steps out of ${passes.length} total GCC passes.`}
              />
            </p>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3.5 py-2 font-sans text-sm text-[#111A14]">
            <input
              type="checkbox"
              checked={showEverything}
              onChange={(e) => {
                setShowEverything(e.target.checked);
                setSelectedIdx(0);
              }}
              className="h-4 w-4 accent-[#0F2B21]"
            />
            <span>Show everything</span>
          </label>
        </div>

        {/* Unified hairline 5-phase strip */}
        <div className="grid grid-cols-1 divide-y divide-[#C5CCB6] overflow-hidden rounded-[12px] border border-[#C5CCB6] sm:grid-cols-5 sm:divide-x sm:divide-y-0">
          {FRIENDLY_PHASES.map((phase) => {
            const isCurr = phase.id === activePhase.id;
            const firstMatchIdx = visiblePasses.findIndex((p) => p.phaseId === phase.id);
            return (
              <button
                key={phase.id}
                type="button"
                disabled={firstMatchIdx === -1}
                onClick={() => {
                  if (firstMatchIdx >= 0) setSelectedIdx(firstMatchIdx);
                }}
                className={`p-3 text-left transition-colors disabled:opacity-45 ${
                  isCurr
                    ? 'bg-[#0F2B21] text-[#F1EDE0]'
                    : 'bg-[#F7F4EA] text-[#111A14] hover:bg-[#F1EDE0]'
                }`}
              >
                <div className={`font-sans text-xs font-medium ${isCurr ? 'text-[#CDF25A]' : 'text-[#111A14]'}`}>
                  {phase.title}
                </div>
                <div className={`mt-1 font-sans text-[11px] leading-snug ${isCurr ? 'text-[#F1EDE0]/80' : 'text-[#55635A]'}`}>
                  {phase.summary}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Horizontal Stepper on Pine Green Tile */}
      <div className="tile-pine px-6 py-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="mono-label text-[#F1EDE0]/75">
                Step {selectedIdx + 1} / {visiblePasses.length} · {activePhase.title}
                {beginnerMode ? '' : ` · #${String(currentPass.index).padStart(3, '0')} (${currentPass.name})`}
              </span>
              {currentPass.changed && (
                <span className="tag-chip border border-[#CDF25A]/40 text-[#CDF25A]">
                  Changed code
                </span>
              )}
            </div>
            <h2 className="mt-1.5 font-serif text-3xl tracking-tight text-[#F1EDE0]">
              {currentPass.plainTitle}
            </h2>
            <p className="mt-1.5 font-sans text-base leading-relaxed text-[#F1EDE0]/85">
              {currentPass.description}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIdx((i) => Math.max(0, i - 1))}
              disabled={selectedIdx === 0}
              className="rounded-[10px] border hairline-pine px-3.5 py-2 font-mono text-xs text-[#F1EDE0] hover:bg-[#194032] disabled:opacity-35"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => setSelectedIdx((i) => Math.min(visiblePasses.length - 1, i + 1))}
              disabled={selectedIdx === visiblePasses.length - 1}
              className="rounded-[10px] border hairline-pine px-3.5 py-2 font-mono text-xs text-[#F1EDE0] hover:bg-[#194032] disabled:opacity-35"
            >
              Next
            </button>
          </div>
        </div>

        <div className="mt-5">
          {/* Interactive tick markers showing where code changed */}
          {visiblePasses.length > 1 && visiblePasses.length <= 160 && (
            <div
              className="mb-1.5 flex h-4 items-end gap-[2px]"
              aria-label="Pass change timeline ticks"
            >
              {visiblePasses.map((p, idx) => {
                const isSelected = idx === selectedIdx;
                const hasDiffLines = p.totalDiffCount > 0;
                return (
                  <button
                    key={`${p.index}-${p.name}-${idx}`}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    title={`#${String(p.index).padStart(3, '0')} ${p.plainTitle} (${p.totalDiffCount} lines changed: +${p.addedCount} / -${p.removedCount})`}
                    className={`flex-1 rounded-t transition-all ${
                      isSelected
                        ? 'h-4 bg-[#CDF25A]'
                        : hasDiffLines
                          ? 'h-2.5 bg-[#CDF25A]/45 hover:bg-[#CDF25A]/80'
                          : 'h-1.5 bg-[#F1EDE0]/20 hover:bg-[#F1EDE0]/45'
                    }`}
                  />
                );
              })}
            </div>
          )}

          <input
            type="range"
            aria-label="Select optimization pass"
            min={0}
            max={Math.max(0, visiblePasses.length - 1)}
            value={selectedIdx}
            onChange={(e) => setSelectedIdx(Number(e.target.value))}
            className="lens-slider w-full cursor-pointer"
          />
          <div className="mt-2 flex items-center justify-between font-mono text-xs text-[#F1EDE0]/65">
            <span>{visiblePasses[0]?.plainTitle}</span>
            <span>Bright ticks = code changed · Click any tick or press Left / Right</span>
            <span>{visiblePasses[visiblePasses.length - 1]?.plainTitle}</span>
          </div>
        </div>
      </div>

      {/* Pass Output Viewer */}
      <div className="tile-cream overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b hairline-cream px-5 py-3.5">
          <span className="mono-label text-[#55635A]">
            Code after &ldquo;{currentPass.plainTitle}&rdquo;
          </span>
          <span className="tag-chip border hairline-cream text-[#55635A]">
            {currentPass.totalDiffCount === 0
              ? 'Initial snapshot'
              : `${currentPass.totalDiffCount} lines changed (+${currentPass.addedCount} / -${currentPass.removedCount})`}
          </span>
        </div>

        <div className="overflow-x-auto px-3 py-3">
          <table className="w-full border-collapse font-mono text-[13px] leading-[1.65]">
            <tbody>
              {(passLines.length > 60 && !showAllPassLines ? passLines.slice(0, 60) : passLines).map((line, idx) => {
                const isChanged = currentPass.changedLines.has(idx);
                return (
                  <tr
                    key={idx}
                    className={
                      isChanged
                        ? 'border-l-4 border-l-[#0F2B21] bg-[#E4EBD6]'
                        : 'hover:bg-[#F1EDE0]'
                    }
                  >
                    <td className="w-14 select-none pr-3 text-right align-top text-[#55635A]">
                      <span className={isChanged ? 'mr-1.5 font-semibold text-[#0F2B21]' : 'mr-1.5 opacity-0'}>
                        +
                      </span>
                      {idx + 1}
                    </td>
                    <td className="whitespace-pre pr-4 text-[#111A14]">{line || ' '}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {passLines.length > 60 && (
            <div className="mt-3 flex justify-center border-t hairline-cream pt-3">
              <button
                type="button"
                onClick={() => setShowAllPassLines((v) => !v)}
                className="min-h-[44px] rounded-[10px] border hairline-cream bg-[#F1EDE0] px-4 py-2 font-mono text-xs text-[#111A14] hover:bg-[#DDE3D0]"
              >
                {showAllPassLines ? 'Show first 60 lines' : `Show all (${passLines.length} lines)`}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
