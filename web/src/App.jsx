import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { EXAMPLES } from './data/examples';
import { OPT_LEVELS, STAGES } from './data/stages';
import { compileSource, fetchHealth, parseGccErrorLocation } from './lib/api';
import { CodeEditorTile } from './components/CodeEditorTile';
import { StageOutputTile } from './components/StageOutputTile';
import { CompareTab } from './components/CompareTab';
import { GraphTab } from './components/GraphTab';
import { PassesTab } from './components/PassesTab';
import { WatchItRunTab } from './components/WatchItRunTab';
import { FactoryConveyor } from './components/FactoryConveyor';
import { SpeedBars } from './components/SpeedBars';
import { CountUpNumber } from './components/CountUpNumber';
import { GlossaryModal, JargonText } from './components/JargonText';
import { TourPanel } from './components/TourPanel';

class TabErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }
  render() {
    if (this.state.error) {
      return (
        <section className="tile-cream border-l-4 border-l-[#C9573B] p-6">
          <p className="mono-label text-[#111A14]">Something went wrong in this view</p>
          <p className="mt-2 font-sans text-base text-[#55635A]">
            {this.state.error.message || 'Unable to render this tab.'}
          </p>
        </section>
      );
    }
    return this.props.children;
  }
}

const LOWER_TABS = [
  { id: 'watch', label: 'Watch it run' },
  { id: 'graph', label: 'Flow map' },
  { id: 'compare', label: 'What changed?' },
  { id: 'passes', label: 'Optimizer step by step' },
  { id: 'stages', label: 'Full stage view' }
];

const tileTransition = (index = 0) => ({
  duration: 0.28,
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
  const [activeTab, setActiveTab] = useState('watch');
  const [beginnerMode, setBeginnerMode] = useState(true);
  const [howItWorksOpen, setHowItWorksOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [sizeInfoOpen, setSizeInfoOpen] = useState(false);

  // Tour + Quiz state
  const [showWelcome, setShowWelcome] = useState(true);
  const [tourStep, setTourStep] = useState(-1);
  const [quizActive, setQuizActive] = useState(false);

  // Backend health & GCC version
  const [health, setHealth] = useState(null);

  // Track exact scope & optLevel that produced stats so stale numbers never mislabel
  const [compileResult, setCompileResult] = useState(null);
  const [statsState, setStatsState] = useState({
    scopeKey: '',
    optLevel: 'O0',
    stats: null
  });
  const [o0Baseline, setO0Baseline] = useState({ scopeKey: '', stats: null });
  const [compiling, setCompiling] = useState(false);
  const [slowLoading, setSlowLoading] = useState(false);
  const [networkError, setNetworkError] = useState('');

  const currentScopeKey = `${lang}:${code}`;

  useEffect(() => {
    fetchHealth()
      .then((info) => setHealth(info))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!compiling) {
      setSlowLoading(false);
      return undefined;
    }
    const id = setTimeout(() => setSlowLoading(true), 2500);
    return () => clearTimeout(id);
  }, [compiling]);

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

  const runCompile = useCallback(async (targetCode, targetLang, targetOpt) => {
    if (!targetCode.trim()) return;
    const reqScope = `${targetLang}:${targetCode}`;
    setCompiling(true);
    setNetworkError('');
    try {
      const data = await compileSource({
        code: targetCode,
        lang: targetLang,
        optLevel: targetOpt
      });
      setCompileResult(data);
      if (data.ok && data.stats) {
        setStatsState({ scopeKey: reqScope, optLevel: targetOpt, stats: data.stats });
        if (targetOpt === 'O0') {
          setO0Baseline({ scopeKey: reqScope, stats: data.stats });
        } else {
          compileSource({ code: targetCode, lang: targetLang, optLevel: 'O0' })
            .then((base) => {
              if (base.ok) setO0Baseline({ scopeKey: reqScope, stats: base.stats });
            })
            .catch(() => {});
        }
      }
    } catch (err) {
      setNetworkError(err?.message || 'Unable to reach compiler API.');
    } finally {
      setCompiling(false);
    }
  }, []);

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
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optLevel]);

  function clearStatsForCodeChange() {
    setStatsState({ scopeKey: '', optLevel, stats: null });
    setO0Baseline({ scopeKey: '', stats: null });
    setCompileResult(null);
  }

  function handleSelectExample(id) {
    const found = EXAMPLES.find((ex) => ex.id === id);
    if (!found) return;
    setSelectedExampleId(found.id);
    setCode(found.code);
    setLang(found.lang);
    clearStatsForCodeChange();
    runCompile(found.code, found.lang, optLevel);
  }

  function handleChangeLanguage(nextLang) {
    if (nextLang === lang) return;
    setLang(nextLang);
    clearStatsForCodeChange();
    runCompile(code, nextLang, optLevel);
  }

  function handleCompileClick() {
    setO0Baseline({ scopeKey: '', stats: null });
    runCompile(code, lang, optLevel);
  }

  function goToTourStep(stepIndex) {
    const clamped = Math.max(0, Math.min(STAGES.length - 1, stepIndex));
    setQuizActive(false);
    setTourStep(clamped);
    setShowWelcome(false);
    setActiveStageId(STAGES[clamped].id);
  }

  // Stats scope rules (Step 1d):
  // - If scopeKey !== currentScopeKey (example/lang/code changed), show skeleton "Updating..."
  // - If scopeKey matches and optLevel changed while compiling, keep previous numbers dimmed + label which level they belong to!
  const hasStatsForScope = statsState.scopeKey === currentScopeKey && Boolean(statsState.stats);
  const statsAreFromPrevOpt = hasStatsForScope && statsState.optLevel !== optLevel;
  const shownOpt = hasStatsForScope ? statsState.optLevel : optLevel;

  const asmCount = hasStatsForScope ? statsState.stats.asmInstructions ?? 0 : 0;
  const textBytes = hasStatsForScope
    ? statsState.stats.textBytes ?? statsState.stats.objectBytes ?? 0
    : 0;
  const hasO0ForScope = o0Baseline.scopeKey === currentScopeKey && Boolean(o0Baseline.stats);
  const asmDelta =
    hasStatsForScope && hasO0ForScope && shownOpt !== 'O0'
      ? formatDelta(asmCount, o0Baseline.stats.asmInstructions)
      : null;
  const bytesDelta =
    hasStatsForScope && hasO0ForScope && shownOpt !== 'O0'
      ? formatDelta(
          textBytes,
          o0Baseline.stats.textBytes ?? o0Baseline.stats.objectBytes,
          ' B'
        )
      : null;

  const isOldGcc = health && health.gccMajor > 0 && health.gccMajor < 11;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F1EDE0] text-[#111A14]">
        <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-5 sm:px-6 lg:px-8">
          {/* 1. HEADER TILE ROW */}
          <motion.header
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={tileTransition(0)}
            className="tile-cream flex flex-wrap items-center justify-between gap-4 px-6 py-3.5"
          >
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-serif text-3xl tracking-tight text-[#111A14]">
                GCC Lens
              </span>
              <span className="tag-chip border hairline-cream text-[#55635A]">
                (v1)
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
                <span className="mono-label text-[#55635A] hidden sm:inline">Example</span>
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
                    onClick={() => handleChangeLanguage(item)}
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

          {/* 2. SLIM STICKY BAR (~56px tall): Opt Chips Left + Stat Chips Right */}
          <div className="sticky top-2 z-30 tile-cream flex min-h-[56px] flex-wrap items-center justify-between gap-3 px-4 py-2">
            {/* Left: Optimization chips */}
            <div className="flex flex-wrap items-center gap-3">
              <span className="mono-label text-[#55635A] hidden sm:inline">Optimize</span>
              <div
                role="radiogroup"
                aria-label="GCC optimization level"
                className="inline-flex items-center gap-1 rounded-[10px] border hairline-cream bg-[#F1EDE0] p-0.5"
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
                      className="relative rounded-[8px] px-3 py-1 font-mono text-xs font-medium transition-colors"
                    >
                      {selected && (
                        <motion.span
                          layoutId="opt-pill"
                          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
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
              <span className="font-sans text-xs text-[#55635A] hidden xl:inline">
                {OPT_LEVELS.find((o) => o.id === optLevel)?.summary}
              </span>
            </div>

            {/* Right: Two compact stat chips + info tooltip */}
            <div className="relative flex flex-wrap items-center gap-2">
              {!hasStatsForScope ? (
                <div className="flex items-center gap-2">
                  <span className="tag-chip border hairline-cream bg-[#F1EDE0] text-[#55635A]">
                    {compiling ? 'Updating...' : 'Ready'}
                  </span>
                </div>
              ) : (
                <div
                  className={`flex flex-wrap items-center gap-2 transition-opacity ${
                    compiling || statsAreFromPrevOpt ? 'opacity-60' : 'opacity-100'
                  }`}
                >
                  <span className="rounded-[8px] bg-[#0F2B21] px-3 py-1 font-mono text-xs text-[#F1EDE0]">
                    <strong className="font-semibold text-[#CDF25A]">
                      <CountUpNumber value={asmCount} />
                    </strong>{' '}
                    instructions
                    {asmDelta ? (
                      <span className="ml-1.5 text-[11px] text-[#F1EDE0]/75">({asmDelta})</span>
                    ) : null}
                  </span>

                  <span className="rounded-[8px] bg-[#0F2B21] px-3 py-1 font-mono text-xs text-[#F1EDE0]">
                    <strong className="font-semibold text-[#CDF25A]">
                      <CountUpNumber value={textBytes} />
                    </strong>{' '}
                    B
                    {bytesDelta ? (
                      <span className="ml-1.5 text-[11px] text-[#F1EDE0]/75">({bytesDelta})</span>
                    ) : null}
                  </span>

                  <span className="font-mono text-[11px] text-[#55635A]">
                    {statsAreFromPrevOpt
                      ? `at -${shownOpt} (updating to -${optLevel}...)`
                      : compiling
                        ? `updating -${optLevel}...`
                        : `at -${shownOpt}`}
                  </span>
                </div>
              )}

              <div
                className="relative"
                onMouseEnter={() => setSizeInfoOpen(true)}
                onMouseLeave={() => setSizeInfoOpen(false)}
              >
                <button
                  type="button"
                  aria-label="Program size info"
                  onClick={() => setSizeInfoOpen((v) => !v)}
                  onFocus={() => setSizeInfoOpen(true)}
                  onBlur={() => setSizeInfoOpen(false)}
                  className="flex h-6 w-6 items-center justify-center rounded-full border hairline-cream bg-[#F1EDE0] font-mono text-xs text-[#55635A] hover:text-[#111A14]"
                >
                  i
                </button>
                {sizeInfoOpen && (
                  <div
                    role="tooltip"
                    className="absolute right-0 top-full z-40 mt-2 w-64 rounded-[10px] border border-[#CFCABA] bg-[#0F2B21] p-3 font-sans text-xs leading-relaxed text-[#F1EDE0]"
                  >
                    Debug info is excluded so the numbers show only your program.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Old GCC Warning Banner if < 11 */}
          {isOldGcc && (
            <div className="tile-cream border-l-4 border-l-[#C9573B] px-6 py-3.5">
              <p className="font-sans text-base text-[#111A14]">
                <strong>Old GCC detected ({health.gccVersion}):</strong> some features may not work. GCC 12 or higher is recommended.
              </p>
            </div>
          )}

          {/* Active Tour / Quiz (when open) */}
          <TourPanel
            tourStep={tourStep}
            quizActive={quizActive}
            onNext={() => goToTourStep(tourStep + 1)}
            onBack={() => goToTourStep(tourStep - 1)}
            onFinishTour={() => {
              setTourStep(-1);
              setQuizActive(true);
            }}
            onClose={() => {
              setTourStep(-1);
              setQuizActive(false);
            }}
            code={code}
            lang={lang}
            compileResult={compileResult}
          />

          {/* 3. SIMPLIFIED HERO (welcome merged into hero, no 05/06 counter) + HOW IT WORKS */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={tileTransition(1)}
              className="tile-cream flex flex-col justify-between px-6 py-5 lg:col-span-8"
            >
              <div>
                <h1 className="font-serif text-4xl tracking-tight text-[#111A14] sm:text-[48px] sm:leading-[1.04]">
                  See what the compiler sees.
                </h1>
                <p className="mt-2 font-sans text-base leading-relaxed text-[#55635A]">
                  <JargonText text="Paste C or C++ on the left. Watch GCC turn your recipe into real CPU instructions right beside it." />
                </p>
              </div>

              {showWelcome && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border hairline-sage bg-[#DDE3D0] px-4 py-2.5">
                  <span className="font-sans text-sm text-[#111A14]">
                    <strong>New to compilers?</strong> Start with a quick 60-second walkthrough.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => goToTourStep(0)}
                      className="rounded-[8px] bg-[#0F2B21] px-3 py-1.5 font-sans text-xs font-medium text-[#F1EDE0] hover:bg-[#CDF25A] hover:text-[#111A14]"
                    >
                      Take the 60-second tour
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowWelcome(false)}
                      className="rounded-[8px] border hairline-sage bg-[#F7F4EA] px-2.5 py-1.5 font-mono text-xs text-[#55635A] hover:text-[#111A14]"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              {activeExample && (
                <p className="mt-3 border-t hairline-cream pt-2.5 font-sans text-sm text-[#55635A]">
                  <strong className="font-medium text-[#111A14]">What to look for:</strong>{' '}
                  {activeExample.lookFor}
                </p>
              )}
            </motion.section>

            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={tileTransition(2)}
              className="tile-sage flex flex-col justify-between px-6 py-5 lg:col-span-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="mono-label text-[#55635A]">(How It Works)</span>
                  <h2 className="mt-0.5 font-serif text-2xl text-[#111A14]">3 short steps</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setHowItWorksOpen((v) => !v)}
                  aria-expanded={howItWorksOpen}
                  className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3 py-1 font-mono text-xs text-[#111A14] hover:bg-[#F1EDE0]"
                >
                  {howItWorksOpen ? 'Hide' : 'Read'}
                </button>
              </div>
              {howItWorksOpen ? (
                <ol className="mt-2 space-y-1.5 font-sans text-sm leading-relaxed text-[#111A14]">
                  <li>
                    <strong>1. Simplify:</strong>{' '}
                    <JargonText text="Break code into tiny steps and clean up macros." />
                  </li>
                  <li>
                    <strong>2. Optimize:</strong>{' '}
                    <JargonText text="Skip wasted loops or inline small functions." />
                  </li>
                  <li>
                    <strong>3. Translate:</strong>{' '}
                    <JargonText text="Write assembly for CPU registers and save binary." />
                  </li>
                </ol>
              ) : (
                <p className="mt-2 font-sans text-sm leading-relaxed text-[#55635A]">
                  <JargonText text="1. Simplify your code  2. Optimize shortcuts  3. Translate to CPU binary." />
                </p>
              )}
            </motion.section>
          </div>

          {/* THE FACTORY CONVEYOR right under hero */}
          {(beginnerMode || tourStep >= 0) && (
            <FactoryConveyor
              activeStageId={activeStageId}
              onSelectStage={(id) => setActiveStageId(id)}
              code={code}
              compileResult={compileResult}
            />
          )}

          {/* 4. ONE-SCREEN WORKSPACE: Code Editor beside Stage Viewer */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <CodeEditorTile
                code={code}
                lang={lang}
                onChange={(val) => {
                  setCode(val);
                  setSelectedExampleId('');
                  clearStatsForCodeChange();
                }}
                onCompile={handleCompileClick}
                errorLocation={errorLocation}
                compiling={compiling}
              />
            </div>

            <div className="space-y-4 lg:col-span-7">
              <div className="tile-cream p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b hairline-cream pb-2.5">
                  <span className="mono-label text-[#55635A]">
                    (Pipeline Stages) Click any step to inspect
                  </span>
                  <span className="mono-label text-[#111A14]">
                    {activeStage.num} / 06
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {STAGES.map((stage) => {
                    const isActive = stage.id === activeStageId;
                    const hasFreshOutput =
                      stage.id === 'source'
                        ? code.trim().length > 0
                        : Boolean(compileResult?.ok && compileResult[stage.apiField]);

                    return (
                      <button
                        key={stage.id}
                        type="button"
                        onClick={() => setActiveStageId(stage.id)}
                        className={`flex items-center justify-between rounded-[10px] border px-3 py-2 text-left transition-colors ${
                          isActive
                            ? 'border-[#0F2B21] border-l-4 border-l-[#CDF25A] bg-[#0F2B21] text-[#F1EDE0]'
                            : 'border-[#CFCABA] bg-[#F1EDE0]/65 text-[#111A14] hover:bg-[#DDE3D0]/70'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-mono text-xs ${
                              isActive ? 'text-[#CDF25A]' : 'text-[#55635A]'
                            }`}
                          >
                            {stage.num}
                          </span>
                          <span className="font-serif text-lg leading-none">
                            {stage.title}
                          </span>
                        </div>
                        {hasFreshOutput && (
                          <span
                            title="Fresh output available"
                            className="h-2 w-2 shrink-0 rounded-full bg-[#C9573B]"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <StageOutputTile
                stage={activeStage}
                code={code}
                compileResult={compileResult}
                loading={compiling}
                slowLoading={slowLoading}
                errorText={errorText}
                beginnerMode={beginnerMode}
              />
            </div>
          </div>

          {/* SPEED BARS */}
          {beginnerMode && (
            <SpeedBars
              code={code}
              lang={lang}
              optLevel={optLevel}
              compileResult={compileResult}
              onSelectOpt={(id) => setOptLevel(id)}
            />
          )}

          {/* 5. LOWER VISUAL EXPLAINER TABS */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div role="tablist" aria-label="Visual explainers" className="flex flex-wrap items-center gap-2.5">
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
          </div>

          <main>
            <TabErrorBoundary resetKey={`${activeTab}-${selectedExampleId}-${optLevel}-${code.length}`}>
              {activeTab === 'watch' && (
              <WatchItRunTab
                code={code}
                lang={lang}
                optLevel={optLevel}
                compileResult={compileResult}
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
                beginnerMode={beginnerMode}
              />
            )}

            {activeTab === 'passes' && (
              <PassesTab
                passes={compileResult?.ok ? compileResult.passes : []}
                loading={compiling}
                optLevel={optLevel}
                compileResult={compileResult}
                beginnerMode={beginnerMode}
              />
            )}

            {activeTab === 'stages' && (
              <div className="space-y-6">
                {!beginnerMode && (
                  <SpeedBars
                    code={code}
                    lang={lang}
                    optLevel={optLevel}
                    compileResult={compileResult}
                    onSelectOpt={(id) => setOptLevel(id)}
                  />
                )}
                <StageOutputTile
                  stage={activeStage}
                  code={code}
                  compileResult={compileResult}
                  loading={compiling}
                  slowLoading={slowLoading}
                  errorText={errorText}
                  beginnerMode={beginnerMode}
                />
              </div>
              )}
            </TabErrorBoundary>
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
