import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';

const STATIONS = [
  { id: 'source', plain: 'Your recipe', tech: 'Source', apiField: null },
  { id: 'preprocessed', plain: 'Tidy & expand', tech: 'Preprocess', apiField: 'preprocessed' },
  { id: 'gimple', plain: 'Tiny steps', tech: 'Simplified steps', apiField: 'gimple' },
  { id: 'rtl', plain: 'Storage slots', tech: 'Register plan', apiField: 'rtl' },
  { id: 'assembly', plain: 'CPU words', tech: 'Assembly', apiField: 'assembly' },
  { id: 'disassembly', plain: 'Machine bytes', tech: 'Object', apiField: 'disassembly' }
];

function firstMeaningfulLine(text) {
  if (!text) return '';
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('# 1') && !l.startsWith(';;') && l !== '{' && l !== '}');
  return lines[0] || '';
}

function buildSnippetForStation(stationId, code, compileResult) {
  const nonEmptyCount = (code || '').split('\n').filter((l) => l.trim()).length;
  if (stationId === 'source') {
    return {
      give: `${nonEmptyCount} lines of code`,
      back: 'Saved ready to compile'
    };
  }
  if (compileResult && !compileResult.ok) {
    return {
      give: `${nonEmptyCount} lines of code`,
      back: 'Compile mistake — see line highlighted in editor',
      isError: true
    };
  }
  if (!compileResult?.ok) {
    return { give: `${nonEmptyCount} lines of code`, back: 'Waiting for GCC...', isError: false };
  }
  switch (stationId) {
    case 'preprocessed': {
      const hasDefine = /#\s*define\b/.test(code);
      return {
        give: hasDefine ? 'Nicknames (#define) and #include lines' : 'Source lines with # checks',
        back: hasDefine ? 'Macros replaced with their real numbers' : 'Headers resolved cleanly'
      };
    }
    case 'gimple': {
      const line = firstMeaningfulLine(compileResult.gimpleClean || compileResult.gimple);
      return {
        give: 'Full C lines (loops and multi-part math)',
        back: line ? `One tiny step per line (starts with "${line.slice(0, 26)}")` : 'Split into one tiny step per line'
      };
    }
    case 'rtl': {
      return {
        give: 'Tiny variable steps',
        back: 'Assigned into CPU register storage slots'
      };
    }
    case 'assembly': {
      return {
        give: 'CPU storage-slot plan',
        back: `${compileResult.stats?.asmInstructions ?? 0} real processor instructions`
      };
    }
    case 'disassembly': {
      return {
        give: `${compileResult.stats?.asmInstructions ?? 0} text instructions`,
        back: `${compileResult.stats?.textBytes ?? compileResult.stats?.objectBytes ?? 0} bytes of machine code`
      };
    }
    default:
      return { give: '', back: '' };
  }
}

export function FactoryConveyor({
  activeStageId,
  onSelectStage,
  code,
  compileResult,
  beginnerMode = true,
  compiling = false,
  tourStep = -1
}) {
  const activeIdx = Math.max(
    0,
    STATIONS.findIndex((s) => s.id === activeStageId)
  );
  const [beltIdx, setBeltIdx] = useState(activeIdx);

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (!compiling || prefersReduced) {
      setBeltIdx(tourStep >= 0 ? Math.min(STATIONS.length - 1, tourStep) : activeIdx);
      return undefined;
    }
    setBeltIdx(0);
    const id = setInterval(() => {
      setBeltIdx((prev) => (prev + 1) % STATIONS.length);
    }, 220);
    return () => clearInterval(id);
  }, [compiling, prefersReduced, activeIdx, tourStep]);

  const cardIdx = compiling && !prefersReduced ? beltIdx : activeIdx;
  const snippet = useMemo(
    () => buildSnippetForStation(STATIONS[cardIdx].id, code, compileResult),
    [cardIdx, code, compileResult]
  );

  return (
    <section
      aria-label="Compiler factory conveyor"
      className="tile-cream px-6 py-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="mono-label text-[#55635A]">
          Pipeline · 6 Stages
        </span>
        <span className="font-mono text-[11px] tracking-wider uppercase text-[#55635A]">
          Station {cardIdx + 1} / 6 · {beginnerMode ? STATIONS[cardIdx].plain : STATIONS[cardIdx].tech}
        </span>
      </div>

      {/* Moving Code Card Rail (3b) */}
      <div className="mt-3 hidden sm:block">
        <div className="relative h-8 rounded-[8px] border border-[#CFCABA] bg-[#F1EDE0] px-2">
          <div className="grid h-full grid-cols-6 items-center">
            {STATIONS.map((s, idx) => (
              <div key={s.id} className="relative flex h-full items-center justify-center">
                {idx === cardIdx && (
                  <motion.div
                    layoutId={prefersReduced ? undefined : 'factory-code-card'}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#0F2B21] bg-[#0F2B21] px-2.5 py-0.5 font-mono text-[10.5px] text-[#CDF25A]"
                  >
                    <span>Code card</span>
                    <span className="text-[#F1EDE0]/75">· 0{idx + 1}</span>
                  </motion.div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Unified hairline 6-station strip — sliding highlight sits on z-0 layer strictly below z-10 text */}
      <div className="relative mt-3.5 overflow-hidden rounded-[12px] border border-[#CFCABA]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"
        >
          {STATIONS.map((station, idx) => {
            const isCurrent = idx === activeIdx;
            return (
              <div key={station.id} className="relative">
                {isCurrent && (
                  <motion.div
                    layoutId="factory-active"
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 border-t-2 border-t-[#CDF25A] bg-[#0F2B21]"
                  />
                )}
              </div>
            );
          })}
        </div>

        <div className="relative z-10 grid grid-cols-2 divide-y divide-[#CFCABA] sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
          {STATIONS.map((station, idx) => {
            const isCurrent = idx === activeIdx;
            const passed = idx <= activeIdx;
            const hasFreshOutput =
              station.apiField === null
                ? Boolean(code?.trim())
                : Boolean(compileResult?.ok && compileResult[station.apiField]);
            return (
              <button
                key={station.id}
                type="button"
                onClick={() => onSelectStage(station.id)}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={`Stage ${idx + 1}: ${station.plain} (${station.tech})`}
                className={`relative flex flex-col justify-between px-4 py-3.5 text-left transition-colors ${
                  isCurrent
                    ? 'bg-transparent text-[#F1EDE0]'
                    : passed
                      ? 'bg-[#DDE3D0]/55 text-[#111A14] hover:bg-[#DDE3D0]/85'
                      : 'bg-[#F7F4EA] text-[#55635A] hover:bg-[#F1EDE0]'
                }`}
              >
                <div className="relative z-10 flex items-center justify-between">
                  <span
                    className={`font-mono text-[11px] ${
                      isCurrent ? 'text-[#CDF25A]' : 'text-[#55635A]'
                    }`}
                  >
                    {`0${idx + 1}`}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {hasFreshOutput && !isCurrent && (
                      <span
                        title="Fresh compiler output ready"
                        className="h-1.5 w-1.5 rounded-full bg-[#C9573B]"
                      />
                    )}
                    {isCurrent && (
                      <span className="h-2 w-2 rounded-full bg-[#CDF25A]" />
                    )}
                  </div>
                </div>
                <div className="relative z-10 mt-2 font-serif text-[19px] leading-tight tracking-tight">
                  {station.plain}
                </div>
                {!beginnerMode && (
                  <div
                    className={`relative z-10 mt-1 font-mono text-[11px] ${
                      isCurrent ? 'text-[#F1EDE0]/75' : 'text-[#55635A]'
                    }`}
                  >
                    {station.tech}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Quiet transformation line */}
      <motion.div
        key={STATIONS[activeIdx].id}
        initial={{ opacity: 0.5, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className="mt-3.5 flex flex-wrap items-center justify-between gap-3 pt-0.5"
      >
        <div className="flex flex-wrap items-center gap-2 font-sans text-sm text-[#111A14]">
          <span className="mono-label text-[#55635A]">You give GCC:</span>
          <span className="border-b border-[#CFCABA] px-1 text-[#111A14]">{snippet.give}</span>
          <span aria-hidden="true" className="font-mono text-[#55635A]">-&gt;</span>
          <span className="mono-label text-[#55635A]">GCC gives back:</span>
          <span
            className={`rounded-[6px] px-2.5 py-0.5 font-mono text-xs ${
              snippet.isError
                ? 'bg-[#C9573B] text-[#F1EDE0]'
                : 'bg-[#0F2B21] text-[#CDF25A]'
            }`}
          >
            {snippet.back}
          </span>
        </div>
        <span className="font-sans text-xs text-[#55635A]">
          Click any stage to inspect its output
        </span>
      </motion.div>
    </section>
  );
}
