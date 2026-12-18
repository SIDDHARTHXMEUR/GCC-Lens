import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { runCInterpreter } from '../lib/cInterpreter';
import { compileSource } from '../lib/api';
import { analyzeSolvedInAdvance, countLoopsInCfg } from '../lib/analysis';
import { JargonText } from './JargonText';

function ArrayBarsVisualizer({ name, values, barIds, comparedIndices, swappedIndices }) {
  const maxAbs = Math.max(1, ...values.map((v) => Math.abs(v)));

  return (
    <div className="rounded-[10px] border hairline-cream bg-[#F1EDE0] p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="font-mono text-xs font-medium text-[#111A14]">
          Array: {name}[]
        </span>
        <span className="font-mono text-[11px] text-[#55635A]">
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
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="flex h-full flex-1 flex-col items-center justify-end gap-1"
            >
              <span className="font-mono text-xs font-medium text-[#111A14]">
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
              <span className="font-mono text-[11px] text-[#55635A]">
                [{idx}]
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

export function WatchItRunTab({ code, lang, optLevel, compileResult, onUpdateCode }) {
  const sim = useMemo(() => runCInterpreter(code), [code]);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(420);
  const [breakpoints, setBreakpoints] = useState(() => new Set());
  const [o0Result, setO0Result] = useState(null);
  const [o3Result, setO3Result] = useState(null);

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    setStepIdx(0);
    setPlaying(false);
    setBreakpoints(new Set());
  }, [code]);

  useEffect(() => {
    let cancelled = false;
    setO0Result(null);
    setO3Result(null);
    if (!code?.trim()) return undefined;

    if (optLevel === 'O0') {
      if (compileResult?.ok) setO0Result(compileResult);
      compileSource({ code, lang, optLevel: 'O3' })
        .then((res) => {
          if (!cancelled) setO3Result(res);
        })
        .catch(() => {});
    } else {
      compileSource({ code, lang, optLevel: 'O0' })
        .then((res) => {
          if (!cancelled) setO0Result(res);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [code, lang, optLevel, compileResult]);

  useEffect(() => {
    if (!playing || prefersReduced || !sim.supported) return undefined;
    if (stepIdx >= sim.steps.length - 1) {
      setPlaying(false);
      return undefined;
    }
    const id = setTimeout(() => {
      const nextIdx = Math.min(sim.steps.length - 1, stepIdx + 1);
      setStepIdx(nextIdx);
      const nextLine = sim.steps[nextIdx]?.line;
      if (nextLine && breakpoints.has(nextLine)) {
        setPlaying(false);
      }
    }, speedMs);
    return () => clearTimeout(id);
  }, [playing, prefersReduced, sim, stepIdx, speedMs, breakpoints]);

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
      } else if (e.code === 'Space' && tag !== 'BUTTON' && !prefersReduced) {
        e.preventDefault();
        setStepIdx((s) => (s >= sim.steps.length - 1 ? 0 : s));
        setPlaying((p) => !p);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sim, prefersReduced]);

  const sourceLines = useMemo(() => (code || '').replace(/\r\n/g, '\n').split('\n'), [code]);

  const raceData = useMemo(() => {
    const compareOpt = optLevel === 'O0' ? 'O3' : optLevel;
    const compareRes = optLevel === 'O0' ? o3Result : compileResult;
    if (!compareRes?.ok || !o0Result?.ok) return null;
    const activeInstr = compareRes.stats?.asmInstructions ?? 0;
    const o0Instr = o0Result.stats?.asmInstructions ?? activeInstr;
    const o0Loops = countLoopsInCfg(o0Result.cfg);
    const activeLoops = countLoopsInCfg(compareRes.cfg);
    const solved = analyzeSolvedInAdvance({ compileResult: compareRes, interpreterResult: sim });
    const loopRemoved = o0Loops > 0 && activeLoops === 0;
    return { compareOpt, activeInstr, o0Instr, loopRemoved, solved };
  }, [compileResult, o0Result, o3Result, optLevel, sim]);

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
  const factorialCallMatch = useMemo(
    () => (code || '').match(/return\s+factorial\(\s*(\d+)\s*\)\s*;/),
    [code]
  );
  const currentFactorialN = factorialCallMatch ? Number(factorialCallMatch[1]) : null;

  if (!sim.supported) {
    return (
      <section aria-label="Watch it run interactive player" className="tile-cream p-10 text-center">
        <span className="mono-label text-[#55635A]">Watch It Run · Live Player</span>
        <h2 className="mt-2 font-serif text-3xl text-[#111A14]">
          Watch it run supports simple programs. Try one of the examples.
        </h2>
        <p className="mt-2 font-sans text-base text-[#55635A]">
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

  function handleSetFactorialN(nextN) {
    if (!onUpdateCode || !factorialCallMatch) return;
    const nextCode = code.replace(factorialCallMatch[0], `return factorial(${nextN});`);
    onUpdateCode(nextCode);
  }

  function toggleBreakpoint(lineNum) {
    setBreakpoints((prev) => {
      const next = new Set(prev);
      if (next.has(lineNum)) next.delete(lineNum);
      else next.add(lineNum);
      return next;
    });
  }

  return (
    <section aria-label="Watch it run interactive player" className="space-y-6">
      {/* Intro + Controls Tile */}
      <div className="tile-sage flex flex-wrap items-center justify-between gap-4 px-6 py-5">
        <div>
          <span className="mono-label text-[#55635A]">
            Live Trace · Step {stepIdx + 1} / {sim.steps.length} (Player)
          </span>
          <h2 className="mt-1 font-serif text-2xl text-[#111A14]">
            {currentStep?.description || 'Ready to run'}
          </h2>
          {hasArrays && (
            <p className="mt-1 font-mono text-xs text-[#111A14]">
              Comparisons: {currentStep?.comparisons ?? 0}, Swaps: {currentStep?.swaps ?? 0}
            </p>
          )}
          {prefersReduced && (
            <p className="mt-1 font-mono text-xs text-[#55635A]">
              Reduced motion is active — use Step and Back to move one step at a time.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onUpdateCode && currentLoopN !== null && (
            <div className="mr-1 flex items-center gap-1 rounded-[10px] border hairline-sage bg-[#F7F4EA] p-0.5 font-mono text-xs">
              <span className="px-2 text-[11px] text-[#55635A]">N=</span>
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
              className="mr-1 rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3 py-2 font-mono text-xs text-[#111A14] hover:bg-[#F1EDE0]"
            >
              Shuffle array
            </button>
          )}

          {onUpdateCode && currentFactorialN !== null && (
            <div className="mr-1 flex items-center gap-1 rounded-[10px] border hairline-sage bg-[#F7F4EA] p-0.5 font-mono text-xs">
              <span className="px-2 text-[11px] text-[#55635A]">n=</span>
              {[3, 4, 5, 6, 7].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => handleSetFactorialN(val)}
                  className={`rounded-[8px] px-2 py-1 transition-colors ${
                    currentFactorialN === val
                      ? 'bg-[#0F2B21] text-[#CDF25A]'
                      : 'text-[#55635A] hover:text-[#111A14]'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          )}

          {!prefersReduced && (
            <button
              type="button"
              onClick={() => {
                if (isFinished) setStepIdx(0);
                setPlaying((p) => !p);
              }}
              className="rounded-[10px] bg-[#0F2B21] px-4 py-2 font-mono text-xs uppercase text-[#CDF25A] hover:bg-[#194032]"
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
            className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3.5 py-2 font-mono text-xs text-[#111A14] hover:bg-[#F1EDE0] disabled:opacity-40"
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
            className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3.5 py-2 font-mono text-xs text-[#111A14] hover:bg-[#F1EDE0] disabled:opacity-40"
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
            className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3 py-2 font-mono text-xs text-[#111A14] hover:bg-[#F1EDE0] disabled:opacity-40"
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
            className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3 py-2 font-mono text-xs text-[#111A14] hover:bg-[#F1EDE0] disabled:opacity-40"
          >
            End
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setStepIdx(0);
            }}
            className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3.5 py-2 font-mono text-xs text-[#111A14] hover:bg-[#F1EDE0]"
          >
            Reset
          </button>

          {!prefersReduced && (
            <div className="ml-1 flex items-center gap-1 rounded-[10px] border hairline-sage bg-[#F7F4EA] p-0.5 font-mono text-xs">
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
              <span className="shrink-0 font-mono text-xs text-[#55635A]">
                {Math.round(((stepIdx + 1) / sim.steps.length) * 100)}%
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Player Grid: Source Trace + Variable Boxes + Array Visualizer */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Source code with active line highlight */}
        <div className="tile-pine overflow-hidden lg:col-span-5">
          <div className="flex items-center justify-between border-b hairline-pine px-5 py-3">
            <span className="mono-label text-[#F1EDE0]/70">
              Live Trace · Line {currentStep?.line}
              {breakpoints.size > 0 ? ` · ${breakpoints.size} breakpoint${breakpoints.size === 1 ? '' : 's'}` : ''}
            </span>
            <span className="font-mono text-xs text-[#CDF25A]">
              {currentStep?.callStack?.join(' -> ')}
            </span>
          </div>
          <div className="px-3 py-3 font-mono text-[13px] leading-[1.7]">
            {sourceLines.map((line, idx) => {
              const lineNum = idx + 1;
              const isActive = currentStep?.line === lineNum;
              const hasStep = sim.steps.some((s) => s.line === lineNum);
              const hasBp = breakpoints.has(lineNum);
              return (
                <div
                  key={lineNum}
                  className={`flex w-full items-start gap-2 rounded px-1.5 py-0.5 text-left transition-colors ${
                    isActive
                      ? 'border-l-4 border-l-[#CDF25A] bg-[#1A4334] text-[#F1EDE0]'
                      : hasStep
                        ? 'text-[#F1EDE0]/75 hover:bg-[#16382B] hover:text-[#F1EDE0]'
                        : 'text-[#F1EDE0]/50'
                  }`}
                >
                  <button
                    type="button"
                    disabled={!hasStep}
                    onClick={() => toggleBreakpoint(lineNum)}
                    aria-label={hasBp ? `Remove breakpoint on line ${lineNum}` : `Set breakpoint on line ${lineNum}`}
                    title={hasStep ? (hasBp ? 'Remove breakpoint' : 'Click to pause here during Play') : undefined}
                    className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                      hasStep ? 'cursor-pointer hover:bg-[#245643]' : 'cursor-default opacity-0'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full transition-colors ${
                        hasBp ? 'bg-[#C9573B]' : 'border border-[#F1EDE0]/30'
                      }`}
                    />
                  </button>
                  <button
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
                    className={`flex flex-1 items-start gap-3 text-left ${
                      hasStep ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <span className="w-5 shrink-0 select-none text-right text-[#F1EDE0]/45">
                      {lineNum}
                    </span>
                    <span className="whitespace-pre">{line || ' '}</span>
                  </button>
                </div>
              );
            })}
          </div>
          <div className="border-t hairline-pine px-5 py-2 font-mono text-[11px] text-[#F1EDE0]/55">
            Click gutter dot to set breakpoint · Space = Play/Pause · Arrows = Step
          </div>
        </div>

        {/* Variable boxes + Array Bar Visualizer + Final Result */}
        <div className="space-y-4 lg:col-span-7">
          <div className="tile-cream p-5">
            <span className="mono-label text-[#55635A]">Variables · Live Memory</span>
            {!hasAnyDeclared ? (
              <p className="mt-3 font-sans text-base text-[#55635A]">
                Waiting for the first variable...
              </p>
            ) : (
              <div className="mt-3 space-y-4">
                {scalarEntries.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {scalarEntries.map(([name, val]) => {
                      const prevVal = prevStep?.scalars?.[name];
                      const changed = prevVal !== undefined && prevVal !== val;
                      return (
                        <motion.div
                          key={`${name}-${val}`}
                          initial={changed ? { scale: 0.96 } : false}
                          animate={{ scale: 1 }}
                          transition={{ duration: 0.2 }}
                          className={`rounded-[10px] border p-3 ${
                            changed
                              ? 'border-[#0F2B21] bg-[#CDF25A]'
                              : 'border-[#CFCABA] bg-[#F1EDE0]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 font-mono text-xs text-[#55635A]">
                            <span>{name}</span>
                            {changed && (
                              <span className="rounded bg-[#0F2B21] px-1.5 py-0.5 text-[10px] text-[#CDF25A]">
                                {prevVal} -&gt; {val}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 font-serif text-3xl italic text-[#111A14]">
                            {val}
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )}

                {arrayEntries.map(([name, data]) => {
                  if (Array.isArray(data[0])) {
                    const prevGrid = prevStep?.arrays?.[name];
                    return (
                      <div key={name} className="rounded-[10px] border hairline-cream bg-[#F1EDE0] p-3">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="font-mono text-xs font-medium text-[#111A14]">{name}[][]</span>
                          <span className="font-mono text-[11px] text-[#55635A]">Lime = updated cell</span>
                        </div>
                        <div className="space-y-1 font-mono text-xs">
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
                                        : 'border-[#CFCABA] bg-[#F7F4EA] text-[#111A14]'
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
                    <ArrayBarsVisualizer
                      key={name}
                      name={name}
                      values={data}
                      barIds={currentStep?.arrayBarIds?.[name]}
                      comparedIndices={comparedIndices}
                      swappedIndices={swappedIndices}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {(() => {
            const hasMultiStepCalls = sim.steps.some((st) => (st.callStack?.length || 0) > 1);
            if (!hasMultiStepCalls) return null;

            const frames = currentStep?.callStack || ['main()'];
            const reversedFrames = [...frames].reverse();
            const o0Fns = o0Result?.cfg ? Object.keys(o0Result.cfg).length : 0;
            const activeFns = compileResult?.cfg ? Object.keys(compileResult.cfg).length : 0;
            const optNote =
              optLevel !== 'O0' && o0Fns > activeFns && activeFns > 0
                ? `At -${optLevel}: inlined into ${activeFns} function`
                : '';

            return (
              <div className="tile-cream p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="mono-label text-[#55635A]">
                    Call Stack · Depth {frames.length}
                  </span>
                  {optNote && (
                    <span className="tag-chip border border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]">
                      {optNote}
                    </span>
                  )}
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
                              className={`font-mono text-[11px] ${
                                isTop ? 'text-[#CDF25A]' : 'text-[#55635A]'
                              }`}
                            >
                              #{frameDepth}
                            </span>
                            <span className="font-mono text-sm font-medium">{frameLabel}</span>
                          </div>
                          <span
                            className={`font-mono text-[11px] uppercase tracking-wider ${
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
                <p className="mt-0.5 font-sans text-base text-[#F1EDE0]">
                  main() finished and returned:
                </p>
              </div>
              <div className="font-serif text-5xl italic text-[#CDF25A]">
                {currentStep?.returned ?? sim.returnValue}
              </div>
            </motion.div>
          ) : (
            <div className="tile-cream flex items-center justify-between px-5 py-3">
              <span className="mono-label text-[#55635A]">Result · main() Output</span>
              <span className="font-mono text-xs text-[#55635A]">
                Running step {stepIdx + 1} of {sim.steps.length}...
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Race Panel: Instructions GCC wrote for the program (-O0 vs optimized level) */}
      {raceData && (
        <div className="tile-cream space-y-4 p-6">
          <div className="max-w-3xl">
            <span className="mono-label text-[#55635A]">
              Instruction Count · -O0 vs -{raceData.compareOpt}
              {optLevel === 'O0' ? ' (Preview)' : ''}
            </span>
            <h3 className="mt-1 font-serif text-2xl text-[#111A14]">
              {raceData.solved.status === 'yes' ? (
                <JargonText
                  text={`At -O0 GCC wrote ${raceData.o0Instr} CPU instructions. At -${raceData.compareOpt} GCC worked out the answer (${raceData.solved.value}) while compiling and wrote ${raceData.activeInstr} instructions.`}
                />
              ) : (
                <JargonText
                  text={`At -O0 GCC wrote ${raceData.o0Instr} CPU instructions for the program. At -${raceData.compareOpt} GCC wrote ${raceData.activeInstr} instructions.`}
                />
              )}
            </h3>
            <p className="mt-1.5 font-sans text-sm text-[#55635A]">
              More instructions does not always mean slower. GCC sometimes writes more code (like unrolling a loop) to make the program faster.
            </p>
          </div>

          {raceData.loopRemoved && raceData.solved.status === 'yes' && (
            <div className="flex flex-wrap items-center gap-3 rounded-[10px] border hairline-sage bg-[#DDE3D0] px-4 py-3">
              <motion.span
                initial={{ opacity: 1 }}
                animate={{ opacity: 0.78 }}
                transition={{ duration: 0.45 }}
                className="rounded-[8px] border border-[#C9573B] bg-[#F7F4EA] px-3 py-1 font-mono text-xs font-medium text-[#9E3F27] line-through"
              >
                Repeating loop
              </motion.span>
              <span className="font-mono text-xs text-[#55635A]">shortcut -&gt;</span>
              <motion.span
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.35 }}
                className="rounded-[8px] bg-[#0F2B21] px-3 py-1 font-mono text-xs text-[#CDF25A]"
              >
                Answer ready while compiling: {raceData.solved.value}
              </motion.span>
            </div>
          )}

          <div className="space-y-3 pt-1">
            {(() => {
              const max = Math.max(1, raceData.o0Instr, raceData.activeInstr);
              const o0Pct = Math.max(8, Math.round((raceData.o0Instr / max) * 100));
              const activePct = Math.max(8, Math.round((raceData.activeInstr / max) * 100));
              return (
                <>
                  <div className="flex items-center gap-3">
                    <span className="w-16 font-mono text-xs text-[#55635A]">-O0</span>
                    <div className="h-5 flex-1 overflow-hidden rounded bg-[#F1EDE0]">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${o0Pct}%` }}
                        transition={{ duration: 0.4, ease: 'easeOut' }}
                        className="h-full bg-[#55635A]"
                      />
                    </div>
                    <span className="w-28 text-right font-mono text-xs text-[#111A14]">
                      {raceData.o0Instr} instructions
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="w-16 font-mono text-xs font-medium text-[#0F2B21]">
                      -{raceData.compareOpt}
                    </span>
                    <div className="h-5 flex-1 overflow-hidden rounded bg-[#F1EDE0]">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${activePct}%` }}
                        transition={{ duration: 0.4, ease: 'easeOut' }}
                        className="h-full bg-[#CDF25A]"
                      />
                    </div>
                    <span className="w-28 text-right font-mono text-xs font-medium text-[#111A14]">
                      {raceData.activeInstr} instructions
                    </span>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </section>
  );
}
