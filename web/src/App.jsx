import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { EXAMPLES } from './data/examples';
import { OPT_LEVELS, STAGES } from './data/stages';
import { compileSource, parseGccErrorLocation } from './lib/api';
import { CodeEditorTile } from './components/CodeEditorTile';
import { StageOutputTile } from './components/StageOutputTile';
import { CompareTab } from './components/CompareTab';
import { GraphTab } from './components/GraphTab';
import { PassesTab } from './components/PassesTab';
import { CountUpNumber } from './components/CountUpNumber';

const LOWER_TABS = [
  { id: 'stages', label: 'Stages' },
  { id: 'graph', label: 'Graph' },
  { id: 'compare', label: 'Compare' },
  { id: 'passes', label: 'Passes' }
];

const tileTransition = { duration: 0.3, ease: [0.22, 1, 0.36, 1] };

function formatDelta(current, baseline, unit = '') {
  if (!Number.isFinite(current) || !Number.isFinite(baseline)) return null;
  const diff = current - baseline;
  if (diff === 0) return `0${unit} vs O0`;
  return `${diff > 0 ? '+' : ''}${diff}${unit} vs O0`;
}

export default function App() {
  const [selectedExampleId, setSelectedExampleId] = useState(EXAMPLES[0].id);
  const [code, setCode] = useState(EXAMPLES[0].code);
  const [lang, setLang] = useState(EXAMPLES[0].lang);
  const [optLevel, setOptLevel] = useState('O0');
  const [activeStageId, setActiveStageId] = useState('assembly');
  const [activeTab, setActiveTab] = useState('stages');
  const [howItWorksOpen, setHowItWorksOpen] = useState(false);

  const [compileResult, setCompileResult] = useState(null);
  const [o0BaselineStats, setO0BaselineStats] = useState(null);
  const [compiling, setCompiling] = useState(false);
  const [networkError, setNetworkError] = useState('');
  const [sweepStep, setSweepStep] = useState(-1);

  const activeExample = useMemo(
    () => EXAMPLES.find((ex) => ex.id === selectedExampleId) || null,
    [selectedExampleId]
  );

  const activeStage = useMemo(
    () => STAGES.find((s) => s.id === activeStageId) || STAGES[4],
    [activeStageId]
  );

  const errorText = useMemo(() => {
    if (networkError) return networkError;
    if (compileResult && !compileResult.ok) return compileResult.errors || 'Compilation failed.';
    return '';
  }, [networkError, compileResult]);

  const errorLocation = useMemo(
    () => (compileResult && !compileResult.ok ? parseGccErrorLocation(compileResult.errors) : null),
    [compileResult]
  );

  // Thin lime sweep across the 6 pipeline stages while compiling
  useEffect(() => {
    if (!compiling) {
      setSweepStep(-1);
      return undefined;
    }
    setSweepStep(0);
    const id = setInterval(() => {
      setSweepStep((prev) => (prev + 1) % STAGES.length);
    }, 180);
    return () => clearInterval(id);
  }, [compiling]);

  const runCompile = useCallback(async (targetCode, targetLang, targetOpt) => {
    if (!targetCode.trim()) return;
    setCompiling(true);
    setNetworkError('');
    try {
      const data = await compileSource({
        code: targetCode,
        lang: targetLang,
        optLevel: targetOpt
      });
      setCompileResult(data);
      if (data.ok && targetOpt === 'O0') {
        setO0BaselineStats(data.stats);
      } else if (data.ok && targetOpt !== 'O0') {
        // Also fetch O0 baseline quietly in background if not cached for delta display
        compileSource({ code: targetCode, lang: targetLang, optLevel: 'O0' })
          .then((base) => {
            if (base.ok) setO0BaselineStats(base.stats);
          })
          .catch(() => {});
      }
    } catch (err) {
      setNetworkError(err?.message || 'Unable to reach compiler API.');
    } finally {
      setCompiling(false);
    }
  }, []);

  const hasMountedRef = useRef(false);

  // Debounced auto-compile when optimization level changes (after first compile or anytime)
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return undefined;
    }
    const timer = setTimeout(() => {
      runCompile(code, lang, optLevel);
    }, 400);
    return () => clearTimeout(timer);
    // Intentionally trigger on optLevel changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optLevel]);

  function handleSelectExample(id) {
    const found = EXAMPLES.find((ex) => ex.id === id);
    if (!found) return;
    setSelectedExampleId(found.id);
    setCode(found.code);
    setLang(found.lang);
    setO0BaselineStats(null);
    runCompile(found.code, found.lang, optLevel);
  }

  function handleCompileClick() {
    setO0BaselineStats(null);
    runCompile(code, lang, optLevel);
  }

  const asmCount = compileResult?.ok ? compileResult.stats?.asmInstructions ?? 0 : 0;
  const objBytes = compileResult?.ok ? compileResult.stats?.objectBytes ?? 0 : 0;
  const asmDelta =
    compileResult?.ok && o0BaselineStats && optLevel !== 'O0'
      ? formatDelta(asmCount, o0BaselineStats.asmInstructions)
      : null;
  const bytesDelta =
    compileResult?.ok && o0BaselineStats && optLevel !== 'O0'
      ? formatDelta(objBytes, o0BaselineStats.objectBytes, ' B')
      : null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#EFEBDD] text-[#111A14]">
        <div className="mx-auto max-w-[1440px] space-y-4 px-4 py-4 sm:px-6 lg:px-8">
          {/* 1. HEADER TILE ROW */}
          <motion.header
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={tileTransition}
            className="tile-cream flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
          >
            <div className="flex items-baseline gap-3">
              <span className="font-serif text-2xl tracking-tight text-[#111A14]">
                GCC Lens
              </span>
              <span className="tag-chip border hairline-cream text-[#5E6A60]">
                (v1)
              </span>
              <span className="font-mono text-xs text-[#5E6A60] hidden md:inline">
                + Real GCC Pipeline Viewer
              </span>
            </div>

            <nav aria-label="Compiler controls" className="flex flex-wrap items-center gap-2.5">
              <label className="flex items-center gap-2">
                <span className="mono-label text-[#5E6A60]">Examples</span>
                <select
                  aria-label="Choose example program"
                  value={selectedExampleId}
                  onChange={(e) => handleSelectExample(e.target.value)}
                  className="rounded-[10px] border hairline-cream bg-[#EFEBDD] px-3 py-2 font-sans text-sm text-[#111A14]"
                >
                  {EXAMPLES.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title}
                    </option>
                  ))}
                </select>
              </label>

              {/* C / C++ Toggle */}
              <div
                role="group"
                aria-label="Source language"
                className="inline-flex rounded-[10px] border hairline-cream bg-[#EFEBDD] p-0.5"
              >
                {['c', 'cpp'].map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={lang === item}
                    onClick={() => setLang(item)}
                    className={`rounded-[8px] px-3 py-1.5 font-mono text-xs uppercase transition-colors ${
                      lang === item
                        ? 'bg-[#14301F] text-[#C6F24E]'
                        : 'text-[#5E6A60] hover:text-[#111A14]'
                    }`}
                  >
                    {item === 'cpp' ? 'C++' : 'C'}
                  </button>
                ))}
              </div>

              {/* Primary Compile Button */}
              <button
                type="button"
                onClick={handleCompileClick}
                disabled={compiling}
                aria-label="Compile code with GCC"
                className="group inline-flex items-center gap-2 rounded-[10px] bg-[#14301F] px-4 py-2 font-sans text-sm font-medium text-[#EFEBDD] transition-colors hover:bg-[#C6F24E] hover:text-[#111A14] disabled:opacity-60"
              >
                <span>{compiling ? 'Compiling...' : 'Compile'}</span>
                <span
                  aria-hidden="true"
                  className="font-mono text-[#C6F24E] transition-colors group-hover:text-[#111A14]"
                >
                  -&gt;
                </span>
              </button>
            </nav>
          </motion.header>

          {/* 2. COMPACT HERO TILES */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Main Editorial Headline Tile */}
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...tileTransition, delay: 0.04 }}
              className="tile-cream flex flex-col justify-between px-6 py-5 lg:col-span-6"
            >
              <div className="flex items-center justify-between">
                <span className="mono-label text-[#5E6A60]">(Compiler Observatory)</span>
                <span className="font-mono text-xs text-[#5E6A60]" aria-hidden="true">
                  +
                </span>
              </div>
              <div className="mt-3">
                <h1 className="font-serif text-4xl tracking-tight text-[#111A14] sm:text-[42px] sm:leading-[1.05]">
                  See what the compiler sees.
                </h1>
                <p className="mt-2 font-sans text-sm text-[#5E6A60] sm:text-base">
                  Paste C or C++. Watch GCC turn it into machine code, one stage at a time.
                </p>
              </div>
              {activeExample && (
                <p className="mt-3 border-t hairline-cream pt-2.5 font-mono text-xs text-[#5E6A60]">
                  <span className="text-[#111A14]">What to look for:</span> {activeExample.lookFor}
                </p>
              )}
            </motion.section>

            {/* Huge Italic Lime Stage Numeral Tile */}
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...tileTransition, delay: 0.08 }}
              aria-label="Active stage indicator"
              className="tile-forest flex flex-col justify-between px-6 py-5 lg:col-span-2"
            >
              <span className="mono-label text-[#EFEBDD]/65">(Stage)</span>
              <div className="my-2 font-serif text-6xl italic leading-none tracking-tight text-[#C6F24E]">
                ({activeStage.num})
              </div>
              <div className="font-sans text-sm text-[#EFEBDD]">{activeStage.title}</div>
            </motion.section>

            {/* Expandable How It Works Tile */}
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...tileTransition, delay: 0.12 }}
              className="tile-cream flex flex-col justify-between px-6 py-5 lg:col-span-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="mono-label text-[#5E6A60]">(Guide) Plain English</span>
                  <h2 className="mt-1 font-serif text-2xl text-[#111A14]">How it works</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setHowItWorksOpen((v) => !v)}
                  aria-expanded={howItWorksOpen}
                  className="rounded-[10px] border hairline-cream px-3 py-1.5 font-mono text-xs text-[#111A14] hover:bg-[#EFEBDD]"
                >
                  {howItWorksOpen ? 'Collapse' : 'Expand'}
                </button>
              </div>

              <p className="mt-2 font-sans text-sm text-[#5E6A60]">
                GCC transforms human code through six real stages. Pick an optimization level (O0–Os) to see passes eliminate dead code, inline functions, and simplify loops.
              </p>

              <AnimatePresence initial={false}>
                {howItWorksOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.25, ease: 'easeOut' }}
                    className="overflow-hidden"
                  >
                    <div className="mt-3 space-y-2 border-t hairline-cream pt-3 font-sans text-xs leading-relaxed text-[#5E6A60]">
                      <p>
                        <strong className="text-[#111A14]">Stages:</strong> Source becomes Preprocessed text, then simplified GIMPLE statements, hardware-like RTL registers, Assembly instructions, and finally Object machine bytes.
                      </p>
                      <p>
                        <strong className="text-[#111A14]">Optimization &amp; Passes:</strong> O0 keeps every line literal; O1–O3 and Os run dozens of small tree &ldquo;passes&rdquo; (shown in the Passes tab) to make code faster or smaller.
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.section>
          </div>

          {/* 3. WORKSPACE TILES (Editor + Pipeline Index) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <CodeEditorTile
                code={code}
                lang={lang}
                onChange={(val) => {
                  setCode(val);
                  setSelectedExampleId('');
                }}
                onCompile={handleCompileClick}
                errorLocation={errorLocation}
                compiling={compiling}
              />
            </div>

            {/* Pipeline Index Tile */}
            <aside
              aria-label="Compiler pipeline stages"
              className="tile-cream flex flex-col justify-between p-5 lg:col-span-5"
            >
              <div>
                <div className="flex items-center justify-between border-b hairline-cream pb-3">
                  <span className="mono-label text-[#5E6A60]">(Pipeline Index)</span>
                  <span className="mono-label text-[#5E6A60]">
                    {compiling ? 'Tracing...' : compileResult?.ok ? 'Ready' : 'Idle'}
                  </span>
                </div>

                <ul className="mt-3 space-y-1.5">
                  {STAGES.map((stage, idx) => {
                    const isActive = stage.id === activeStageId;
                    const hasFreshOutput =
                      stage.id === 'source'
                        ? code.trim().length > 0
                        : Boolean(compileResult?.ok && compileResult[stage.apiField]);
                    const isSwept = compiling && sweepStep === idx;

                    return (
                      <li key={stage.id} className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveStageId(stage.id);
                            setActiveTab('stages');
                          }}
                          className={`flex w-full items-center justify-between rounded-[10px] border px-3.5 py-2.5 text-left transition-colors ${
                            isActive
                              ? 'border-[#14301F] bg-[#C6F24E] text-[#111A14]'
                              : 'border-transparent hover:border-[#CFCABA] hover:bg-[#EFEBDD]/80'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className={`font-mono text-xs ${
                                isActive ? 'text-[#111A14]/80' : 'text-[#5E6A60]'
                              }`}
                            >
                              ({stage.num})
                            </span>
                            <span className="font-serif text-xl leading-none text-[#111A14]">
                              {stage.title}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {hasFreshOutput && (
                              <span
                                title="Fresh output available"
                                className="inline-block h-2 w-2 rounded-full bg-[#F0552D]"
                              />
                            )}
                            <span
                              className={`mono-label ${
                                isActive ? 'text-[#111A14]/80' : 'text-[#5E6A60]'
                              }`}
                            >
                              {isActive ? 'Viewing' : 'Inspect'}
                            </span>
                          </div>
                        </button>

                        {isSwept && (
                          <div className="absolute bottom-0 left-2 right-2 h-[2px] bg-[#C6F24E]" />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {!compileResult && !compiling && (
                <p className="mt-3 border-t hairline-cream pt-3 font-mono text-xs text-[#5E6A60]">
                  Prompt: click Compile (or press Ctrl+Enter) to run real GCC on the current code.
                </p>
              )}
            </aside>
          </div>

          {/* 4. OPTIMIZATION CONTROL + STATS TILES */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Optimization Level Segmented Row */}
            <section
              aria-label="Optimization level selector"
              className="tile-cream flex flex-col justify-between px-5 py-4 lg:col-span-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="mono-label text-[#5E6A60]">(Optimization) GCC Flag</span>
                <span className="font-sans text-xs text-[#5E6A60]">
                  {OPT_LEVELS.find((o) => o.id === optLevel)?.summary}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="GCC optimization level"
                className="mt-3 grid grid-cols-5 gap-1.5 rounded-[10px] border hairline-cream bg-[#EFEBDD] p-1"
              >
                {OPT_LEVELS.map((opt) => {
                  const selected = opt.id === optLevel;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setOptLevel(opt.id)}
                      className="relative rounded-[8px] py-2 font-mono text-sm font-medium transition-colors"
                    >
                      {selected && (
                        <motion.span
                          layoutId="opt-pill"
                          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                          className="absolute inset-0 rounded-[8px] bg-[#C6F24E]"
                        />
                      )}
                      <span
                        className={`relative z-10 ${
                          selected ? 'text-[#111A14]' : 'text-[#5E6A60] hover:text-[#111A14]'
                        }`}
                      >
                        -{opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Deep Green Stats Tile */}
            <section
              aria-label="Compilation statistics"
              className="tile-forest grid grid-cols-2 divide-x hairline-forest lg:col-span-5"
            >
              <div className="flex flex-col justify-between px-5 py-4">
                <span className="mono-label text-[#EFEBDD]/65">(Asm) Instructions</span>
                <div className="my-1 font-serif text-4xl italic text-[#C6F24E]">
                  <CountUpNumber value={asmCount} />
                </div>
                <span className="font-mono text-xs text-[#EFEBDD]/70">
                  {asmDelta || `at -${optLevel}`}
                </span>
              </div>

              <div className="flex flex-col justify-between px-5 py-4">
                <span className="mono-label text-[#EFEBDD]/65">(Obj) File Size</span>
                <div className="my-1 font-serif text-4xl italic text-[#C6F24E]">
                  <CountUpNumber value={objBytes} />
                  <span className="ml-1 text-xl not-italic text-[#EFEBDD]/80">B</span>
                </div>
                <span className="font-mono text-xs text-[#EFEBDD]/70">
                  {bytesDelta || `at -${optLevel}`}
                </span>
              </div>
            </section>
          </div>

          {/* 5. LOWER AREA TABS (Tag Chips) */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div role="tablist" aria-label="Inspector views" className="flex flex-wrap items-center gap-2">
              {LOWER_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`tag-chip border transition-colors ${
                      selected
                        ? 'border-[#14301F] bg-[#14301F] text-[#C6F24E]'
                        : 'border-[#CFCABA] bg-[#F6F3E8] text-[#111A14] hover:bg-[#EFEBDD]'
                    }`}
                  >
                    ({tab.label})
                  </button>
                );
              })}
            </div>

            {compiling && (
              <span className="mono-label flex items-center gap-2 text-[#5E6A60]">
                <span className="inline-block h-2 w-2 rounded-full bg-[#F0552D]" aria-hidden="true" />
                Waking the compiler...
              </span>
            )}
          </div>

          {/* Active Lower Tab Content */}
          <main>
            {activeTab === 'stages' && (
              <StageOutputTile
                stage={activeStage}
                code={code}
                compileResult={compileResult}
                loading={compiling}
                errorText={errorText}
              />
            )}

            {activeTab === 'graph' && (
              <GraphTab
                code={code}
                lang={lang}
                optLevel={optLevel}
                compileResult={compileResult}
                loading={compiling}
              />
            )}

            {activeTab === 'compare' && (
              <CompareTab
                code={code}
                lang={lang}
                currentOpt={optLevel}
                currentResult={compileResult}
              />
            )}

            {activeTab === 'passes' && (
              <PassesTab
                passes={compileResult?.ok ? compileResult.passes : []}
                loading={compiling}
              />
            )}
          </main>

          {/* FOOTER TILE */}
          <footer className="tile-cream flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
            <span className="font-mono text-xs text-[#5E6A60]">
              Built with real GCC.
            </span>
            <a
              href="https://github.com/SIDDHARTHXMEUR/GCC-Lens"
              target="_blank"
              rel="noreferrer"
              className="font-mono text-xs text-[#111A14] underline decoration-[#CFCABA] underline-offset-4 hover:decoration-[#14301F]"
            >
              github.com/SIDDHARTHXMEUR/GCC-Lens
            </a>
          </footer>
        </div>
      </div>
    </MotionConfig>
  );
}
