import { useEffect, useMemo, useRef, useState } from 'react';
import { analyzeSolvedInAdvance, countLoopsInCfg } from '../lib/analysis';
import { runCInterpreter } from '../lib/cInterpreter';
import { COPY } from '../copy';

export function InsightHeadline({
  examples,
  selectedExampleId,
  onSelectExample,
  code,
  optLevel,
  compileResult,
  o0Baseline,
  hasO0ForScope
}) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popoverRef = useRef(null);

  useEffect(() => {
    if (!popoverOpen) return undefined;
    function onDocClick(e) {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        setPopoverOpen(false);
      }
    }
    function onEsc(e) {
      if (e.key === 'Escape') setPopoverOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onEsc);
    };
  }, [popoverOpen]);

  const activeExample = useMemo(
    () => examples.find((ex) => ex.id === selectedExampleId) || null,
    [examples, selectedExampleId]
  );

  const sentence = useMemo(() => {
    if (!compileResult?.ok) {
      return COPY.insight.beforeFirst;
    }

    const progName = activeExample?.title || COPY.insight.customProgram;
    const loops = countLoopsInCfg(compileResult.cfg);
    const sim = runCInterpreter(code || '');
    const solved = analyzeSolvedInAdvance({ compileResult, interpreterResult: sim });

    if (optLevel === 'O0') {
      const loopPhrase =
        loops === 0 ? 'straight without loops' : loops === 1 ? '1 repeating loop step by step' : `${loops} repeating loops step by step`;
      return `${progName} at \u2212O0: running ${loopPhrase}.`;
    }

    const o0Loops = hasO0ForScope ? countLoopsInCfg(o0Baseline.cfg) : loops;
    const loopDisappeared = o0Loops > 0 && loops === 0;
    const o0Instr = hasO0ForScope ? o0Baseline.stats?.asmInstructions ?? 0 : 0;
    const curInstr = compileResult.stats?.asmInstructions ?? 0;
    const pctChange = o0Instr > 0 ? Math.round(((o0Instr - curInstr) / o0Instr) * 100) : 0;

    const o0Calls = (o0Baseline.assemblyClean || '').match(/\bcall\s+(?!___main|__main)\w+/g)?.length || 0;
    const curCalls = (compileResult.assemblyClean || compileResult.assembly || '').match(/\bcall\s+(?!___main|__main)\w+/g)?.length || 0;
    const inlinedCall = o0Calls > curCalls && o0Calls > 0;

    if (loopDisappeared && solved.status === 'yes') {
      return `${progName} at \u2212${optLevel}: GCC replaced the loop with the number ${solved.value}.`;
    }
    if (solved.status === 'yes') {
      return `${progName} at \u2212${optLevel}: GCC computed the answer (${solved.value}) while compiling.`;
    }
    if (inlinedCall) {
      return `${progName} at \u2212${optLevel}: GCC folded helper calls straight into the caller.`;
    }
    if (pctChange > 0) {
      return `${progName} at \u2212${optLevel}: GCC trimmed ${o0Instr} instructions down to ${curInstr} (${pctChange}% shorter).`;
    }
    if (pctChange < 0) {
      return `${progName} at \u2212${optLevel}: GCC expanded steps by ${Math.abs(pctChange)}% for speed.`;
    }
    const loopPhrase = loops === 0 ? 'no loops remaining' : loops === 1 ? '1 active loop' : `${loops} active loops`;
    return `${progName} at \u2212${optLevel}: compiled with ${loopPhrase}.`;
  }, [compileResult, activeExample, code, optLevel, hasO0ForScope, o0Baseline]);

  return (
    <section
      aria-label="Compiler insight summary"
      className="flex scroll-mt-24 flex-col justify-between gap-4 py-1 md:min-h-[104px] md:flex-row md:items-start"
    >
      <h1 className="font-serif text-h1 text-[#111A14] md:max-w-[78%]">
        {sentence}
      </h1>

      <div ref={popoverRef} className="relative shrink-0 md:pt-1.5">
        <button
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          aria-expanded={popoverOpen}
          aria-haspopup="dialog"
          className="inline-flex h-9 min-w-[180px] items-center justify-between gap-2 rounded-[10px] border hairline-cream bg-[#F7F4EA] px-3.5 font-sans text-small font-medium text-[#111A14] transition-colors hover:bg-[#E7ECDD]"
        >
          <span className="font-mono text-label uppercase text-[#4A5A50]">Examples</span>
          <span>{activeExample ? activeExample.title : COPY.insight.customProgram}</span>
          <span aria-hidden="true" className="font-mono text-label text-[#4A5A50]">
            ▾
          </span>
        </button>

        {popoverOpen && (
          <div
            role="dialog"
            aria-label="Choose an example program"
            className="tile-paper absolute right-0 top-full z-40 mt-2 max-h-[70vh] w-[min(92vw,420px)] overflow-y-auto p-3"
          >
            <div className="mb-2 flex items-center justify-between border-b hairline-cream px-2 pb-2">
              <span className="mono-label text-[#4A5A50]">{COPY.insight.examplesPrompt}</span>
              <button
                type="button"
                onClick={() => setPopoverOpen(false)}
                className="font-mono text-label text-[#4A5A50] hover:text-[#111A14]"
              >
                Esc
              </button>
            </div>
            <div className="space-y-1">
              {examples.map((ex) => {
                const selected = ex.id === selectedExampleId;
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => {
                      onSelectExample(ex.id);
                      setPopoverOpen(false);
                    }}
                    className={`flex w-full flex-col items-start rounded-[10px] px-3 py-2 text-left transition-colors ${
                      selected
                        ? 'bg-[#0F2B21] text-[#EFEBDD]'
                        : 'text-[#111A14] hover:bg-[#E7ECDD]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-sans text-small font-medium">{ex.title}</span>
                      <span
                        className={`font-mono text-label uppercase ${
                          selected ? 'text-[#CDF25A]' : 'text-[#4A5A50]'
                        }`}
                      >
                        {ex.lang === 'cpp' ? 'C++' : 'C'}
                      </span>
                    </div>
                    <span
                      className={`mt-0.5 font-sans text-label ${
                        selected ? 'text-[#EFEBDD]/85' : 'text-[#55635A]'
                      }`}
                    >
                      {ex.tryThis || ex.lookFor}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
