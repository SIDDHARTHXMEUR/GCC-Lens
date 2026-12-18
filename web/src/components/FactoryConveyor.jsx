import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { STAGES } from '../data/stages';
import { TOKENS } from '../styles/tokens';

export function FactoryConveyor({
  activeStageId,
  onSelectStage,
  code,
  compileResult,
  compiling = false,
  tourStep = -1
}) {
  const activeIdx = Math.max(
    0,
    STAGES.findIndex((s) => s.id === activeStageId)
  );
  const [beltIdx, setBeltIdx] = useState(activeIdx);

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (!compiling || prefersReduced) {
      setBeltIdx(tourStep >= 0 ? Math.min(STAGES.length - 1, tourStep) : activeIdx);
      return undefined;
    }
    setBeltIdx(0);
    const id = setInterval(() => {
      setBeltIdx((prev) => (prev + 1) % STATIONS_LEN);
    }, 220);
    return () => clearInterval(id);
  }, [compiling, prefersReduced, activeIdx, tourStep]);

  const cardIdx = compiling && !prefersReduced ? beltIdx : activeIdx;

  return (
    <section
      aria-label="Compiler pipeline stages"
      className="tile-cream px-6 py-5"
    >
      {/* Unified hairline 6-station strip — sliding highlight sits on z-0 layer strictly below z-10 text */}
      <div className="relative overflow-hidden rounded-[12px] border border-[#CFCABA]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"
        >
          {STAGES.map((station, idx) => {
            const isCurrent = idx === activeIdx;
            return (
              <div key={station.id} className="relative">
                {isCurrent && (
                  <motion.div
                    layoutId="factory-active"
                    transition={{ duration: TOKENS.motion.medium, ease: TOKENS.motion.ease }}
                    className="absolute inset-0 border-t-2 border-t-[#CDF25A] bg-[#0F2B21]"
                  />
                )}
              </div>
            );
          })}
        </div>

        <div className="relative z-10 grid grid-cols-2 divide-y divide-[#CFCABA] sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
          {STAGES.map((station, idx) => {
            const isCurrent = idx === activeIdx;
            const hasFreshOutput =
              station.apiField === null
                ? Boolean(code?.trim())
                : Boolean(compileResult?.ok && compileResult[station.apiField]);
            return (
              <button
                key={station.id}
                type="button"
                onClick={() => onSelectStage(station.id)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    onSelectStage(STAGES[(idx + 1) % STAGES.length].id);
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    onSelectStage(STAGES[(idx - 1 + STAGES.length) % STAGES.length].id);
                  }
                }}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={`(${station.num}) ${station.plain} ${station.tech}`}
                className={`relative flex flex-col justify-between px-4 py-3.5 text-left transition-colors ${
                  isCurrent
                    ? 'bg-transparent text-[#EFEBDD]'
                    : 'bg-transparent text-[#111A14] hover:bg-[#DDE3D0]/55'
                }`}
              >
                <div className="relative z-10 flex items-center justify-between">
                  <span
                    className={`font-mono text-label ${
                      isCurrent ? 'text-[#CDF25A]' : 'text-[#4A5A50]'
                    }`}
                  >
                    ({station.num})
                  </span>
                  <div className="flex items-center gap-1.5">
                    {hasFreshOutput && !compiling && (
                      <span
                        title="Stage complete"
                        aria-hidden="true"
                        className={`font-mono text-label ${
                          isCurrent ? 'text-[#CDF25A]' : 'text-[#4A5A50]'
                        }`}
                      >
                        ✓
                      </span>
                    )}
                    {isCurrent && (
                      <span className="h-2 w-2 rounded-full bg-[#CDF25A]" />
                    )}
                  </div>
                </div>
                <div className="relative z-10 mt-2 font-serif text-h3 leading-tight tracking-tight">
                  {station.plain}
                </div>
                <div
                  className={`relative z-10 mt-1 font-mono text-label ${
                    isCurrent ? 'text-[#EFEBDD]/75' : 'text-[#4A5A50]'
                  }`}
                >
                  {station.tech}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Subtle compile progress rail */}
      <div className="mt-3 h-[3px] w-full overflow-hidden rounded-full bg-[#E6E0CE]">
        <div
          className="h-full bg-[#0F2B21] transition-all duration-200"
          style={{ width: `${Math.round(((cardIdx + 1) / STATIONS_LEN) * 100)}%` }}
        />
      </div>
    </section>
  );
}

const STATIONS_LEN = STAGES.length;
