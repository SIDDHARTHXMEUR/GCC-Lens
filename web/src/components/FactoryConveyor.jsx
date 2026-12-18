import { useMemo } from 'react';
import { motion } from 'framer-motion';

const STATIONS = [
  { id: 'source', plain: 'Your code', tech: 'Source', apiField: null },
  { id: 'preprocessed', plain: 'Macros & headers', tech: 'Preprocess', apiField: 'preprocessed' },
  { id: 'gimple', plain: 'Simplified steps', tech: 'GIMPLE', apiField: 'gimple' },
  { id: 'rtl', plain: 'Hardware registers', tech: 'RTL', apiField: 'rtl' },
  { id: 'assembly', plain: 'CPU instructions', tech: 'Assembly', apiField: 'assembly' },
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
  const srcFirst = firstMeaningfulLine(code) || 'int main() ...';
  if (stationId === 'source') {
    return { before: 'Human code', after: srcFirst.slice(0, 46) };
  }
  if (compileResult && !compileResult.ok) {
    return { before: srcFirst.slice(0, 32), after: 'Compile error — check editor line', isError: true };
  }
  if (!compileResult?.ok) {
    return { before: srcFirst.slice(0, 32), after: 'Waiting for GCC...', isError: false };
  }
  switch (stationId) {
    case 'preprocessed': {
      const hasDefine = /#\s*define\b/.test(code);
      return {
        before: hasDefine ? '#define macro' : 'Clean # lines',
        after: hasDefine ? 'Replaced nicknames with values' : (firstMeaningfulLine(compileResult.preprocessed) || 'Ready for GCC').slice(0, 44)
      };
    }
    case 'gimple': {
      const line = firstMeaningfulLine(compileResult.gimpleClean || compileResult.gimple);
      return { before: 'Nested math', after: (line || 'One tiny step per line').slice(0, 44) };
    }
    case 'rtl': {
      const line = firstMeaningfulLine(compileResult.rtlClean || compileResult.rtl);
      return { before: 'Abstract vars', after: (line || 'Assigned to CPU registers').slice(0, 44) };
    }
    case 'assembly': {
      const line = firstMeaningfulLine(compileResult.assemblyClean || compileResult.assembly);
      return {
        before: 'Register plan',
        after: `${compileResult.stats?.asmInstructions ?? 0} instructions (${(line || 'mov ...').slice(0, 26)})`
      };
    }
    case 'disassembly': {
      return {
        before: 'Text words',
        after: `${compileResult.stats?.textBytes ?? compileResult.stats?.objectBytes ?? 0} bytes of machine code`
      };
    }
    default:
      return { before: '', after: '' };
  }
}

export function FactoryConveyor({
  activeStageId,
  onSelectStage,
  code,
  compileResult
}) {
  const activeIdx = Math.max(
    0,
    STATIONS.findIndex((s) => s.id === activeStageId)
  );

  const snippet = useMemo(
    () => buildSnippetForStation(STATIONS[activeIdx].id, code, compileResult),
    [activeIdx, code, compileResult]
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
          Station {activeIdx + 1} / 6 · {STATIONS[activeIdx].tech}
        </span>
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
                <div
                  className={`relative z-10 mt-1 font-mono text-[11px] ${
                    isCurrent ? 'text-[#F1EDE0]/75' : 'text-[#55635A]'
                  }`}
                >
                  {station.tech}
                </div>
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
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-[#111A14]">
          <span className="text-[#55635A]">In</span>
          <span className="border-b border-[#CFCABA] px-1 text-[#111A14]">{snippet.before}</span>
          <span aria-hidden="true" className="text-[#55635A]">-&gt;</span>
          <span className="text-[#55635A]">Out</span>
          <span
            className={`rounded-[6px] px-2 py-0.5 ${
              snippet.isError
                ? 'bg-[#C9573B] text-[#F1EDE0]'
                : 'bg-[#0F2B21] text-[#CDF25A]'
            }`}
          >
            {snippet.after}
          </span>
        </div>
        <span className="font-sans text-xs text-[#55635A]">
          Click any stage to inspect its output
        </span>
      </motion.div>
    </section>
  );
}
