import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { EXAMPLES } from './data/examples';
import { STAGES } from './data/stages';
import { compileSource, fetchHealth, parseGccErrorLocation } from './lib/api';
import { decodeShareHash, encodeShareHash } from './lib/shareLink';
import { CodeEditorTile } from './components/CodeEditorTile';
import { StageOutputTile } from './components/StageOutputTile';
import { CompareTab } from './components/CompareTab';
import { GraphTab } from './components/GraphTab';
import { PassesTab } from './components/PassesTab';
import { WatchItRunTab } from './components/WatchItRunTab';
import { FactoryConveyor } from './components/FactoryConveyor';
import { OptimizationBar } from './components/OptimizationBar';
import { InsightHeadline } from './components/InsightHeadline';
import { GlossaryModal, ShortcutsModal } from './components/JargonText';
import { TourPanel } from './components/TourPanel';
import { DebugPanel } from './components/DebugPanel';
import { COPY } from './copy';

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
          <p className="mono-label text-[#111A14]">Tab Recovery</p>
          <p className="mt-2 font-sans text-body text-[#3A4740]">
            This tab hit a problem. Try another or reload.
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
  { id: 'passes', label: 'Optimizer step by step' }
];

const tileTransition = (index = 0) => ({
  duration: 0.28,
  delay: index * 0.04,
  ease: [0.22, 1, 0.36, 1]
});

export default function App() {
  const [selectedExampleId, setSelectedExampleId] = useState(EXAMPLES[0].id);
  const [code, setCode] = useState(EXAMPLES[0].code);
  const [lang, setLang] = useState(EXAMPLES[0].lang);
  const [optLevel, setOptLevel] = useState('O0');
  const [activeStageId, setActiveStageId] = useState('assembly');
  const [activeTab, setActiveTab] = useState('watch');
  const [highlightedLine, setHighlightedLine] = useState(null);
  const [flowHighlightLines, setFlowHighlightLines] = useState([]);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [lastRequestMeta, setLastRequestMeta] = useState(null);
  const [recentTimings, setRecentTimings] = useState([]);

  const showDebugPanel = useMemo(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('debug') === '1',
    []
  );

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
  const [summaryState, setSummaryState] = useState({ scopeKey: '', counts: null });
  const [compiling, setCompiling] = useState(false);
  const [slowLoading, setSlowLoading] = useState(false);
  const [networkError, setNetworkError] = useState('');
  const [justCompiled, setJustCompiled] = useState(false);
  const [scrolledAway, setScrolledAway] = useState(false);
  const lastExampleIdRef = useRef(EXAMPLES[0].id);

  useEffect(() => {
    function onScroll() {
      const target = document.getElementById('stage-results');
      if (!target) {
        setScrolledAway(false);
        return;
      }
      const rect = target.getBoundingClientRect();
      // Show "Jump to results" when the output section sits well below the fold or above the sticky bar
      setScrolledAway(rect.top > window.innerHeight - 80 || rect.bottom < 90);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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
    const started = performance.now();
    try {
      const data = await compileSource({
        code: targetCode,
        lang: targetLang,
        optLevel: targetOpt
      });
      const clientDurationMs = Math.round(performance.now() - started);
      if (seq !== compileSeqRef.current) return;
      const reqInfo = {
        lang: targetLang,
        optLevel: targetOpt,
        ok: Boolean(data?.ok),
        serverDurationMs: data?.meta?.durationMs ?? null,
        cached: data?.meta?.cached ?? clientDurationMs < 25,
        clientDurationMs,
        at: Date.now()
      };
      setLastRequestMeta(reqInfo);
      setRecentTimings((prev) => [reqInfo, ...prev].slice(0, 5));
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
    if (initialCompiledRef.current) return;
    initialCompiledRef.current = true;

    async function boot() {
      const hash = typeof window !== 'undefined' ? window.location.hash : '';
      if (hash && hash.startsWith('#share=')) {
        const restored = await decodeShareHash(hash);
        if (restored) {
          setCode(restored.code);
          setLang(restored.lang);
          setOptLevel(restored.optLevel);
          setActiveTab(restored.activeTab);
          setActiveStageId(restored.activeStageId);
          const matchedExample = EXAMPLES.find(
            (ex) => ex.code === restored.code && ex.lang === restored.lang
          );
          setSelectedExampleId(matchedExample ? matchedExample.id : '');
          runCompile(restored.code, restored.lang, restored.optLevel);
          return;
        }
      }
      runCompile(EXAMPLES[0].code, EXAMPLES[0].lang, 'O0');
    }

    boot();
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
  }, [optLevel]);

  function clearStatsForCodeChange() {
    setStatsState({ scopeKey: '', optLevel, stats: null });
    setO0Baseline({ scopeKey: '', stats: null, cfg: null, assemblyClean: '' });
    setSummaryState({ scopeKey: '', counts: null });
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

  function scrollToResults({ highlight = false } = {}) {
    const el = document.getElementById('stage-results');
    if (el) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
    if (highlight) {
      setJustCompiled(true);
      setTimeout(() => setJustCompiled(false), 1100);
    }
  }

  function handleCompileClick() {
    setO0Baseline({ scopeKey: '', stats: null, cfg: null });
    runCompile(code, lang, optLevel).then(() => {
      scrollToResults({ highlight: true });
    });
  }

  function goToTourStep(stepIndex) {
    const clamped = Math.max(0, Math.min(STAGES.length - 1, stepIndex));
    setQuizActive(false);
    setTourStep(clamped);
    setActiveStageId(STAGES[clamped].id);
  }

  async function handleCopyShareLink() {
    try {
      const hash = await encodeShareHash({
        code,
        lang,
        optLevel,
        activeTab,
        activeStageId
      });
      const url = `${window.location.origin}${window.location.pathname}${hash}`;
      window.history.replaceState(null, '', hash);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      }
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 1800);
    } catch {
      // Clipboard unavailable or payload exceeds 50KB
    }
  }

  const hasStatsForScope = statsState.scopeKey === currentScopeKey && Boolean(statsState.stats);
  const statsAreFromPrevOpt = hasStatsForScope && statsState.optLevel !== optLevel;
  const shownOpt = hasStatsForScope ? statsState.optLevel : optLevel;

  // Dev-only single-source-of-truth consistency check
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (!hasStatsForScope || !compileResult?.ok || compiling) return;
    const stickyCount = statsState.stats?.asmInstructions;
    const resultCount = compileResult.stats?.asmInstructions;
    if (
      statsState.optLevel === optLevel &&
      Number.isFinite(stickyCount) &&
      Number.isFinite(resultCount) &&
      stickyCount !== resultCount
    ) {
      console.warn(
        `[GCC Lens consistency] Sticky bar (${stickyCount}) != active compileResult (${resultCount}) for -${optLevel}`
      );
    }
    if (summaryState.scopeKey === currentScopeKey && summaryState.counts) {
      const barCount = summaryState.counts[optLevel];
      if (Number.isFinite(barCount) && Number.isFinite(resultCount) && barCount !== resultCount) {
        console.warn(
          `[GCC Lens consistency] SpeedBars (${barCount}) != compileResult (${resultCount}) for -${optLevel}`
        );
      }
    }
  }, [hasStatsForScope, statsState, compileResult, compiling, optLevel, summaryState, currentScopeKey]);

  const textBytes = hasStatsForScope
    ? statsState.stats.textBytes ?? statsState.stats.objectBytes ?? 0
    : 0;
  const hasO0ForScope = o0Baseline.scopeKey === currentScopeKey && Boolean(o0Baseline.stats);

  const isOldGcc = health && health.gccMajor > 0 && health.gccMajor < 11;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F1EDE0] text-[#111A14]">
        <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-5 sm:px-6 lg:px-8">
          {/* 1. HEADER BAR (slim 64px) */}
          <motion.header
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={tileTransition(0)}
            className="tile-paper flex min-h-[64px] flex-wrap items-center justify-between gap-4 px-5 py-2.5"
          >
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-serif text-h2 tracking-tight text-[#111A14]">
                {COPY.app.wordmark}
              </span>
              <span className="hidden font-mono text-label text-[#4A5A50] md:inline">
                {COPY.app.tagline}
              </span>
            </div>

            <nav aria-label="Primary actions" className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Language"
                className="inline-flex h-9 items-center rounded-[10px] border hairline-cream bg-[#F1EDE0] p-0.5"
              >
                {['c', 'cpp'].map((item) => {
                  const isActive = lang === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => handleChangeLanguage(item)}
                      className={`h-7 rounded-[8px] px-2.5 font-mono text-label font-medium uppercase transition-colors ${
                        isActive
                          ? 'border-b-2 border-b-[#CDF25A] bg-[#0F2B21] text-[#EFEBDD]'
                          : 'text-[#4A5A50] hover:text-[#111A14]'
                      }`}
                    >
                      {item === 'cpp' ? 'C++' : 'C'}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => goToTourStep(0)}
                className="h-9 rounded-[10px] border border-[#0F2B21] bg-[#E7ECDD] px-3.5 font-sans text-small font-medium text-[#111A14] transition-colors hover:bg-[#0F2B21] hover:text-[#EFEBDD]"
              >
                {COPY.nav.tour}
              </button>

              <button
                type="button"
                onClick={handleCopyShareLink}
                aria-label="Share link"
                className="h-9 rounded-[10px] border hairline-cream px-3 font-mono text-label uppercase text-[#111A14] hover:bg-[#F1EDE0]"
              >
                {shareCopied ? COPY.nav.copied : COPY.nav.share}
              </button>

              <button
                type="button"
                onClick={() => setGlossaryOpen(true)}
                className="h-9 rounded-[10px] border hairline-cream px-3 font-mono text-label uppercase text-[#111A14] hover:bg-[#F1EDE0]"
              >
                {COPY.nav.glossary}
              </button>

              <button
                type="button"
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts (?)"
                onClick={() => setShortcutsOpen(true)}
                className="flex h-9 w-9 items-center justify-center rounded-[10px] border hairline-cream font-mono text-label text-[#4A5A50] hover:bg-[#F1EDE0] hover:text-[#111A14]"
              >
                ?
              </button>
            </nav>
          </motion.header>

          {/* 2. ONE STICKY OPTIMIZATION BAR */}
          <OptimizationBar
            code={code}
            lang={lang}
            optLevel={optLevel}
            compileResult={compileResult}
            compiling={compiling}
            hasStatsForScope={hasStatsForScope}
            statsAreFromPrevOpt={statsAreFromPrevOpt}
            shownOpt={shownOpt}
            textBytes={textBytes}
            scrolledAway={scrolledAway}
            onSelectOpt={(id) => setOptLevel(id)}
            onCompile={handleCompileClick}
            onJumpToResults={() => scrollToResults({ highlight: true })}
            onSummaryLoaded={(scopeKey, counts) => setSummaryState({ scopeKey, counts })}
          />

          {/* Old GCC Warning Banner if < 11 */}
          {isOldGcc && (
            <div className="tile-cream border-l-4 border-l-[#C9573B] px-6 py-3.5">
              <p className="font-sans text-body text-[#111A14]">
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

          {/* 3. FULL-WIDTH INSIGHT HEADLINE + EXAMPLES POPOVER (no tile) */}
          <InsightHeadline
            examples={EXAMPLES}
            selectedExampleId={selectedExampleId}
            onSelectExample={handleSelectExample}
            code={code}
            optLevel={shownOpt}
            compileResult={compileResult}
            o0Baseline={o0Baseline}
            hasO0ForScope={hasO0ForScope}
          />

          {/* 4. PIPELINE STEPPER */}
          <FactoryConveyor
            activeStageId={activeStageId}
            onSelectStage={(id) => setActiveStageId(id)}
            code={code}
            compileResult={compileResult}
            compiling={compiling}
            tourStep={tourStep}
          />

          {/* 5. WORKBENCH: 5/12 Ink Editor + 7/12 Selected Stage Output */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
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
                highlightedLine={highlightedLine}
                highlightedLines={flowHighlightLines}
                onHoverLine={setHighlightedLine}
                canReset={!selectedExampleId}
                onResetExample={handleResetExample}
              />
            </div>

            <div className="lg:col-span-7">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeStage.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
                  className="h-full"
                >
                  <StageOutputTile
                    stage={activeStage}
                    code={code}
                    lang={lang}
                    compileResult={compileResult}
                    loading={compiling}
                    slowLoading={slowLoading}
                    errorText={errorText}
                    highlightedLine={highlightedLine}
                    highlightedLines={flowHighlightLines}
                    onHoverSourceLine={setHighlightedLine}
                    optLevel={shownOpt}
                    o0AssemblyClean={hasO0ForScope ? o0Baseline.assemblyClean : ''}
                    justCompiled={justCompiled}
                    onCopyShareLink={handleCopyShareLink}
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* 6. EXPLORE TABS (underline style + fresh lime indicator dot) */}
          <div id="lower-explainers" className="border-b hairline-cream pt-2">
            <div
              role="tablist"
              aria-label="Explore compiled views"
              className="flex flex-wrap items-center gap-6 sm:gap-8"
            >
              {LOWER_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                const hasFresh =
                  compileResult?.ok &&
                  ((tab.id === 'graph' && Boolean(compileResult.cfg)) ||
                    (tab.id === 'passes' && Boolean(compileResult.passes?.length)) ||
                    (tab.id === 'compare' && Boolean(compileResult.assembly)) ||
                    tab.id === 'watch');
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex items-center gap-2 pb-3 font-sans text-small font-medium transition-colors ${
                      selected
                        ? 'text-[#111A14]'
                        : 'text-[#55635A] hover:text-[#111A14]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {hasFresh && (
                      <span
                        title="Fresh compiler data ready"
                        className="h-1.5 w-1.5 rounded-full bg-[#CDF25A] ring-1 ring-[#0F2B21]/40"
                      />
                    )}
                    {selected && (
                      <motion.span
                        layoutId="lower-tab-underline"
                        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-x-0 bottom-[-1px] h-[2px] bg-[#0F2B21]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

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
                </motion.div>
              </AnimatePresence>
            </TabErrorBoundary>
          </main>

          {showDebugPanel && (
            <DebugPanel
              health={health}
              lastRequest={lastRequestMeta}
              recentTimings={recentTimings}
            />
          )}

          {/* FOOTER TILE */}
          <footer className="tile-cream flex flex-wrap items-center justify-between gap-3 px-6 py-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-label text-[#55635A]">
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
              className="font-mono text-label text-[#111A14] underline decoration-[#CFCABA] underline-offset-4 hover:decoration-[#0F2B21]"
            >
              github.com/SIDDHARTHXMEUR/GCC-Lens
            </a>
          </footer>
        </div>

        <GlossaryModal open={glossaryOpen} onClose={() => setGlossaryOpen(false)} />
        <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      </div>
    </MotionConfig>
  );
}
