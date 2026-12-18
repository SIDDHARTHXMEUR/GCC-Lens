import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { OPT_LEVELS } from '../data/stages';
import { compileSummary } from '../lib/api';

export function SpeedBars({
  code,
  lang,
  optLevel,
  compileResult,
  onSelectOpt,
  onSummaryLoaded
}) {
  const [countsState, setCountsState] = useState({ scope: '', map: {} });
  const [loadingAll, setLoadingAll] = useState(false);
  const currentScope = `${lang}:${code}`;
  const loadedScopeRef = useRef('');

  useEffect(() => {
    setCountsState({ scope: currentScope, map: {} });
    loadedScopeRef.current = '';
  }, [currentScope]);

  useEffect(() => {
    let cancelled = false;
    if (!code?.trim() || !compileResult?.ok) {
      return undefined;
    }

    setCountsState((prev) => {
      const baseMap = prev.scope === currentScope ? prev.map : {};
      return {
        scope: currentScope,
        map: {
          ...baseMap,
          [optLevel]: compileResult.stats?.asmInstructions ?? 0
        }
      };
    });

    // Fetch missing optimization levels only once per code/lang scope
    if (loadedScopeRef.current === currentScope) {
      return undefined;
    }

    async function loadAllForScope() {
      setLoadingAll(true);
      try {
        const res = await compileSummary({ code, lang });
        if (cancelled || !res?.ok || !res.counts) return;
        loadedScopeRef.current = currentScope;
        onSummaryLoaded?.(currentScope, res.counts);
        setCountsState((prev) => {
          const baseMap = prev.scope === currentScope ? prev.map : {};
          return {
            scope: currentScope,
            map: { ...baseMap, ...res.counts }
          };
        });
      } catch {
        // Keep whatever loaded
      } finally {
        if (!cancelled) setLoadingAll(false);
      }
    }

    const timer = setTimeout(loadAllForScope, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [code, lang, optLevel, compileResult, currentScope]);

  const activeCounts = countsState.scope === currentScope ? countsState.map : {};
  const values = OPT_LEVELS.map((o) => activeCounts[o.id]).filter((v) => Number.isFinite(v));
  const maxCount = Math.max(1, ...values);

  const hasSizeForSpeedTradeoff = useMemo(() => {
    const order = ['O0', 'O1', 'O2', 'O3'];
    for (let i = 0; i < order.length; i += 1) {
      for (let j = i + 1; j < order.length; j += 1) {
        const low = activeCounts[order[i]];
        const high = activeCounts[order[j]];
        if (Number.isFinite(low) && Number.isFinite(high) && high > low) {
          return true;
        }
      }
    }
    return false;
  }, [activeCounts]);

  return (
    <section
      aria-label="Instruction count comparison across optimization levels"
      className="tile-cream px-6 py-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-3">
          <span className="mono-label text-[#55635A]">Speed Comparison · Instructions by Level</span>
          <span className="font-sans text-small text-[#55635A]">
            Fewer instructions usually means the computer finishes sooner.
          </span>
        </div>
        {loadingAll && (
          <span className="mono-label text-[#55635A]">Measuring all 5 levels...</span>
        )}
      </div>

      <p className="sr-only">
        {OPT_LEVELS.map((o) =>
          Number.isFinite(activeCounts[o.id])
            ? `At -${o.label}, ${activeCounts[o.id]} instructions.`
            : `At -${o.label}, instruction count loading.`
        ).join(' ')}
      </p>

      {/* Unified hairline 5-level strip */}
      <div className="mt-3.5 grid grid-cols-1 divide-y divide-[#CFCABA] overflow-hidden rounded-[12px] border border-[#CFCABA] sm:grid-cols-5 sm:divide-x sm:divide-y-0">
        {OPT_LEVELS.map((opt) => {
          const count = activeCounts[opt.id];
          const isSelected = opt.id === optLevel;
          const pct = Number.isFinite(count) ? Math.max(8, Math.round((count / maxCount) * 100)) : 0;

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelectOpt(opt.id)}
              className={`group flex flex-col justify-between p-3 text-left transition-colors ${
                isSelected
                  ? 'bg-[#0F2B21] text-[#F1EDE0]'
                  : 'bg-[#F7F4EA] text-[#111A14] hover:bg-[#DDE3D0]/65'
              }`}
              aria-label={`Select -${opt.label}: ${Number.isFinite(count) ? `${count} instructions` : 'updating'}`}
            >
              <div className="flex items-baseline justify-between">
                <span className={`font-mono text-label font-medium ${isSelected ? 'text-[#CDF25A]' : 'text-[#55635A]'}`}>
                  -{opt.label}
                </span>
                <span className="font-mono text-label font-medium">
                  {Number.isFinite(count) ? `${count} instr` : '...'}
                </span>
              </div>

              <div className={`mt-2 h-1.5 w-full overflow-hidden rounded-full ${isSelected ? 'bg-[#1D4234]' : 'bg-[#E3DEC9]'}`}>
                {Number.isFinite(count) ? (
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className={`h-full rounded-full ${isSelected ? 'bg-[#CDF25A]' : 'bg-[#0F2B21]'}`}
                  />
                ) : (
                  <div className="h-full w-1/3 animate-pulse rounded-full bg-[#CFCABA]" />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {hasSizeForSpeedTradeoff && (
        <p className="mt-2.5 font-sans text-label text-[#55635A]">
          More instructions can be normal: GCC sometimes writes more code to make the program faster.
        </p>
      )}
    </section>
  );
}
