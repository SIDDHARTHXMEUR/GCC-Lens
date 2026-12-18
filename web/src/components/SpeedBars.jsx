import { useEffect, useMemo, useState } from 'react';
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
  const [counts, setCounts] = useState({});
  const [scopeKey, setScopeKey] = useState('');
  const [loadingAll, setLoadingAll] = useState(false);

  const currentScope = `${lang}:${code}`;

  // Immediately clear stale bars when example, language, or code changes
  useEffect(() => {
    setCounts({});
    setScopeKey(currentScope);
  }, [currentScope]);

  useEffect(() => {
    let cancelled = false;
    if (!code?.trim() || !compileResult?.ok) {
      return undefined;
    }

    setCounts((prev) => ({
      ...prev,
      [optLevel]: compileResult.stats?.asmInstructions ?? 0
    }));

    async function loadOthers() {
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
        setCounts((prev) => {
          const next = { ...prev };
          for (const [id, val] of results) {
            if (val !== null) next[id] = val;
          }
          return next;
        });
      } catch {
        // Keep whatever we have
      } finally {
        if (!cancelled) setLoadingAll(false);
      }
    }

    const timer = setTimeout(loadOthers, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [code, lang, optLevel, compileResult]);

  const activeCounts = scopeKey === currentScope ? counts : {};
  const values = OPT_LEVELS.map((o) => activeCounts[o.id]).filter((v) => Number.isFinite(v));
  const maxCount = Math.max(1, ...values);

  // Detect if any higher level has more instructions than a lower level (e.g. O3 unrolling)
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
    <section aria-label="Instruction count comparison across optimization levels" className="tile-cream px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="mono-label text-[#55635A]">(Speed Bars) CPU Instructions by Level</span>
          <p className="mt-1 font-sans text-base text-[#111A14]">
            Fewer instructions usually means the computer finishes sooner.
          </p>
        </div>
        {loadingAll && (
          <span className="mono-label text-[#55635A]">Updating all 5 levels...</span>
        )}
      </div>

      <div className="mt-4 space-y-2.5">
        {OPT_LEVELS.map((opt) => {
          const count = activeCounts[opt.id];
          const isSelected = opt.id === optLevel;
          const pct = Number.isFinite(count) ? Math.max(6, Math.round((count / maxCount) * 100)) : 0;

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelectOpt(opt.id)}
              className="group flex w-full items-center gap-3 text-left"
              aria-label={`Select -${opt.label}: ${Number.isFinite(count) ? `${count} instructions` : 'updating'}`}
            >
              <span
                className={`w-10 shrink-0 font-mono text-xs font-medium ${
                  isSelected ? 'text-[#0F2B21]' : 'text-[#55635A]'
                }`}
              >
                -{opt.label}
              </span>

              <div className="h-6 flex-1 overflow-hidden rounded-[6px] border hairline-cream bg-[#F1EDE0]">
                {Number.isFinite(count) ? (
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                    className={`h-full transition-colors ${
                      isSelected
                        ? 'bg-[#CDF25A]'
                        : 'bg-[#0F2B21] group-hover:bg-[#1A4234]'
                    }`}
                  />
                ) : (
                  <div className="h-full w-1/3 animate-pulse bg-[#E6E0CE]" />
                )}
              </div>

              <span className="w-24 shrink-0 text-right font-mono text-xs text-[#111A14]">
                {Number.isFinite(count) ? `${count} instr` : 'Updating...'}
              </span>
            </button>
          );
        })}
      </div>

      {hasSizeForSpeedTradeoff && (
        <p className="mt-3 border-t hairline-cream pt-2.5 font-sans text-sm text-[#55635A]">
          More instructions here is normal: GCC traded size for speed.
        </p>
      )}
    </section>
  );
}
