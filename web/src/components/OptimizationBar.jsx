import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { COPY } from '../copy';
import { OPT_LEVELS } from '../data/stages';
import { compileSummary } from '../lib/api';
import { TOKENS } from '../styles/tokens';
import { CountUpNumber } from './CountUpNumber';

function formatDeltaShort(current, baseline) {
  if (!Number.isFinite(current) || !Number.isFinite(baseline)) return null;
  const diff = current - baseline;
  if (diff === 0) return null;
  return diff < 0 ? `\u2212${Math.abs(diff)}` : `+${diff}`;
}

export function OptimizationBar({
  code,
  lang,
  optLevel,
  compileResult,
  compiling = false,
  hasStatsForScope = false,
  statsAreFromPrevOpt = false,
  shownOpt = 'O0',
  textBytes = 0,
  scrolledAway = false,
  onSelectOpt,
  onCompile,
  onJumpToResults,
  onSummaryLoaded
}) {
  const [countsState, setCountsState] = useState({ scope: '', map: {} });
  const [sizeInfoOpen, setSizeInfoOpen] = useState(false);
  const currentScope = `${lang}:${code}`;
  const loadedScopeRef = useRef('');
  const onSummaryLoadedRef = useRef(onSummaryLoaded);
  onSummaryLoadedRef.current = onSummaryLoaded;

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

    if (loadedScopeRef.current === currentScope) {
      return undefined;
    }

    async function loadAllForScope() {
      try {
        const res = await compileSummary({ code, lang });
        if (cancelled || !res?.ok || !res.counts) return;
        loadedScopeRef.current = currentScope;
        onSummaryLoadedRef.current?.(currentScope, res.counts);
        setCountsState((prev) => {
          const baseMap = prev.scope === currentScope ? prev.map : {};
          return {
            scope: currentScope,
            map: { ...baseMap, ...res.counts }
          };
        });
      } catch {
        // Ignore transient summary errors; active level remains populated
      }
    }

    const timer = setTimeout(loadAllForScope, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [code, lang, optLevel, compileResult, currentScope]);

  const activeCounts = countsState.scope === currentScope ? countsState.map : {};
  const o0BaselineCount = activeCounts.O0;
  const maxReference = Number.isFinite(o0BaselineCount)
    ? Math.max(1, o0BaselineCount, ...OPT_LEVELS.map((o) => activeCounts[o.id] || 0))
    : Math.max(1, ...OPT_LEVELS.map((o) => activeCounts[o.id] || 0));

  const hasMoreInstructionsHigher = useMemo(() => {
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

  const srSummary = OPT_LEVELS.map((o) =>
    Number.isFinite(activeCounts[o.id])
      ? `-${o.label}: ${activeCounts[o.id]} instructions`
      : `-${o.label}: pending`
  ).join('; ');

  return (
    <div className="sticky top-2 z-30 space-y-1.5">
      <div className="tile-paper relative flex min-h-[64px] flex-col justify-between gap-2 px-3 py-2 lg:flex-row lg:items-center lg:px-4">
        {compiling && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 bottom-0 h-[2px] overflow-hidden rounded-full"
          >
            <motion.div
              initial={{ x: '-45%' }}
              animate={{ x: '145%' }}
              transition={{ repeat: Infinity, duration: 1.15, ease: TOKENS.motion.ease }}
              className="h-full w-1/3 bg-[#CDF25A]"
            />
          </div>
        )}

        <p className="sr-only" aria-live="polite">
          {srSummary}
        </p>

        {/* Five optimization segments with proportional bars normalized to -O0 */}
        <div
          role="radiogroup"
          aria-label="Optimization level"
          className="no-scrollbar flex flex-1 snap-x snap-mandatory items-center gap-1 overflow-x-auto rounded-[10px] border hairline-cream bg-[#F1EDE0] p-1"
        >
          {OPT_LEVELS.map((opt) => {
            const selected = opt.id === optLevel;
            const count = activeCounts[opt.id];
            const hasCount = Number.isFinite(count);
            const delta = opt.id === 'O0' ? null : formatDeltaShort(count, o0BaselineCount);
            const barWidth = hasCount ? Math.max(8, Math.round((count / maxReference) * 100)) : 35;

            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`Optimization -${opt.label}${hasCount ? `, ${count} instructions` : ''}`}
                onClick={() => onSelectOpt(opt.id)}
                className="relative flex min-h-[44px] min-w-[92px] flex-1 snap-start flex-col justify-between rounded-[8px] px-2.5 py-1.5 text-left transition-colors hover:bg-[#E7ECDD]/60"
              >
                {selected && (
                  <motion.span
                    layoutId="opt-active-pill"
                    transition={{ duration: TOKENS.motion.medium, ease: TOKENS.motion.ease }}
                    className="pointer-events-none absolute inset-0 z-0 rounded-[8px] border-b-2 border-b-[#CDF25A] bg-[#0F2B21]"
                  />
                )}

                <div className="relative z-10 flex w-full items-baseline justify-between gap-1.5">
                  <span
                    className={`font-mono text-label font-medium ${
                      selected ? 'text-[#EFEBDD]' : 'text-[#4A5A50]'
                    }`}
                  >
                    -{opt.label}
                  </span>

                  <span
                    className={`numeral-tabular-mono font-mono text-label ${
                      selected ? 'text-[#CDF25A]' : 'text-[#111A14]'
                    }`}
                  >
                    {hasCount ? (
                      <>
                        <span>{count}</span>
                        {delta && (
                          <span
                            className={`ml-1 ${
                              selected ? 'text-[#EFEBDD]/80' : 'text-[#55635A]'
                            }`}
                          >
                            {delta}
                          </span>
                        )}
                      </>
                    ) : (
                      <span
                        className={`inline-block h-3 w-7 animate-pulse rounded ${
                          selected ? 'bg-[#EFEBDD]/25' : 'bg-[#CFCABA]'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                </div>

                <div
                  className={`relative z-10 mt-1.5 h-[3px] w-full overflow-hidden rounded-full ${
                    selected ? 'bg-[#EFEBDD]/20' : 'bg-[#CFCABA]/65'
                  }`}
                >
                  {hasCount ? (
                    <motion.div
                      initial={false}
                      animate={{ width: `${barWidth}%` }}
                      transition={{ duration: TOKENS.motion.slow, ease: TOKENS.motion.ease }}
                      className={`h-full rounded-full ${
                        selected ? 'bg-[#CDF25A]' : 'bg-[#0F2B21]/65'
                      }`}
                    />
                  ) : (
                    <div
                      className={`h-full w-1/3 animate-pulse rounded-full ${
                        selected ? 'bg-[#EFEBDD]/45' : 'bg-[#55635A]/35'
                      }`}
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right cluster: program size chip + info tooltip + jump + Compile button */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <div
            className={`inline-flex items-center gap-1.5 rounded-[10px] border hairline-cream bg-[#F1EDE0] px-2.5 py-1.5 transition-opacity ${
              compiling || statsAreFromPrevOpt ? 'opacity-65' : 'opacity-100'
            }`}
            title={
              statsAreFromPrevOpt
                ? `Showing -${shownOpt} while updating to -${optLevel}`
                : COPY.optBar.sizeTooltip
            }
          >
            {hasStatsForScope ? (
              <span className="numeral-tabular-mono font-mono text-label text-[#111A14]">
                <CountUpNumber value={textBytes} />
                {'\u00A0'}B
              </span>
            ) : (
              <span
                className="inline-block h-3.5 w-10 animate-pulse rounded bg-[#CFCABA]"
                aria-label="Program size loading"
              />
            )}

            <div
              className="relative"
              onMouseEnter={() => setSizeInfoOpen(true)}
              onMouseLeave={() => setSizeInfoOpen(false)}
            >
              <button
                type="button"
                aria-label={COPY.optBar.sizeTooltip}
                onClick={() => setSizeInfoOpen((v) => !v)}
                onFocus={() => setSizeInfoOpen(true)}
                onBlur={() => setSizeInfoOpen(false)}
                className="flex h-5 w-5 items-center justify-center rounded-full border hairline-cream bg-[#F7F4EA] font-mono text-label text-[#4A5A50] hover:text-[#111A14]"
              >
                i
              </button>
              {sizeInfoOpen && (
                <div
                  role="tooltip"
                  className="absolute right-0 top-full z-40 mt-2 w-56 rounded-[10px] border border-[#CFCABA] bg-[#0F2B21] p-3 font-sans text-label text-[#EFEBDD]"
                >
                  {COPY.optBar.sizeTooltip}
                </div>
              )}
            </div>
          </div>

          {scrolledAway && (
            <button
              type="button"
              onClick={onJumpToResults}
              className="h-9 rounded-[10px] border border-[#0F2B21] bg-[#E7ECDD] px-3 font-sans text-small font-medium text-[#111A14] hover:bg-[#CDF25A]"
            >
              Jump to results
            </button>
          )}

          <button
            type="button"
            onClick={onCompile}
            disabled={compiling}
            aria-label="Compile code with GCC"
            className="group inline-flex h-9 items-center gap-2 rounded-[10px] bg-[#0F2B21] px-4 font-sans text-small font-medium text-[#EFEBDD] transition-colors hover:bg-[#CDF25A] hover:text-[#111A14] disabled:opacity-60"
          >
            <span>{compiling ? COPY.optBar.compiling : COPY.optBar.compile}</span>
            <span
              aria-hidden="true"
              className="font-mono text-[#CDF25A] transition-colors group-hover:text-[#111A14]"
            >
              →
            </span>
          </button>
        </div>
      </div>

      {hasMoreInstructionsHigher && (
        <p className="px-1 font-sans text-label text-[#55635A]">
          {COPY.optBar.moreInstrFootnote}
        </p>
      )}
    </div>
  );
}
