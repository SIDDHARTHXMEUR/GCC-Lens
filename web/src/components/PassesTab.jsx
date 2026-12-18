import { useEffect, useMemo, useState } from 'react';
import { describePassMeta } from '../data/passDescriptions';
import { JargonText } from './JargonText';

function computeChangedLineSet(prevText, currText) {
  const prevLines = new Set((prevText || '').split('\n'));
  const changed = new Set();
  const lines = (currText || '').split('\n');
  lines.forEach((line, idx) => {
    if (prevText && !prevLines.has(line)) {
      changed.add(idx);
    }
  });
  return changed;
}

export function PassesTab({ passes, loading, optLevel, compileResult }) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [onlyChanged, setOnlyChanged] = useState(false);

  const annotatedPasses = useMemo(() => {
    if (!passes?.length) return [];
    return passes.map((p, idx) => {
      const text = p.cleanContent || p.content || '';
      const prevText = idx > 0 ? passes[idx - 1].cleanContent || passes[idx - 1].content || '' : '';
      const changed = idx === 0 ? true : text.trim() !== prevText.trim();
      const meta = describePassMeta(p.name);
      return {
        ...p,
        displayContent: text,
        prevContent: prevText,
        changed,
        plainTitle: meta.plainTitle,
        description: meta.description
      };
    });
  }, [passes]);

  const visiblePasses = useMemo(() => {
    if (!onlyChanged) return annotatedPasses;
    return annotatedPasses.filter((p) => p.changed);
  }, [annotatedPasses, onlyChanged]);

  useEffect(() => {
    setSelectedIdx((prev) =>
      visiblePasses.length ? Math.min(prev, visiblePasses.length - 1) : 0
    );
  }, [visiblePasses]);

  const currentPass = visiblePasses[selectedIdx] || null;

  const changedLines = useMemo(() => {
    if (!currentPass) return new Set();
    return computeChangedLineSet(currentPass.prevContent, currentPass.displayContent);
  }, [currentPass]);

  const passLines = useMemo(() => {
    if (!currentPass?.displayContent) return [];
    return currentPass.displayContent.split('\n');
  }, [currentPass]);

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
      <section className="tile-cream space-y-3 p-6">
        <p className="mono-label text-[#55635A]">Loading optimization passes...</p>
        <div className="h-36 animate-pulse rounded bg-[#E6E0CE]" />
      </section>
    );
  }

  if (compileResult && !compileResult.ok) {
    return (
      <section className="tile-cream border-l-4 border-l-[#C9573B] p-6">
        <p className="mono-label text-[#111A14]">No passes to show</p>
        <p className="mt-2 font-sans text-base text-[#55635A]">
          Your code has a syntax error, so GCC stopped before running its optimization passes.
        </p>
      </section>
    );
  }

  if (!annotatedPasses.length) {
    return (
      <section className="tile-cream p-10 text-center">
        <p className="font-serif text-2xl text-[#111A14]">No optimization passes loaded yet.</p>
        <p className="mt-2 font-sans text-base text-[#55635A]">
          Click Compile first to capture GCC’s step-by-step tree passes. (At -O0 GCC runs very few cleanup passes; switch to -O2 or -O3 to see dozens of transformations.)
        </p>
      </section>
    );
  }

  const changedTotal = annotatedPasses.filter((p) => p.changed).length;

  return (
    <section
      aria-label="The optimizer step by step"
      className="space-y-6"
      onKeyDown={handleKeyDown}
    >
      {/* Sage Intro Tile */}
      <div className="tile-sage flex flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div>
          <span className="mono-label text-[#55635A]">(Optimizer Step by Step)</span>
          <p className="mt-1 font-sans text-base text-[#111A14]">
            <JargonText
              text={`GCC ran ${annotatedPasses.length} small passes at -${optLevel}, and ${changedTotal} of them actually changed your code.`}
            />
          </p>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3.5 py-2 font-sans text-sm text-[#111A14]">
          <input
            type="checkbox"
            checked={onlyChanged}
            onChange={(e) => {
              setOnlyChanged(e.target.checked);
              setSelectedIdx(0);
            }}
            className="h-4 w-4 accent-[#0F2B21]"
          />
          <span>Show only passes that changed something</span>
        </label>
      </div>

      {/* Horizontal Stepper on Pine Green Tile */}
      <div className="tile-pine px-6 py-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="mono-label text-[#F1EDE0]/70">
                Step {selectedIdx + 1} / {visiblePasses.length} · #{String(currentPass.index).padStart(3, '0')} ({currentPass.name})
              </span>
              {currentPass.changed ? (
                <span className="tag-chip border border-[#CDF25A]/40 text-[#CDF25A]">
                  Changed code
                </span>
              ) : (
                <span className="tag-chip border hairline-pine text-[#F1EDE0]/65">
                  No change here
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

        {/* Stepper slider + quick dot markers */}
        <div className="mt-5">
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
            <span>Drag or press Left / Right arrows</span>
            <span>{visiblePasses[visiblePasses.length - 1]?.plainTitle}</span>
          </div>
        </div>
      </div>

      {/* Pass Output Viewer */}
      <div className="tile-cream overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b hairline-cream px-5 py-3.5">
          <span className="mono-label text-[#55635A]">
            Code after &ldquo;{currentPass.plainTitle}&rdquo; ({currentPass.name})
          </span>
          <span className="tag-chip border hairline-cream text-[#55635A]">
            {changedLines.size} {changedLines.size === 1 ? 'line' : 'lines'} updated
          </span>
        </div>

        <div className="code-scroll max-h-[440px] overflow-auto px-3 py-3">
          <table className="w-full border-collapse font-mono text-[13px] leading-[1.65]">
            <tbody>
              {passLines.map((line, idx) => {
                const isChanged = changedLines.has(idx);
                return (
                  <tr
                    key={idx}
                    className={isChanged ? 'bg-[#E4EBD6]' : 'hover:bg-[#F1EDE0]'}
                  >
                    <td className="w-12 select-none pr-4 text-right align-top text-[#55635A]">
                      {idx + 1}
                    </td>
                    <td className="whitespace-pre pr-4 text-[#111A14]">{line || ' '}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
