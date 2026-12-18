import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { runCInterpreter } from '../lib/cInterpreter';
import { compileSource } from '../lib/api';
import { parseDotCfg } from '../lib/dotParser';
import { JargonText } from './JargonText';

export function WatchItRunTab({ code, lang, optLevel, compileResult }) {
  const sim = useMemo(() => runCInterpreter(code), [code]);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(450);
  const [o0Result, setO0Result] = useState(null);

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    setStepIdx(0);
    setPlaying(false);
  }, [code]);

  useEffect(() => {
    let cancelled = false;
    if (optLevel === 'O0') {
      if (compileResult?.ok) setO0Result(compileResult);
      return undefined;
    }
    if (!code?.trim()) return undefined;
    compileSource({ code, lang, optLevel: 'O0' })
      .then((res) => {
        if (!cancelled) setO0Result(res);
      })
      .catch(() => {});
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
      setStepIdx((s) => Math.min(sim.steps.length - 1, s + 1));
    }, speedMs);
    return () => clearTimeout(id);
  }, [playing, prefersReduced, sim, stepIdx, speedMs]);

  const sourceLines = useMemo(() => (code || '').replace(/\r\n/g, '\n').split('\n'), [code]);

  const raceData = useMemo(() => {
    if (!compileResult?.ok) return null;
    const activeInstr = compileResult.stats?.asmInstructions ?? 0;
    const o0Instr = o0Result?.ok ? o0Result.stats?.asmInstructions ?? activeInstr : activeInstr;
    const countLoops = (cfg) => {
      if (!cfg) return 0;
      let total = 0;
      for (const dot of Object.values(cfg)) total += parseDotCfg(dot).loopCount;
      return total;
    };
    const o0Loops = countLoops(o0Result?.cfg);
    const activeLoops = countLoops(compileResult.cfg);
    const optText = compileResult.optimizedClean || compileResult.optimized || '';
    const constMatch = optText.match(/main\s*\([^)]*\)\s*\{[\s\S]*?return\s+(-?\d+)\s*;/);
    const loopRemoved = optLevel !== 'O0' && o0Loops > 0 && activeLoops === 0;
    const foldedAnswer = constMatch ? constMatch[1] : null;
    return { activeInstr, o0Instr, loopRemoved, foldedAnswer };
  }, [compileResult, o0Result, optLevel]);

  if (!sim.supported) {
    return (
      <section aria-label="Watch it run" className="tile-cream p-10 text-center">
        <span className="mono-label text-[#55635A]">(Watch It Run)</span>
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
  const finalReturn = sim.steps[sim.steps.length - 1]?.returned ?? sim.returnValue;

  return (
    <section aria-label="Watch it run interactive player" className="space-y-6">
      {/* Intro + Controls Tile */}
      <div className="tile-sage flex flex-wrap items-center justify-between gap-4 px-6 py-5">
        <div>
          <span className="mono-label text-[#55635A]">
            (Watch It Run) Step {stepIdx + 1} of {sim.steps.length}
          </span>
          <h2 className="mt-1 font-serif text-2xl text-[#111A14]">
            {currentStep?.description || 'Ready to run'}
          </h2>
          {prefersReduced && (
            <p className="mt-1 font-mono text-xs text-[#55635A]">
              Reduced motion is active — use Step and Back to move one step at a time.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!prefersReduced && (
            <button
              type="button"
              onClick={() => {
                if (stepIdx >= sim.steps.length - 1) setStepIdx(0);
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
            disabled={stepIdx >= sim.steps.length - 1}
            className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3.5 py-2 font-mono text-xs text-[#111A14] hover:bg-[#F1EDE0] disabled:opacity-40"
          >
            Step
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
            <label className="ml-2 flex items-center gap-2 font-mono text-xs text-[#55635A]">
              <span>Speed</span>
              <input
                type="range"
                aria-label="Playback speed"
                min={80}
                max={900}
                step={40}
                value={980 - speedMs}
                onChange={(e) => setSpeedMs(980 - Number(e.target.value))}
                className="w-24 accent-[#0F2B21]"
              />
            </label>
          )}
        </div>
      </div>

      {/* Player Grid: Source Trace + Animated Variable Boxes */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Source code with active line highlight */}
        <div className="tile-pine overflow-hidden lg:col-span-6">
          <div className="flex items-center justify-between border-b hairline-pine px-5 py-3">
            <span className="mono-label text-[#F1EDE0]/70">(Executing Line {currentStep?.line})</span>
            <span className="font-mono text-xs text-[#CDF25A]">
              {currentStep?.callStack?.join(' -> ')}
            </span>
          </div>
          <div className="code-scroll max-h-[360px] overflow-auto px-3 py-3 font-mono text-[13px] leading-[1.7]">
            {sourceLines.map((line, idx) => {
              const lineNum = idx + 1;
              const isActive = currentStep?.line === lineNum;
              return (
                <div
                  key={lineNum}
                  className={`flex items-start gap-3 rounded px-2 py-0.5 transition-colors ${
                    isActive
                      ? 'border-l-4 border-l-[#CDF25A] bg-[#1A4334] text-[#F1EDE0]'
                      : 'text-[#F1EDE0]/75'
                  }`}
                >
                  <span className="w-6 shrink-0 select-none text-right text-[#F1EDE0]/45">
                    {lineNum}
                  </span>
                  <span className="whitespace-pre">{line || ' '}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Variable boxes + Output box */}
        <div className="space-y-4 lg:col-span-6">
          <div className="tile-cream p-5">
            <span className="mono-label text-[#55635A]">(Memory Boxes) Live Variables</span>
            {scalarEntries.length === 0 && arrayEntries.length === 0 ? (
              <p className="mt-3 font-sans text-base text-[#55635A]">
                No variables created yet on this step.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {scalarEntries.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                          <div className="font-mono text-xs text-[#55635A]">{name}</div>
                          <div className="mt-1 font-serif text-3xl italic text-[#111A14]">
                            {val}
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )}

                {arrayEntries.map(([name, data]) => (
                  <div key={name} className="rounded-[10px] border hairline-cream bg-[#F1EDE0] p-3">
                    <div className="font-mono text-xs text-[#55635A]">{name}[]</div>
                    <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-xs">
                      {Array.isArray(data[0])
                        ? data.map((row, r) => (
                            <span key={r} className="rounded bg-[#F7F4EA] px-2 py-1 text-[#111A14]">
                              [{row.join(', ')}]
                            </span>
                          ))
                        : data.map((cell, c) => (
                            <span
                              key={c}
                              className="rounded border hairline-cream bg-[#F7F4EA] px-2.5 py-1 text-[#111A14]"
                            >
                              {cell}
                            </span>
                          ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="tile-pine flex items-center justify-between px-5 py-4">
            <div>
              <span className="mono-label text-[#F1EDE0]/70">(Program Answer)</span>
              <p className="mt-0.5 font-sans text-base text-[#F1EDE0]/85">
                {currentStep?.returned !== null && currentStep?.returned !== undefined
                  ? 'main() just finished and returned:'
                  : stepIdx >= sim.steps.length - 1
                    ? 'Finished running:'
                    : 'Final answer when finished:'}
              </p>
            </div>
            <div className="font-serif text-5xl italic text-[#CDF25A]">
              {currentStep?.returned ?? finalReturn ?? '—'}
            </div>
          </div>
        </div>
      </div>

      {/* Race Panel: O0 vs Selected Optimization Level */}
      {raceData && (
        <div className="tile-cream space-y-4 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl">
              <span className="mono-label text-[#55635A]">
                (The Race) -O0 vs -{optLevel}
              </span>
              <h3 className="mt-1 font-serif text-2xl text-[#111A14]">
                {raceData.loopRemoved && raceData.foldedAnswer !== null ? (
                  <JargonText
                    text={`At -O0 the computer runs ${sim.steps.length} program steps (${raceData.o0Instr} CPU instructions). At -${optLevel} GCC worked out the answer (${raceData.foldedAnswer}) in advance and needs only ${raceData.activeInstr} instructions.`}
                  />
                ) : (
                  <JargonText
                    text={`Executing this program takes ${sim.steps.length} source steps. GCC generated ${raceData.o0Instr} CPU instructions at -O0 vs ${raceData.activeInstr} instructions at -${optLevel}.`}
                  />
                )}
              </h3>
            </div>
          </div>

          {/* Shortcut animation when optimization genuinely removed the loop */}
          {raceData.loopRemoved && raceData.foldedAnswer !== null && (
            <div className="flex flex-wrap items-center gap-4 rounded-[10px] border hairline-sage bg-[#DDE3D0] px-4 py-3">
              <motion.span
                initial={{ opacity: 1 }}
                animate={{ opacity: 0.28 }}
                transition={{ duration: 0.6 }}
                className="rounded-[8px] border border-[#C9573B] bg-[#F7F4EA] px-3 py-1 font-mono text-xs text-[#C9573B] line-through"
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
                Answer ready before running: {raceData.foldedAnswer}
              </motion.span>
            </div>
          )}

          {/* Two comparison progress bars */}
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
                      -{optLevel}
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
