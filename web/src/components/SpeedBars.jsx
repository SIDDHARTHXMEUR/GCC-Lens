import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { OPT_LEVELS } from '../data/stages';
import { compileSource } from '../lib/api';

export function SpeedBars({
  code,
  lang,
  optLevel,
  compileResult,
  onSelectOpt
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
        const missing = OPT_LEVELS.map((o) => o.id).filter((id) => id !== optLevel);
        const results = await Promise.all(
          missing.map(async (id) => {
            const res = await compileSource({ code, lang, optLevel: id });
            return [id, res.ok ? res.stats?.asmInstructions ?? 0 : null];
          })
        );
        if (cancelled) return;
        loadedScopeRef.current = currentScope;
        setCountsState((prev) => {
          const baseMap = prev.scope === currentScope ? prev.map : {};
          const next = { ...baseMap };
          for (const [id, val] of results) {
            if (val !== null) next[id] = val;
          }
          return { scope: currentScope, map: next };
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
      className="tile-cream px-5 py-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-3">
          <span className="mono-label text-[#55635A]">(Speed Bars) CPU Instructions by Level</span>
          <span className="font-sans text-sm text-[#55635A]">
            Fewer instructions usually means the computer finishes sooner.
          </span>
        </div>
        {loadingAll && (
          <span className="mono-label text-[#55635A]">Measuring all 5 levels...</span>
        )}
      </div>

      {/* Compact 5-column horizontal grid so Speed Bars takes minimal vertical height */}
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-5">
        {OPT_LEVELS.map((opt) => {
          const count = activeCounts[opt.id];
          const isSelected = opt.id === optLevel;
          const pct = Number.isFinite(count) ? Math.max(8, Math.round((count / maxCount) * 100)) : 0;

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelectOpt(opt.id)}
              className={`group flex flex-col justify-between rounded-[10px] border p-2.5 text-left transition-colors ${
                isSelected
                  ? 'border-[#0F2B21] bg-[#0F2B21] text-[#F1EDE0]'
                  : 'border-[#CFCABA] bg-[#F1EDE0]/65 text-[#111A14] hover:bg-[#DDE3D0]/70'
              }`}
              aria-label={`Select -${opt.label}: ${Number.isFinite(count) ? `${count} instructions` : 'updating'}`}
            >
              <div className="flex items-baseline justify-between">
                <span className={`font-mono text-xs font-medium ${isSelected ? 'text-[#CDF25A]' : 'text-[#55635A]'}`}>
                  -{opt.label}
                </span>
                <span className="font-mono text-xs font-medium">
                  {Number.isFinite(count) ? `${count} instr` : '...'}
                </span>
              </div>

              <div className={`mt-2 h-2 w-full overflow-hidden rounded-full ${isSelected ? 'bg-[#1D4234]' : 'bg-[#E3DEC9]'}`}>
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
        <p className="mt-2.5 font-sans text-xs text-[#55635A]">
          More instructions here is normal: GCC traded size for speed.
        </p>
      )}
    </section>
  );
}
