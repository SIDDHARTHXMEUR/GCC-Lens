import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { runCInterpreter } from '../lib/cInterpreter';
import { getLineIdentity, TOKENS } from '../styles/tokens';

function ArrayBarsVisualizer({ name, values, barIds, comparedIndices, swappedIndices }) {
  const maxAbs = Math.max(1, ...values.map((v) => Math.abs(v)));

  return (
    <div className="rounded-[10px] border hairline-cream bg-[#F1EDE0] p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="font-mono text-label font-medium text-[#111A14]">
          Array: {name}[]
        </span>
        <span className="font-mono text-label text-[#55635A]">
          Dark green = comparing · Lime = swapped
        </span>
      </div>

      <div className="flex h-40 items-end gap-3 pt-4">
        {values.map((val, idx) => {
          const isCompared = comparedIndices.includes(idx);
          const isSwapped = swappedIndices.includes(idx);
          const barPx = Math.max(14, Math.round((Math.abs(val) / maxAbs) * 96));
          const stableKey = barIds?.[idx] ?? `${name}-${idx}`;

          return (
            <motion.div
              key={stableKey}
              layout
              transition={{ duration: TOKENS.motion.medium, ease: TOKENS.motion.ease }}
              className="flex h-full flex-1 flex-col items-center justify-end gap-1"
            >
              <span className="font-mono text-label font-medium text-[#111A14]">
                {val}
              </span>
              <div
                className={`w-full max-w-[48px] rounded-t-[6px] border-2 transition-colors ${
                  isCompared
                    ? 'border-[#CDF25A] bg-[#0F2B21]'
                    : isSwapped
                      ? 'border-[#0F2B21] bg-[#CDF25A]'
                      : 'border-[#0F2B21] bg-[#DDE3D0]'
                }`}
                style={{ height: `${barPx}px` }}
              />
              <span className="font-mono text-label text-[#55635A]">
                [{idx}]
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

export function WatchItRunTab({ code, onUpdateCode }) {
  const sim = useMemo(() => runCInterpreter(code), [code]);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(420);

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    setStepIdx(0);
    setPlaying(false);
  }, [code]);

  useEffect(() => {
    if (!playing || prefersReduced || !sim.supported) return undefined;
    if (stepIdx >= sim.steps.length - 1) {
      setPlaying(false);
      return undefined;
    }
    const id = setTimeout(() => {
      setStepIdx((s) => Math.min(sim.steps.length - 1, s + 1));
    }, speedMs);
    return () => clearTimeout(id);
  }, [playing, prefersReduced, sim, stepIdx, speedMs]);

  useEffect(() => {
    if (!sim.supported) return undefined;
    function onKeyDown(e) {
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
        setPlaying(false);
        setStepIdx((s) => Math.min(sim.steps.length - 1, s + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setPlaying(false);
        setStepIdx((s) => Math.max(0, s - 1));
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sim.supported, sim.steps?.length]);

  const sourceLines = useMemo(() => (code || '').replace(/\r\n/g, '\n').split('\n'), [code]);

  // Detect playable inputs inside code (Loop sum N or Bubble sort nums[5]) — always before any early return
  const loopBoundMatch = useMemo(
    () => (code || '').match(/for\s*\(\s*int\s+i\s*=\s*1\s*;\s*i\s*<=\s*(\d+)\s*;\s*i\+\+\s*\)/),
    [code]
  );
  const currentLoopN = loopBoundMatch ? Number(loopBoundMatch[1]) : null;
  const arrayInitMatch = useMemo(
    () => (code || '').match(/int\s+nums\[5\]\s*=\s*\{([^}]+)\}\s*;/),
    [code]
  );

  if (!sim.supported) {
    return (
      <section aria-label="Watch it run interactive player" className="tile-cream p-10 text-center">
        <span className="mono-label text-[#55635A]">Watch It Run · Live Player</span>
        <h2 className="mt-2 font-serif text-h2 text-[#111A14]">
          {sim.reason || 'This player supports simple integer programs. Try an example.'}
        </h2>
        <p className="mt-2 font-sans text-body text-[#55635A]">
          Everything else (Stages, Flow map, What changed, and Optimizer step by step) still works with real GCC on your code.
        </p>
      </section>
    );
  }

  const currentStep = sim.steps[stepIdx] || sim.steps[0];
  const prevStep = stepIdx > 0 ? sim.steps[stepIdx - 1] : null;
  const scalarEntries = Object.entries(currentStep?.scalars || {});
  const arrayEntries = Object.entries(currentStep?.arrays || {});
  const hasAnyDeclared = scalarEntries.length > 0 || arrayEntries.length > 0;
  const isFinished = stepIdx >= sim.steps.length - 1;
  const hasArrays = arrayEntries.some(([, data]) => !Array.isArray(data[0]));

  function handleSetLoopN(nextN) {
    if (!onUpdateCode || !loopBoundMatch) return;
    const nextCode = code.replace(
      loopBoundMatch[0],
      `for (int i = 1; i <= ${nextN}; i++)`
    );
    onUpdateCode(nextCode);
  }

  function handleShuffleArray() {
    if (!onUpdateCode || !arrayInitMatch) return;
    const nums = arrayInitMatch[1]
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    if (nums.length !== 5) return;
    const next = [...nums];
    for (let i = next.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    if (next.every((v, idx) => v === nums[idx])) {
      [next[0], next[next.length - 1]] = [next[next.length - 1], next[0]];
    }
    const nextCode = code.replace(
      arrayInitMatch[0],
      `int nums[5] = {${next.join(', ')}};`
    );
    onUpdateCode(nextCode);
  }

  return (
    <section aria-label="Watch it run interactive player" className="space-y-6">
      {/* Intro + Controls Tile */}
      <div className="tile-paper flex flex-wrap items-center justify-between gap-4 px-6 py-5">
        <div>
          <span className="mono-label text-[#55635A]">
            Live Trace · Step {stepIdx + 1} / {sim.steps.length} (Player)
          </span>
          <h2 className="mt-1 font-serif text-h2 text-[#111A14]">
            {currentStep?.description || 'Ready to run'}
          </h2>
          {hasArrays && (
            <p className="mt-1 font-mono text-label text-[#111A14]">
              Comparisons: {currentStep?.comparisons ?? 0}, Swaps: {currentStep?.swaps ?? 0}
            </p>
          )}
          {prefersReduced && (
            <p className="mt-1 font-mono text-label text-[#55635A]">
              Reduced motion is active — use Step and Back to move one step at a time.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onUpdateCode && currentLoopN !== null && (
            <div className="mr-1 flex items-center gap-1 rounded-[10px] border hairline-sage bg-[#F7F4EA] p-0.5 font-mono text-label">
              <span className="px-2 text-label text-[#55635A]">N=</span>
              {[5, 10, 20].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => handleSetLoopN(val)}
                  className={`rounded-[8px] px-2 py-1 transition-colors ${
                    currentLoopN === val
                      ? 'bg-[#0F2B21] text-[#CDF25A]'
                      : 'text-[#55635A] hover:text-[#111A14]'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          )}

          {onUpdateCode && arrayInitMatch && (
            <button
              type="button"
              onClick={handleShuffleArray}
              className="mr-1 rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3 py-2 font-mono text-label text-[#111A14] hover:bg-[#F1EDE0]"
            >
              Shuffle array
            </button>
          )}

          {!prefersReduced && (
            <button
              type="button"
              onClick={() => {
                if (isFinished) setStepIdx(0);
                setPlaying((p) => !p);
              }}
              className="rounded-[10px] bg-[#0F2B21] px-4 py-2 font-mono text-label uppercase text-[#CDF25A] hover:bg-[#194032]"
            >
              {playing ? 'Pause' : 'Play'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setStepIdx((s) => Math.max(0, s - 1));
            }}
            disabled={stepIdx === 0}
            className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3.5 py-2 font-mono text-label text-[#111A14] hover:bg-[#F1EDE0] disabled:opacity-40"
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setStepIdx((s) => Math.min(sim.steps.length - 1, s + 1));
            }}
            disabled={isFinished}
            className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3.5 py-2 font-mono text-label text-[#111A14] hover:bg-[#F1EDE0] disabled:opacity-40"
          >
            Step
          </button>
          <button
            type="button"
            title="Jump to next call, swap, or array update"
            onClick={() => {
              setPlaying(false);
              setStepIdx((currIdx) => {
                const target = sim.steps.findIndex((st, idx) => {
                  if (idx <= currIdx) return false;
                  const prev = sim.steps[idx - 1];
                  if (st.swapped || st.returned !== null) return true;
                  if (st.callStack?.length !== prev?.callStack?.length) return true;
                  if (JSON.stringify(st.arrays) !== JSON.stringify(prev?.arrays)) return true;
                  return false;
                });
                return target !== -1 ? target : sim.steps.length - 1;
              });
            }}
            disabled={isFinished}
            className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3 py-2 font-mono text-label text-[#111A14] hover:bg-[#F1EDE0] disabled:opacity-40"
          >
            Next change
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setStepIdx(sim.steps.length - 1);
            }}
            disabled={isFinished}
            className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3 py-2 font-mono text-label text-[#111A14] hover:bg-[#F1EDE0] disabled:opacity-40"
          >
            End
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setStepIdx(0);
            }}
            className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3.5 py-2 font-mono text-label text-[#111A14] hover:bg-[#F1EDE0]"
          >
            Reset
          </button>

          {!prefersReduced && (
            <div className="ml-1 flex items-center gap-1 rounded-[10px] border hairline-sage bg-[#F7F4EA] p-0.5 font-mono text-label">
              {[
                { label: '0.5x', ms: 840 },
                { label: '1x', ms: 420 },
                { label: '2x', ms: 200 },
                { label: '4x', ms: 90 }
              ].map((preset) => {
                const active = speedMs === preset.ms;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setSpeedMs(preset.ms)}
                    className={`rounded-[8px] px-2 py-1 transition-colors ${
                      active
                        ? 'bg-[#0F2B21] text-[#CDF25A]'
                        : 'text-[#55635A] hover:text-[#111A14]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Interactive step scrub bar */}
        {sim.steps.length > 1 && (
          <div className="w-full border-t hairline-sage pt-3">
            <div className="flex items-center gap-3">
              <input
                type="range"
                aria-label="Scrub execution step"
                min={0}
                max={sim.steps.length - 1}
                value={stepIdx}
                onChange={(e) => {
                  setPlaying(false);
                  setStepIdx(Number(e.target.value));
                }}
                className="w-full cursor-pointer accent-[#0F2B21]"
              />
              <span className="shrink-0 font-mono text-label text-[#55635A]">
                {Math.round(((stepIdx + 1) / sim.steps.length) * 100)}%
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Player Grid: Source Trace + Array Visualizer (left 7/12) + Variables & Result (right 5/12) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Source code with active line highlight + inline array visualizer */}
        <div className="space-y-4 lg:col-span-7">
          <div className="tile-ink overflow-x-auto">
            <div className="flex items-center justify-between border-b hairline-pine px-5 py-3">
              <span className="mono-label text-[#EFEBDD]/80">Live Trace · Line {currentStep?.line}</span>
              <span className="font-mono text-label text-[#CDF25A]">
                {currentStep?.callStack?.join(' → ')}
              </span>
            </div>
            <div className="px-3 py-3 font-mono text-code leading-[1.7]">
              {sourceLines.map((line, idx) => {
                const lineNum = idx + 1;
                const isActive = currentStep?.line === lineNum;
                const hasStep = sim.steps.some((s) => s.line === lineNum);
                const tone = getLineIdentity(lineNum);
                return (
                  <button
                    key={lineNum}
                    type="button"
                    disabled={!hasStep}
                    onClick={() => {
                      const nextIdx = sim.steps.findIndex((s, sIdx) => sIdx > stepIdx && s.line === lineNum);
                      const targetIdx =
                        nextIdx !== -1 ? nextIdx : sim.steps.findIndex((s) => s.line === lineNum);
                      if (targetIdx !== -1) {
                        setPlaying(false);
                        setStepIdx(targetIdx);
                      }
                    }}
                    title={hasStep ? `Jump to execution step on line ${lineNum}` : undefined}
                    style={{
                      borderLeft: isActive
                        ? '3px solid #CDF25A'
                        : line.trim()
                          ? `3px solid ${tone.hex}`
                          : '3px solid transparent',
                      backgroundColor: isActive ? '#1A4334' : undefined
                    }}
                    className={`flex w-full items-start gap-3 rounded px-2 py-0.5 text-left transition-colors ${
                      isActive
                        ? 'text-[#F1EDE0]'
                        : hasStep
                          ? 'text-[#EFEBDD]/80 hover:bg-[#16382B] hover:text-[#F1EDE0]'
                          : 'cursor-default text-[#EFEBDD]/80'
                    }`}
                  >
                    <span className="w-6 shrink-0 select-none text-right text-[#EFEBDD]/80">
                      {lineNum}
                    </span>
                    <span className="whitespace-pre">{line || ' '}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {arrayEntries.map(([name, data]) => {
            if (Array.isArray(data[0])) {
              const prevGrid = prevStep?.arrays?.[name];
              return (
                <div key={name} className="tile-paper p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-label font-medium text-[#111A14]">{name}[][]</span>
                    <span className="font-mono text-label text-[#55635A]">Lime = updated cell</span>
                  </div>
                  <div className="space-y-1 font-mono text-label">
                    {data.map((row, r) => (
                      <div key={r} className="flex flex-wrap gap-1">
                        {row.map((cellVal, c) => {
                          const cellChanged =
                            Array.isArray(prevGrid?.[r]) && prevGrid[r][c] !== cellVal;
                          return (
                            <span
                              key={c}
                              className={`inline-block min-w-[2.2rem] rounded border px-1.5 py-1 text-center transition-colors ${
                                cellChanged
                                  ? 'border-[#0F2B21] bg-[#CDF25A] font-semibold text-[#111A14]'
                                  : 'border-[#CFCABA] bg-[#F1EDE0] text-[#111A14]'
                              }`}
                            >
                              {cellVal}
                            </span>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            const comparedIndices =
              currentStep?.compared?.name === name ? currentStep.compared.indices : [];
            const swappedIndices =
              currentStep?.swapped?.name === name ? currentStep.swapped.indices : [];

            return (
              <div key={name} className="tile-paper p-1">
                <ArrayBarsVisualizer
                  name={name}
                  values={data}
                  barIds={currentStep?.arrayBarIds?.[name]}
                  comparedIndices={comparedIndices}
                  swappedIndices={swappedIndices}
                />
              </div>
            );
          })}
        </div>

        {/* Variable boxes + Call Stack + Final Result */}
        <div className="space-y-4 lg:col-span-5">
          <div className="tile-cream p-5">
            <span className="mono-label text-[#55635A]">Variables · Live Memory</span>
            {!hasAnyDeclared ? (
              <p className="mt-3 font-sans text-body text-[#55635A]">
                Waiting for the first variable...
              </p>
            ) : scalarEntries.length > 0 ? (
              <div className="mt-3 grid grid-cols-2 gap-3">
                {scalarEntries.map(([name, val]) => {
                  const prevVal = prevStep?.scalars?.[name];
                  const changed = prevVal !== undefined && prevVal !== val;
                  return (
                    <motion.div
                      key={`${name}-${val}`}
                      initial={changed ? { opacity: 0.8 } : false}
                      animate={{ opacity: 1 }}
                      transition={{ duration: TOKENS.motion.fast, ease: TOKENS.motion.ease }}
                      className={`rounded-[10px] border p-3 transition-colors ${
                        changed
                          ? 'border-[#0F2B21] bg-[#CDF25A] ring-2 ring-[#CDF25A]'
                          : 'border-[#CFCABA] bg-[#F1EDE0]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 font-mono text-label text-[#55635A]">
                        <span>{name}</span>
                        {changed && (
                          <span className="rounded bg-[#0F2B21] px-1.5 py-0.5 text-label text-[#CDF25A]">
                            {prevVal} → {val}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 font-serif text-h2 italic text-[#111A14]">
                        {val}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-3 font-sans text-small text-[#55635A]">
                Array values are tracked beside the code on the left.
              </p>
            )}
          </div>

          {(() => {
            const hasMultiStepCalls = sim.steps.some((st) => (st.callStack?.length || 0) > 1);
            if (!hasMultiStepCalls) return null;

            const frames = currentStep?.callStack || ['main()'];
            const reversedFrames = [...frames].reverse();

            return (
              <div className="tile-cream p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="mono-label text-[#55635A]">
                    Call Stack · Depth {frames.length}
                  </span>
                </div>
                <div className="space-y-2">
                  <AnimatePresence initial={false}>
                    {reversedFrames.map((frameLabel, idx) => {
                      const isTop = idx === 0;
                      const frameDepth = frames.length - idx;
                      return (
                        <motion.div
                          key={`${frameDepth}-${frameLabel}`}
                          initial={prefersReduced ? false : { opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={prefersReduced ? undefined : { opacity: 0, y: -4 }}
                          transition={{ duration: 0.18, ease: 'easeOut' }}
                          className={`flex items-center justify-between rounded-[10px] border px-4 py-2.5 ${
                            isTop
                              ? 'border-[#0F2B21] bg-[#0F2B21] text-[#F1EDE0]'
                              : 'border-[#CFCABA] bg-[#F1EDE0] text-[#111A14]'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className={`font-mono text-label ${
                                isTop ? 'text-[#CDF25A]' : 'text-[#55635A]'
                              }`}
                            >
                              #{frameDepth}
                            </span>
                            <span className="font-mono text-small font-medium">{frameLabel}</span>
                          </div>
                          <span
                            className={`font-mono text-label uppercase tracking-wider ${
                              isTop ? 'text-[#CDF25A]' : 'text-[#55635A]'
                            }`}
                          >
                            {isTop ? 'Running now' : 'Waiting'}
                          </span>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              </div>
            );
          })()}

          {isFinished ? (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="tile-pine flex items-center justify-between px-5 py-4"
            >
              <div>
                <span className="mono-label text-[#F1EDE0]/75">Result · main() Output</span>
                <p className="mt-0.5 font-sans text-body text-[#F1EDE0]">
                  main() finished and returned {currentStep?.returned ?? sim.returnValue}
                </p>
              </div>
              <div className="font-serif text-h1 italic text-[#CDF25A]">
                {currentStep?.returned ?? sim.returnValue}
              </div>
            </motion.div>
          ) : (
            <div className="tile-cream flex items-center justify-between px-5 py-3">
              <span className="mono-label text-[#55635A]">Result · main() Output</span>
              <span className="font-mono text-label text-[#55635A]">
                Running step {stepIdx + 1} of {sim.steps.length}...
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
