import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { EXAMPLES } from './data/examples';
import { OPT_LEVELS, STAGES } from './data/stages';
import { compileSource, fetchHealth, parseGccErrorLocation } from './lib/api';
import { buildOptimizationCallouts, countLoopsInCfg } from './lib/analysis';
import { runCInterpreter } from './lib/cInterpreter';
import { StageOutputTile, StageSimpleWordsBox } from './components/StageOutputTile';
import { WatchItRunTab } from './components/WatchItRunTab';
import { FactoryConveyor } from './components/FactoryConveyor';
import { SpeedBars } from './components/SpeedBars';
import { CountUpNumber } from './components/CountUpNumber';
import { GlossaryModal, JargonText, ShortcutsModal } from './components/JargonText';
import { TourPanel } from './components/TourPanel';

const CodeEditorTile = lazy(() =>
  import('./components/CodeEditorTile').then((m) => ({ default: m.CodeEditorTile }))
);
const CompareTab = lazy(() =>
  import('./components/CompareTab').then((m) => ({ default: m.CompareTab }))
);
const GraphTab = lazy(() =>
  import('./components/GraphTab').then((m) => ({ default: m.GraphTab }))
);
const PassesTab = lazy(() =>
  import('./components/PassesTab').then((m) => ({ default: m.PassesTab }))
);

function encodeShareState(state) {
  try {
    const json = JSON.stringify(state);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return '';
  }
}

function decodeShareState() {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  if (!hash.startsWith('#s=')) return null;
  try {
    const b64 = hash.slice(3).replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
    const bin = atob(b64 + pad);
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof parsed?.code !== 'string' || !parsed.code.trim()) return null;
    const validOpt = OPT_LEVELS.some((o) => o.id === parsed.optLevel) ? parsed.optLevel : 'O0';
    const validLang = parsed.lang === 'cpp' ? 'cpp' : 'c';
    const validStage = STAGES.some((s) => s.id === parsed.stage) ? parsed.stage : 'assembly';
    const validTab = ['watch', 'graph', 'compare', 'passes'].includes(parsed.tab)
      ? parsed.tab
      : 'watch';
    return {
      code: parsed.code,
      lang: validLang,
      optLevel: validOpt,
      stage: validStage,
      tab: validTab
    };
  } catch {
    return null;
  }
}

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
  { id: 'watch', num: '01', subtitle: 'Live execution & variables', label: 'Watch it run' },
  { id: 'graph', num: '02', subtitle: 'Program path flowchart', label: 'Flow map' },
  { id: 'compare', num: '03', subtitle: '-O0 vs optimized diff', label: 'What changed?' },
  { id: 'passes', num: '04', subtitle: 'Compiler pass timeline', label: 'Optimizer step by step' }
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
  const initialShared = useMemo(() => decodeShareState(), []);
  const [selectedExampleId, setSelectedExampleId] = useState(
    initialShared ? '' : EXAMPLES[0].id
  );
  const [code, setCode] = useState(initialShared ? initialShared.code : EXAMPLES[0].code);
  const [lang, setLang] = useState(initialShared ? initialShared.lang : EXAMPLES[0].lang);
  const [optLevel, setOptLevel] = useState(initialShared ? initialShared.optLevel : 'O0');
  const [activeStageId, setActiveStageId] = useState(
    initialShared ? initialShared.stage : 'assembly'
  );
  const [activeTab, setActiveTab] = useState(initialShared ? initialShared.tab : 'watch');
  const [highlightedLine, setHighlightedLine] = useState(null);
  const [flowHighlightLines, setFlowHighlightLines] = useState([]);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [sizeInfoOpen, setSizeInfoOpen] = useState(false);

  // Tour + Quiz state
  const [tourStep, setTourStep] = useState(-1);
  const [quizActive, setQuizActive] = useState(false);

  // Backend health & GCC version
  const [health, setHealth] = useState(null);

  const [compileResult, setCompileResult] = useState(null);
  const [statsState, setStatsState] = useState({
    scopeKey: '',
    optLevel: 'O0',
    stats: null
  });
  const [o0Baseline, setO0Baseline] = useState({ scopeKey: '', stats: null, cfg: null });
  const [compiling, setCompiling] = useState(false);
  const [slowLoading, setSlowLoading] = useState(false);
  const [networkError, setNetworkError] = useState('');
  const lastExampleIdRef = useRef(EXAMPLES[0].id);

  const currentScopeKey = `${lang}:${code}`;

  useEffect(() => {
    fetchHealth()
      .then((info) => setHealth(info))
      .catch(() => {});
  }, []);

  useEffect(() => {
    function handleKeyDown(e) {
      const target = e.target;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.closest?.('.monaco-editor'));

      if (e.key === 'Escape') {
        if (shortcutsOpen) setShortcutsOpen(false);
        else if (glossaryOpen) setGlossaryOpen(false);
        else if (tourStep >= 0 || quizActive) {
          setTourStep(-1);
          setQuizActive(false);
        }
        return;
      }

      if (inEditable || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      if (e.key >= '1' && e.key <= '6') {
        const idx = Number(e.key) - 1;
        if (STAGES[idx]) {
          setActiveStageId(STAGES[idx].id);
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [glossaryOpen, shortcutsOpen, tourStep, quizActive]);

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

  const compileSeqRef = useRef(0);

  const runCompile = useCallback(async (targetCode, targetLang, targetOpt) => {
    if (!targetCode.trim()) return;
    const seq = ++compileSeqRef.current;
    const reqScope = `${targetLang}:${targetCode}`;
    setCompiling(true);
    setNetworkError('');
    try {
      const data = await compileSource({
        code: targetCode,
        lang: targetLang,
        optLevel: targetOpt
      });
      if (seq !== compileSeqRef.current) return;
      setCompileResult(data);
      if (data.ok && data.stats) {
        setStatsState({ scopeKey: reqScope, optLevel: targetOpt, stats: data.stats });
        if (targetOpt === 'O0') {
          setO0Baseline({
            scopeKey: reqScope,
            stats: data.stats,
            cfg: data.cfg || null,
            assemblyClean: data.assemblyClean || ''
          });
        } else {
          compileSource({ code: targetCode, lang: targetLang, optLevel: 'O0' })
            .then((base) => {
              if (base.ok && seq === compileSeqRef.current) {
                setO0Baseline({
                  scopeKey: reqScope,
                  stats: base.stats,
                  cfg: base.cfg || null,
                  assemblyClean: base.assemblyClean || ''
                });
              }
            })
            .catch(() => {});
        }
      }
    } catch (err) {
      if (seq === compileSeqRef.current) {
        setNetworkError(err?.message || 'Unable to reach compiler API.');
      }
    } finally {
      if (seq === compileSeqRef.current) {
        setCompiling(false);
      }
    }
  }, []);

  const initialCompiledRef = useRef(false);
  useEffect(() => {
    if (!initialCompiledRef.current) {
      initialCompiledRef.current = true;
      runCompile(
        initialShared ? initialShared.code : EXAMPLES[0].code,
        initialShared ? initialShared.lang : EXAMPLES[0].lang,
        initialShared ? initialShared.optLevel : 'O0'
      );
    }
  }, [runCompile, initialShared]);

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
    setO0Baseline({ scopeKey: '', stats: null, cfg: null, assemblyClean: '' });
    setFlowHighlightLines([]);
    setCompileResult(null);
  }

  function handleSelectExample(id) {
    const found = EXAMPLES.find((ex) => ex.id === id);
    if (!found) return;
    lastExampleIdRef.current = found.id;
    setSelectedExampleId(found.id);
    setCode(found.code);
    setLang(found.lang);
    clearStatsForCodeChange();
    runCompile(found.code, found.lang, optLevel);
  }

  function handleResetExample() {
    handleSelectExample(lastExampleIdRef.current || EXAMPLES[0].id);
  }

  function handleChangeLanguage(nextLang) {
    if (nextLang === lang) return;
    setLang(nextLang);
    clearStatsForCodeChange();
    runCompile(code, nextLang, optLevel);
  }

  function handleCompileClick() {
    setO0Baseline({ scopeKey: '', stats: null, cfg: null });
    runCompile(code, lang, optLevel);
  }

  async function handleShareLink() {
    const encoded = encodeShareState({
      code,
      lang,
      optLevel,
      stage: activeStageId,
      tab: activeTab
    });
    if (!encoded) return false;
    const shareUrl = `${window.location.origin}${window.location.pathname}#s=${encoded}`;
    try {
      window.history.replaceState(null, '', `#s=${encoded}`);
      await navigator.clipboard.writeText(shareUrl);
      return true;
    } catch {
      return false;
    }
  }

  function goToTourStep(stepIndex) {
    const clamped = Math.max(0, Math.min(STAGES.length - 1, stepIndex));
    setQuizActive(false);
    setTourStep(clamped);
    setActiveStageId(STAGES[clamped].id);
  }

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

  const interpreterResult = useMemo(() => runCInterpreter(code), [code]);
  const optimizationCallouts = useMemo(
    () =>
      buildOptimizationCallouts({
        o0Cfg: hasO0ForScope ? o0Baseline.cfg : null,
        compileResult,
        optLevel: shownOpt,
        interpreterResult
      }),
    [hasO0ForScope, o0Baseline.cfg, compileResult, shownOpt, interpreterResult]
  );

  const activeLoopCount = useMemo(
    () => (compileResult?.ok && compileResult.cfg ? countLoopsInCfg(compileResult.cfg) : null),
    [compileResult]
  );

  const isOldGcc = health && health.gccMajor > 0 && health.gccMajor < 11;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F1EDE0] text-[#111A14]">
        <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6 lg:px-8">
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

            <nav aria-label="Primary actions" className="flex flex-wrap items-center gap-2.5">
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

              <button
                type="button"
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts (?)"
                onClick={() => setShortcutsOpen(true)}
                className="flex h-9 w-9 items-center justify-center rounded-[10px] border hairline-cream font-mono text-xs text-[#55635A] hover:bg-[#F1EDE0] hover:text-[#111A14]"
              >
                ?
              </button>
            </nav>
          </motion.header>

          {/* 2. SLIM STICKY BAR (~56px tall): Opt Chips Left + Stat Chips Right */}
          <div className="sticky top-2 z-30 tile-cream flex min-h-[56px] flex-wrap items-center justify-between gap-3 px-4 py-2">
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

            <div className="relative flex flex-wrap items-center gap-2">
              {!hasStatsForScope ? (
                <span className="tag-chip border hairline-cream bg-[#F1EDE0] text-[#55635A]">
                  {compiling ? 'Updating...' : 'Ready'}
                </span>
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

                  {(statsAreFromPrevOpt || compiling) && (
                    <span className="font-mono text-[11px] text-[#55635A]">
                      {statsAreFromPrevOpt
                        ? `at -${shownOpt} (updating to -${optLevel}...)`
                        : `updating -${optLevel}...`}
                    </span>
                  )}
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

              <button
                type="button"
                onClick={handleCompileClick}
                disabled={compiling}
                aria-label="Compile code with GCC"
                className="group inline-flex items-center gap-2 rounded-[10px] bg-[#0F2B21] px-4 py-1.5 font-sans text-sm font-medium text-[#F1EDE0] transition-colors hover:bg-[#CDF25A] hover:text-[#111A14] disabled:opacity-60"
              >
                <span>{compiling ? 'Compiling...' : 'Compile'}</span>
                <span
                  aria-hidden="true"
                  className="font-mono text-[#CDF25A] transition-colors group-hover:text-[#111A14]"
                >
                  -&gt;
                </span>
              </button>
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

          {/* 3. EDITORIAL HERO + GRAPHIC (STAGE NUMERAL) MOTIF */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={tileTransition(1)}
              className="tile-cream flex flex-col justify-between px-7 py-6 lg:col-span-8"
            >
              <div>
                <h1 className="font-serif text-4xl tracking-[-0.03em] text-[#111A14] sm:text-[56px] sm:leading-[1.01]">
                  See what the compiler <span className="italic">actually</span> sees.
                </h1>
                <p className="mt-3 max-w-2xl font-sans text-base leading-relaxed text-[#55635A]">
                  Paste C or C++ below and follow real GCC stage by stage, from raw source down to machine instructions.
                </p>
              </div>

              {activeExample && (
                <div className="mt-5 border-t hairline-cream pt-3">
                  <p className="font-sans text-sm text-[#55635A]">
                    <strong className="font-medium text-[#111A14]">What to look for:</strong>{' '}
                    {activeExample.lookFor}
                  </p>
                </div>
              )}
            </motion.section>

            <motion.section
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={tileTransition(2)}
              className="tile-pine flex flex-col justify-between px-7 py-6 lg:col-span-4"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="mono-label text-[#F1EDE0]/65">
                  {hasStatsForScope
                    ? shownOpt !== 'O0' && hasO0ForScope
                      ? `Optimization Delta · -O0 vs -${shownOpt}`
                      : 'Baseline Snapshot'
                    : `Stage · ${activeStage.num} / 06`}
                </span>
                <span className="mono-label text-[#CDF25A]">
                  -{optLevel}
                </span>
              </div>

              <div className="my-4 flex items-baseline gap-4">
                {hasStatsForScope ? (
                  shownOpt !== 'O0' &&
                  hasO0ForScope &&
                  o0Baseline.stats.asmInstructions > 0 ? (
                    (() => {
                      const base = o0Baseline.stats.asmInstructions;
                      const pct = Math.round(((base - asmCount) / base) * 100);
                      const label =
                        pct > 0 ? `−${pct}%` : pct < 0 ? `+${Math.abs(pct)}%` : '0%';
                      return (
                        <>
                          <span className="font-serif text-6xl italic leading-none tracking-tight text-[#CDF25A] sm:text-7xl">
                            {label}
                          </span>
                          <span className="font-serif text-2xl text-[#F1EDE0] sm:text-3xl">
                            {pct >= 0 ? 'shorter' : 'unrolled'}
                          </span>
                        </>
                      );
                    })()
                  ) : (
                    <>
                      <span className="font-serif text-6xl italic leading-none tracking-tight text-[#CDF25A] sm:text-7xl">
                        <CountUpNumber value={asmCount} />
                      </span>
                      <span className="font-serif text-2xl text-[#F1EDE0] sm:text-3xl">
                        instructions
                      </span>
                    </>
                  )
                ) : (
                  <>
                    <span className="font-serif text-6xl italic leading-none tracking-tight text-[#CDF25A] sm:text-7xl">
                      ({activeStage.num})
                    </span>
                    <span className="font-serif text-2xl text-[#F1EDE0] sm:text-3xl">
                      {activeStage.title}
                    </span>
                  </>
                )}
              </div>

              <div className="border-t hairline-pine pt-3 font-sans text-xs leading-relaxed text-[#F1EDE0]/75">
                {hasStatsForScope && shownOpt !== 'O0' && hasO0ForScope
                  ? `${o0Baseline.stats.asmInstructions} -> ${asmCount} instructions · ${textBytes} B code size`
                  : '1. Simplify steps · 2. Optimize work · 3. Emit CPU binary'}
              </div>
            </motion.section>
          </div>

          {/* UNIFIED 6-STATION FACTORY CONVEYOR */}
          <FactoryConveyor
            activeStageId={activeStageId}
            onSelectStage={(id) => setActiveStageId(id)}
            code={code}
            compileResult={compileResult}
          />

          {/* 4. SIDE-BY-SIDE WORKBENCH: Editor + Summary (left 5 cols) | Plain-English + Stage Output (right 7 cols) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
            <div className="flex flex-col gap-4 lg:sticky lg:top-[76px] lg:col-span-5">
              <Suspense
                fallback={
                  <div className="tile-pine flex min-h-[260px] flex-col justify-center p-6">
                    <span className="mono-label text-[#F1EDE0]/65">(01) Source · Loading editor...</span>
                    <div className="mt-4 h-4 w-2/3 animate-pulse rounded bg-[#1A4334]" />
                    <div className="mt-2 h-4 w-1/2 animate-pulse rounded bg-[#1A4334]" />
                  </div>
                }
              >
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
                  highlightedLine={highlightedLine}
                  highlightedLines={flowHighlightLines}
                  onHoverLine={setHighlightedLine}
                  canReset={!selectedExampleId}
                  onResetExample={handleResetExample}
                  examples={EXAMPLES}
                  selectedExampleId={selectedExampleId}
                  onSelectExample={handleSelectExample}
                  onChangeLanguage={handleChangeLanguage}
                  onShareLink={handleShareLink}
                />
              </Suspense>

              <div
                className={`tile-cream flex flex-col justify-between gap-4 p-5 ${
                  errorText ? 'border-l-4 border-l-[#C9573B]' : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b hairline-cream pb-2.5">
                    <span className="mono-label text-[#55635A]">
                      Optimization Summary · -{optLevel}
                    </span>
                  </div>

                  {errorText ? (
                    <p className="font-sans text-sm leading-relaxed text-[#55635A]">
                      <strong className="font-medium text-[#C9573B]">
                        {errorLocation?.line ? `Error near line ${errorLocation.line}:` : 'Compile error:'}
                      </strong>{' '}
                      Fix the syntax in the editor and click Compile -&gt; to unlock Flow map, What changed, and Passes.
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-3 divide-x divide-[#CFCABA] overflow-hidden rounded-[10px] border hairline-cream bg-[#F1EDE0]/65">
                        <div className="px-3.5 py-2.5">
                          <span className="mono-label text-[#55635A]">Functions</span>
                          <div className="mt-0.5 font-serif text-2xl italic text-[#111A14]">
                            {compileResult?.ok && compileResult.cfg
                              ? Object.keys(compileResult.cfg).length
                              : '--'}
                          </div>
                        </div>
                        <div className="px-3.5 py-2.5">
                          <span className="mono-label text-[#55635A]">Passes</span>
                          <div className="mt-0.5 font-serif text-2xl italic text-[#111A14]">
                            {compileResult?.ok ? compileResult.passes?.length ?? 0 : '--'}
                          </div>
                        </div>
                        <div className="px-3.5 py-2.5">
                          <span className="mono-label text-[#55635A]">Loops</span>
                          <div className="mt-0.5 font-serif text-2xl italic text-[#111A14]">
                            {activeLoopCount !== null ? activeLoopCount : '--'}
                          </div>
                        </div>
                      </div>

                      {optimizationCallouts.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {optimizationCallouts.map((callout) => (
                            <span
                              key={callout}
                              className="rounded-[6px] border border-[#C5CCB6] bg-[#DDE3D0]/85 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#0F2B21]"
                            >
                              {callout}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="font-sans text-sm text-[#55635A]">
                          {optLevel === 'O0'
                            ? 'Running literal unoptimized code. Switch to -O2 or -O3 above to compare.'
                            : 'Select Flow map or What changed below to inspect GCC transformations.'}
                        </p>
                      )}
                    </>
                  )}
                </div>

                <div className="border-t hairline-cream pt-2.5 font-mono text-[11px] text-[#55635A]">
                  Keys 1–6 switch stages · ? shortcuts
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-4 lg:col-span-7">
              {(() => {
                const activeStageIdx = STAGES.findIndex((s) => s.id === activeStage.id);
                return (
                  <StageSimpleWordsBox
                    stage={activeStage}
                    hasPrev={activeStageIdx > 0}
                    hasNext={activeStageIdx >= 0 && activeStageIdx < STAGES.length - 1}
                    onPrevStage={() => {
                      if (activeStageIdx > 0) setActiveStageId(STAGES[activeStageIdx - 1].id);
                    }}
                    onNextStage={() => {
                      if (activeStageIdx >= 0 && activeStageIdx < STAGES.length - 1) {
                        setActiveStageId(STAGES[activeStageIdx + 1].id);
                      }
                    }}
                  />
                );
              })()}

              <AnimatePresence mode="wait">
                <motion.div
                  key={activeStage.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                >
                  <StageOutputTile
                    stage={activeStage}
                    code={code}
                    compileResult={compileResult}
                    loading={compiling}
                    slowLoading={slowLoading}
                    errorText={errorText}
                    highlightedLine={highlightedLine}
                    highlightedLines={flowHighlightLines}
                    onHoverSourceLine={setHighlightedLine}
                    optLevel={shownOpt}
                    o0AssemblyClean={hasO0ForScope ? o0Baseline.assemblyClean : ''}
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* COMPACT SPEED BARS */}
          <SpeedBars
            code={code}
            lang={lang}
            optLevel={optLevel}
            compileResult={compileResult}
            onSelectOpt={(id) => setOptLevel(id)}
          />

          {/* 5. LOWER VISUAL EXPLAINER INTERACTIVE TOOL TABS */}
          <section id="lower-explainers" aria-label="Interactive compiler tools" className="space-y-2.5 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="mono-label text-[#55635A]">
                Interactive Tools · Click a View to Explore
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Visual explainers"
              className="grid grid-cols-1 divide-y divide-[#CFCABA] overflow-hidden rounded-[14px] border border-[#CFCABA] bg-[#F7F4EA] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
            >
              {LOWER_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`group relative flex cursor-pointer flex-col justify-between px-5 py-4 text-left transition-colors ${
                      selected
                        ? 'text-[#F1EDE0]'
                        : 'bg-[#F7F4EA] text-[#111A14] hover:bg-[#DDE3D0]/70'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="lower-tab-active"
                        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                        className="pointer-events-none absolute inset-0 border-t-2 border-t-[#CDF25A] bg-[#0F2B21]"
                      />
                    )}
                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-[11px] uppercase tracking-wider ${
                          selected ? 'text-[#CDF25A]' : 'text-[#55635A]'
                        }`}
                      >
                        {tab.num} · {tab.subtitle}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`font-mono text-xs transition-transform group-hover:translate-x-0.5 ${
                          selected ? 'text-[#CDF25A]' : 'text-[#55635A] group-hover:text-[#0F2B21]'
                        }`}
                      >
                        {selected ? 'Active' : '->'}
                      </span>
                    </div>
                    <div className="relative z-10 mt-2 font-serif text-2xl tracking-tight sm:text-[26px]">
                      {tab.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <main>
            <TabErrorBoundary resetKey={`${activeTab}-${selectedExampleId}-${optLevel}-${code.length}`}>
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                >
                  {activeTab === 'watch' && (
                    <WatchItRunTab
                      code={code}
                      lang={lang}
                      optLevel={optLevel}
                      compileResult={compileResult}
                      onUpdateCode={(nextCode) => {
                        setCode(nextCode);
                        setSelectedExampleId('');
                        clearStatsForCodeChange();
                        runCompile(nextCode, lang, optLevel);
                      }}
                    />
                  )}

                  <Suspense
                    fallback={
                      <section className="tile-cream space-y-3 p-6">
                        <span className="mono-label text-[#55635A]">Loading view...</span>
                        <div className="h-44 animate-pulse rounded-[12px] bg-[#E6E0CE]" />
                      </section>
                    }
                  >
                    {activeTab === 'graph' && (
                      <GraphTab
                        code={code}
                        lang={lang}
                        optLevel={optLevel}
                        compileResult={compileResult}
                        loading={compiling}
                        onHighlightSourceLines={setFlowHighlightLines}
                      />
                    )}

                    {activeTab === 'compare' && (
                      <CompareTab
                        code={code}
                        lang={lang}
                        currentOpt={optLevel}
                        currentResult={compileResult}
                        onJumpToFlowMap={(targetOpt) => {
                          if (targetOpt && targetOpt !== optLevel) setOptLevel(targetOpt);
                          setActiveTab('graph');
                        }}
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
                  </Suspense>
                </motion.div>
              </AnimatePresence>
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

        <GlossaryModal
          open={glossaryOpen}
          onClose={() => setGlossaryOpen(false)}
          onJumpToStage={(stageId) => setActiveStageId(stageId)}
        />
        <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      </div>
    </MotionConfig>
  );
}
