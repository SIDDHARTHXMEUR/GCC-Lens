import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { EXAMPLES } from './data/examples';
import { OPT_LEVELS, STAGES } from './data/stages';
import { compileSource, fetchHealth, parseGccErrorLocation } from './lib/api';
import { CodeEditorTile } from './components/CodeEditorTile';
import { StageOutputTile } from './components/StageOutputTile';
import { CompareTab } from './components/CompareTab';
import { GraphTab } from './components/GraphTab';
import { PassesTab } from './components/PassesTab';
import { CountUpNumber } from './components/CountUpNumber';
import { GlossaryModal, JargonText } from './components/JargonText';
import { TourPanel } from './components/TourPanel';

const LOWER_TABS = [
  { id: 'stages', label: 'Stages' },
  { id: 'graph', label: 'Flow map' },
  { id: 'compare', label: 'What changed?' },
  { id: 'passes', label: 'Optimizer step by step' }
];

const tileTransition = (index = 0) => ({
  duration: 0.3,
  delay: index * 0.04,
  ease: [0.22, 1, 0.36, 1]
});

function formatDelta(current, baseline, unit = '') {
  if (!Number.isFinite(current) || !Number.isFinite(baseline)) return null;
  const diff = current - baseline;
  if (diff === 0) return `0${unit} vs -O0`;
  return `${diff > 0 ? '+' : ''}${diff}${unit} vs -O0`;
}

export default function App() {
  const [selectedExampleId, setSelectedExampleId] = useState(EXAMPLES[0].id);
  const [code, setCode] = useState(EXAMPLES[0].code);
  const [lang, setLang] = useState(EXAMPLES[0].lang);
  const [optLevel, setOptLevel] = useState('O0');
  const [activeStageId, setActiveStageId] = useState('assembly');
  const [activeTab, setActiveTab] = useState('stages');
  const [beginnerMode, setBeginnerMode] = useState(true);
  const [howItWorksOpen, setHowItWorksOpen] = useState(true);
  const [glossaryOpen, setGlossaryOpen] = useState(false);

  // Guided 60-second tour state
  const [showWelcome, setShowWelcome] = useState(true);
  const [tourStep, setTourStep] = useState(-1);

  // Backend health & GCC version
  const [health, setHealth] = useState(null);

  const [compileResult, setCompileResult] = useState(null);
  const [o0BaselineStats, setO0BaselineStats] = useState(null);
  const [compiling, setCompiling] = useState(false);
  const [networkError, setNetworkError] = useState('');
  const [sweepStep, setSweepStep] = useState(-1);

  useEffect(() => {
    fetchHealth()
      .then((info) => setHealth(info))
      .catch(() => {});
  }, []);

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

  // Auto-compile the initial Loop sum example on first load so every tab is immediately populated
  const initialCompiledRef = useRef(false);
  useEffect(() => {
    if (!initialCompiledRef.current) {
      initialCompiledRef.current = true;
      runCompile(EXAMPLES[0].code, EXAMPLES[0].lang, 'O0');
    }
  }, [runCompile]);

  const hasMountedOptRef = useRef(false);
  useEffect(() => {
    if (!hasMountedOptRef.current) {
      hasMountedOptRef.current = true;
      return undefined;
    }
    const timer = setTimeout(() => {
      runCompile(code, lang, optLevel);
    }, 400);
    return () => clearTimeout(timer);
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

  function goToTourStep(stepIndex) {
    const clamped = Math.max(0, Math.min(STAGES.length - 1, stepIndex));
    setTourStep(clamped);
    setShowWelcome(false);
    setActiveTab('stages');
    setActiveStageId(STAGES[clamped].id);
  }

  const completedStagesCount = useMemo(() => {
    let count = 0;
    for (const s of STAGES) {
      if (s.id === 'source' && code.trim().length > 0) count += 1;
      else if (compileResult?.ok && compileResult[s.apiField]) count += 1;
    }
    return count;
  }, [code, compileResult]);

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

  const isOldGcc = health && health.gccMajor > 0 && health.gccMajor < 11;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F1EDE0] text-[#111A14]">
        <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
          {/* 1. HEADER TILE ROW */}
          <motion.header
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={tileTransition(0)}
            className="tile-cream flex flex-wrap items-center justify-between gap-4 px-6 py-4"
          >
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-serif text-3xl tracking-tight text-[#111A14]">
                GCC Lens
              </span>
              <span className="tag-chip border hairline-cream text-[#55635A]">
                (v1)
              </span>
              <span className="font-mono text-xs text-[#55635A] hidden xl:inline">
                + See how C &amp; C++ become machine code
              </span>
            </div>

            <nav aria-label="Compiler controls" className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => goToTourStep(0)}
                className="rounded-[10px] border border-[#0F2B21] bg-[#DDE3D0] px-3.5 py-2 font-sans text-sm font-medium text-[#111A14] transition-colors hover:bg-[#0F2B21] hover:text-[#F1EDE0]"
              >
                Take the 60-second tour
              </button>

              <button
                type="button"
                onClick={() => setGlossaryOpen(true)}
                className="rounded-[10px] border hairline-cream px-3 py-2 font-mono text-xs uppercase text-[#111A14] hover:bg-[#F1EDE0]"
              >
                Glossary
              </button>

              {/* Beginner / Detailed toggle */}
              <div
                role="group"
                aria-label="Explanation level"
                className="inline-flex rounded-[10px] border hairline-cream bg-[#F1EDE0] p-0.5"
              >
                {[
                  { id: true, label: 'Beginner' },
                  { id: false, label: 'Detailed' }
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    aria-pressed={beginnerMode === opt.id}
                    onClick={() => setBeginnerMode(opt.id)}
                    className={`rounded-[8px] px-2.5 py-1.5 font-mono text-xs transition-colors ${
                      beginnerMode === opt.id
                        ? 'bg-[#0F2B21] text-[#F1EDE0]'
                        : 'text-[#55635A] hover:text-[#111A14]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2">
                <span className="mono-label text-[#55635A] hidden sm:inline">Examples</span>
                <select
                  aria-label="Choose example program"
                  value={selectedExampleId}
                  onChange={(e) => handleSelectExample(e.target.value)}
                  className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-3 py-2 font-sans text-sm text-[#111A14]"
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
                className="inline-flex rounded-[10px] border hairline-cream bg-[#F1EDE0] p-0.5"
              >
                {['c', 'cpp'].map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={lang === item}
                    onClick={() => setLang(item)}
                    className={`rounded-[8px] px-3 py-1.5 font-mono text-xs uppercase transition-colors ${
                      lang === item
                        ? 'bg-[#0F2B21] text-[#F1EDE0]'
                        : 'text-[#55635A] hover:text-[#111A14]'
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
                className="group inline-flex items-center gap-2 rounded-[10px] bg-[#0F2B21] px-4 py-2 font-sans text-sm font-medium text-[#F1EDE0] transition-colors hover:bg-[#CDF25A] hover:text-[#111A14] disabled:opacity-60"
              >
                <span>{compiling ? 'Compiling...' : 'Compile'}</span>
                <span
                  aria-hidden="true"
                  className="font-mono text-[#CDF25A] transition-colors group-hover:text-[#111A14]"
                >
                  -&gt;
                </span>
              </button>
            </nav>
          </motion.header>

          {/* Old GCC Warning Banner if detected */}
          {isOldGcc && (
            <div className="tile-cream border-l-4 border-l-[#C9573B] px-6 py-3.5">
              <p className="font-sans text-base text-[#111A14]">
                <strong>Old GCC detected ({health.gccVersion}):</strong> some features may not work. GCC 12 or higher is recommended.
              </p>
            </div>
          )}

          {/* Welcome or Active 60-Second Tour */}
          <TourPanel
            tourStep={tourStep}
            onStartTour={() => goToTourStep(0)}
            onNext={() => goToTourStep(tourStep + 1)}
            onBack={() => goToTourStep(tourStep - 1)}
            onClose={() => setTourStep(-1)}
            showWelcome={showWelcome}
            onDismissWelcome={() => setShowWelcome(false)}
            code={code}
            compileResult={compileResult}
          />

          {/* 2. COMPACT HERO TILES */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={tileTransition(1)}
              className="tile-cream flex flex-col justify-between px-6 py-6 lg:col-span-6"
            >
              <div className="flex items-center justify-between">
                <span className="mono-label text-[#55635A]">(Compiler Observatory)</span>
                <span className="font-mono text-sm text-[#55635A]" aria-hidden="true">
                  +
                </span>
              </div>
              <div className="mt-4">
                <h1 className="font-serif text-4xl tracking-tight text-[#111A14] sm:text-5xl lg:text-[56px] lg:leading-[1.03]">
                  See what the compiler sees.
                </h1>
                <p className="mt-3 font-sans text-base leading-relaxed text-[#55635A]">
                  <JargonText text="Paste C or C++. Watch GCC turn your code into real CPU instructions, one plain-English stage at a time." />
                </p>
              </div>
              {activeExample && (
                <p className="mt-4 border-t hairline-cream pt-3 font-sans text-sm leading-relaxed text-[#55635A]">
                  <strong className="font-medium text-[#111A14]">What to look for:</strong>{' '}
                  {activeExample.lookFor}
                </p>
              )}
            </motion.section>

            {/* Huge Italic Lime Stage Numeral Tile */}
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={tileTransition(2)}
              aria-label="Active stage indicator"
              className="tile-pine flex flex-col justify-between px-6 py-6 lg:col-span-2"
            >
              <span className="mono-label text-[#F1EDE0]/70">(Now Viewing)</span>
              <div className="my-2 font-serif text-6xl italic leading-none tracking-tight text-[#CDF25A]">
                ({activeStage.num})
              </div>
              <div className="font-sans text-base text-[#F1EDE0]">{activeStage.title}</div>
            </motion.section>

            {/* Sage "How it works" Tile for Class 10 Students */}
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={tileTransition(3)}
              className="tile-sage flex flex-col justify-between px-6 py-6 lg:col-span-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="mono-label text-[#55635A]">(How It Works) 3 Short Steps</span>
                  <h2 className="mt-1 font-serif text-2xl text-[#111A14]">
                    From recipe to machine
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setHowItWorksOpen((v) => !v)}
                  aria-expanded={howItWorksOpen}
                  className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3 py-1.5 font-mono text-xs text-[#111A14] hover:bg-[#F1EDE0]"
                >
                  {howItWorksOpen ? 'Hide' : 'Show'}
                </button>
              </div>

              <AnimatePresence initial={false}>
                {howItWorksOpen && (
                  <motion.ol
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.25, ease: 'easeOut' }}
                    className="mt-3 space-y-2 overflow-hidden font-sans text-base leading-relaxed text-[#111A14]"
                  >
                    <li>
                      <strong>1. Simplify:</strong>{' '}
                      <JargonText text="The compiler breaks your code into tiny steps and cleans up macros." />
                    </li>
                    <li>
                      <strong>2. Optimize:</strong>{' '}
                      <JargonText text="It looks for shortcuts—removing wasted loops or copying small inline functions." />
                    </li>
                    <li>
                      <strong>3. Translate:</strong>{' '}
                      <JargonText text="It writes assembly instructions for the CPU registers and saves binary code." />
                    </li>
                  </motion.ol>
                )}
              </AnimatePresence>
            </motion.section>
          </div>

          {/* 3. WORKSPACE TILES (Editor + Pipeline Index with Progress Rail) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={tileTransition(4)}
              className="lg:col-span-7"
            >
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
            </motion.div>

            {/* Pipeline Index Tile */}
            <motion.aside
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={tileTransition(5)}
              aria-label="Compiler pipeline stages"
              className="tile-cream flex flex-col justify-between p-6 lg:col-span-5"
            >
              <div>
                <div className="flex items-center justify-between border-b hairline-cream pb-3">
                  <span className="mono-label text-[#55635A]">(Pipeline Index)</span>
                  <span className="mono-label text-[#111A14]">
                    ({activeStage.num} / 06)
                  </span>
                </div>

                <div className="mt-4 flex gap-4">
                  {/* Thin vertical progress rail with 6 markers */}
                  <div
                    aria-hidden="true"
                    className="flex flex-col items-center justify-between py-3"
                  >
                    {STAGES.map((stage, idx) => {
                      const filled =
                        stage.id === 'source'
                          ? code.trim().length > 0
                          : Boolean(compileResult?.ok && compileResult[stage.apiField]);
                      const isCurrent = stage.id === activeStageId;
                      const isSwept = compiling && sweepStep === idx;
                      return (
                        <div key={stage.id} className="flex flex-col items-center">
                          <span
                            className={`h-2.5 w-2.5 rounded-full border transition-colors ${
                              isCurrent
                                ? 'border-[#0F2B21] bg-[#CDF25A]'
                                : isSwept
                                  ? 'border-[#0F2B21] bg-[#CDF25A]'
                                  : filled
                                    ? 'border-[#0F2B21] bg-[#0F2B21]'
                                    : 'border-[#CFCABA] bg-[#F7F4EA]'
                            }`}
                          />
                          {idx < STAGES.length - 1 && (
                            <span className="my-1 h-6 w-px bg-[#CFCABA]" />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Stage selector list */}
                  <ul className="flex-1 space-y-1.5">
                    {STAGES.map((stage) => {
                      const isActive = stage.id === activeStageId;
                      const hasFreshOutput =
                        stage.id === 'source'
                          ? code.trim().length > 0
                          : Boolean(compileResult?.ok && compileResult[stage.apiField]);

                      return (
                        <li key={stage.id} className="relative">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveStageId(stage.id);
                              setActiveTab('stages');
                            }}
                            className={`relative flex w-full items-center justify-between overflow-hidden rounded-[10px] border px-4 py-2.5 text-left transition-colors ${
                              isActive
                                ? 'border-[#0F2B21] border-l-4 border-l-[#CDF25A] bg-[#0F2B21] text-[#F1EDE0]'
                                : 'border-transparent hover:border-[#CFCABA] hover:bg-[#F1EDE0]'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <span
                                className={`font-mono text-xs ${
                                  isActive ? 'text-[#CDF25A]' : 'text-[#55635A]'
                                }`}
                              >
                                ({stage.num})
                              </span>
                              <span
                                className={`font-serif text-xl leading-none ${
                                  isActive ? 'text-[#F1EDE0]' : 'text-[#111A14]'
                                }`}
                              >
                                {stage.title}
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              {hasFreshOutput && (
                                <span
                                  title="Fresh output available"
                                  className="inline-block h-2 w-2 rounded-full bg-[#C9573B]"
                                />
                              )}
                              <span
                                className={`mono-label ${
                                  isActive ? 'text-[#F1EDE0]/80' : 'text-[#55635A]'
                                }`}
                              >
                                {isActive ? 'Viewing' : 'Open'}
                              </span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>

              <p className="mt-4 border-t hairline-cream pt-3 font-mono text-xs text-[#55635A]">
                {compiling
                  ? 'Running real GCC on your code...'
                  : compileResult?.ok
                    ? `${completedStagesCount} / 6 stages ready`
                    : 'Press Compile (or Ctrl+Enter) to trace every stage.'}
              </p>
            </motion.aside>
          </div>

          {/* 4. OPTIMIZATION CONTROL + STATS TILES */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={tileTransition(6)}
              aria-label="Optimization level selector"
              className="tile-cream flex flex-col justify-between px-6 py-5 lg:col-span-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="mono-label text-[#55635A]">(Optimization) Speed vs Simplicity</span>
                <span className="font-sans text-sm text-[#55635A]">
                  {OPT_LEVELS.find((o) => o.id === optLevel)?.summary}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="GCC optimization level"
                className="mt-3 grid grid-cols-5 gap-1.5 rounded-[10px] border hairline-cream bg-[#F1EDE0] p-1"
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
                      className="relative rounded-[8px] py-2.5 font-mono text-sm font-medium transition-colors"
                    >
                      {selected && (
                        <motion.span
                          layoutId="opt-pill"
                          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                          className="absolute inset-0 rounded-[8px] bg-[#CDF25A]"
                        />
                      )}
                      <span
                        className={`relative z-10 ${
                          selected ? 'text-[#111A14]' : 'text-[#55635A] hover:text-[#111A14]'
                        }`}
                      >
                        -{opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </motion.section>

            {/* Pine Green Stats Tile */}
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={tileTransition(7)}
              aria-label="Compilation statistics"
              className="tile-pine grid grid-cols-2 divide-x hairline-pine lg:col-span-5"
            >
              <div className="flex flex-col justify-between px-6 py-5">
                <span className="mono-label text-[#F1EDE0]/70">(CPU) Instructions</span>
                <div className="my-1 font-serif text-4xl italic text-[#CDF25A]">
                  <CountUpNumber value={asmCount} />
                </div>
                <span className="font-mono text-xs text-[#F1EDE0]/75">
                  {asmDelta || `at -${optLevel}`}
                </span>
              </div>

              <div className="flex flex-col justify-between px-6 py-5">
                <span className="mono-label text-[#F1EDE0]/70">(File) Object Size</span>
                <div className="my-1 font-serif text-4xl italic text-[#CDF25A]">
                  <CountUpNumber value={objBytes} />
                  <span className="ml-1 text-xl not-italic text-[#F1EDE0]/80">B</span>
                </div>
                <span className="font-mono text-xs text-[#F1EDE0]/75">
                  {bytesDelta || `at -${optLevel}`}
                </span>
              </div>
            </motion.section>
          </div>

          {/* 5. LOWER AREA TABS */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div role="tablist" aria-label="Inspector views" className="flex flex-wrap items-center gap-2.5">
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
                        ? 'border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]'
                        : 'border-[#CFCABA] bg-[#F7F4EA] text-[#111A14] hover:bg-[#DDE3D0]'
                    }`}
                  >
                    ({tab.label})
                  </button>
                );
              })}
            </div>

            {compiling && (
              <span className="mono-label flex items-center gap-2 text-[#55635A]">
                <span className="inline-block h-2 w-2 rounded-full bg-[#C9573B]" aria-hidden="true" />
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
                beginnerMode={beginnerMode}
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
                optLevel={optLevel}
                compileResult={compileResult}
              />
            )}
          </main>

          {/* FOOTER TILE */}
          <footer className="tile-cream flex flex-wrap items-center justify-between gap-3 px-6 py-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-xs text-[#55635A]">
                Built with real GCC.
              </span>
              {health?.gccVersion && health.gccVersion !== 'unknown' && (
                <span className="tag-chip border hairline-cream text-[#111A14]">
                  GCC {health.gccVersion}
                </span>
              )}
            </div>
            <a
              href="https://github.com/SIDDHARTHXMEUR/GCC-Lens"
              target="_blank"
              rel="noreferrer"
              className="font-mono text-xs text-[#111A14] underline decoration-[#CFCABA] underline-offset-4 hover:decoration-[#0F2B21]"
            >
              github.com/SIDDHARTHXMEUR/GCC-Lens
            </a>
          </footer>
        </div>

        <GlossaryModal open={glossaryOpen} onClose={() => setGlossaryOpen(false)} />
      </div>
    </MotionConfig>
  );
}
