import { useEffect, useMemo, useState } from 'react';
import { describePass } from '../data/passDescriptions';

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

export function PassesTab({ passes, loading }) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (passes?.length) {
      setSelectedIndex((prev) => Math.min(prev, passes.length - 1));
    } else {
      setSelectedIndex(0);
    }
  }, [passes]);

  const currentPass = passes?.[selectedIndex] || null;
  const previousPass = selectedIndex > 0 ? passes?.[selectedIndex - 1] : null;

  const changedLines = useMemo(() => {
    if (!currentPass) return new Set();
    return computeChangedLineSet(previousPass?.content || '', currentPass.content);
  }, [currentPass, previousPass]);

  const passLines = useMemo(() => {
    if (!currentPass?.content) return [];
    return currentPass.content.split('\n');
  }, [currentPass]);

  function handleKeyDown(e) {
    if (!passes?.length) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(passes.length - 1, i + 1));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(0, i - 1));
    }
  }

  if (loading) {
    return (
      <section className="tile-cream p-6">
        <p className="mono-label text-[#5E6A60]">Waking the compiler...</p>
      </section>
    );
  }

  if (!passes || passes.length === 0) {
    return (
      <section className="tile-cream p-10 text-center">
        <p className="font-serif text-xl text-[#111A14]">No pass dumps loaded yet.</p>
        <p className="mt-1 font-sans text-sm text-[#5E6A60]">
          Compile your code to scrub through every GIMPLE optimization pass in sequence.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="GIMPLE optimization passes scrubber"
      className="space-y-4"
      onKeyDown={handleKeyDown}
    >
      {/* Timeline Control Tile */}
      <div className="tile-forest px-5 py-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="mono-label text-[#EFEBDD]/65">
              (Passes) GIMPLE Scrubber — {selectedIndex + 1} / {passes.length}
            </span>
            <h2 className="mt-1 font-serif text-3xl tracking-tight text-[#EFEBDD]">
              {currentPass.name}
              <span className="ml-3 font-serif italic text-xl text-[#C6F24E]">
                #{String(currentPass.index).padStart(3, '0')}
              </span>
            </h2>
            <p className="mt-1.5 font-sans text-sm text-[#EFEBDD]/80">
              {describePass(currentPass.name)}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIndex((i) => Math.max(0, i - 1))}
              disabled={selectedIndex === 0}
              aria-label="Previous pass"
              className="rounded-[10px] border hairline-forest px-3 py-1.5 font-mono text-xs text-[#EFEBDD] transition-colors hover:bg-[#1E442D] disabled:opacity-35"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => setSelectedIndex((i) => Math.min(passes.length - 1, i + 1))}
              disabled={selectedIndex === passes.length - 1}
              aria-label="Next pass"
              className="rounded-[10px] border hairline-forest px-3 py-1.5 font-mono text-xs text-[#EFEBDD] transition-colors hover:bg-[#1E442D] disabled:opacity-35"
            >
              Next
            </button>
          </div>
        </div>

        {/* Horizontal Lime-on-Forest Scrubber */}
        <div className="mt-5">
          <input
            type="range"
            aria-label="Select optimization pass"
            min={0}
            max={passes.length - 1}
            value={selectedIndex}
            onChange={(e) => setSelectedIndex(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[#294F37] accent-[#C6F24E]"
          />
          <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-[#EFEBDD]/60">
            <span>{passes[0].name}</span>
            <span>Use Left / Right arrow keys or drag to scrub</span>
            <span>{passes[passes.length - 1].name}</span>
          </div>
        </div>
      </div>

      {/* Pass Dump Viewer */}
      <div className="tile-cream overflow-hidden">
        <div className="flex items-center justify-between border-b hairline-cream px-5 py-3">
          <span className="mono-label text-[#5E6A60]">
            Dump after pass {currentPass.index}t.{currentPass.name}
          </span>
          <span className="tag-chip border hairline-cream text-[#5E6A60]">
            {changedLines.size} changed lines vs prev
          </span>
        </div>

        <div className="code-scroll max-h-[440px] overflow-auto px-2 py-3">
          <table className="w-full border-collapse font-mono text-[12.5px] leading-[1.6]">
            <tbody>
              {passLines.map((line, idx) => {
                const isChanged = changedLines.has(idx);
                return (
                  <tr
                    key={idx}
                    className={isChanged ? 'bg-[#E3ECD2]' : 'hover:bg-[#EFEBDD]/70'}
                  >
                    <td className="w-12 select-none pr-4 text-right align-top text-[#5E6A60]/70">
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
