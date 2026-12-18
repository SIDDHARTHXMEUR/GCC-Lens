import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { EXAMPLES } from './data/examples';
import { OPT_LEVELS, STAGES } from './data/stages';
import { compileSource, fetchHealth, parseGccErrorLocation } from './lib/api';
import { buildOptimizationCallouts } from './lib/analysis';
import { decodeShareHash, encodeShareHash } from './lib/shareLink';
import { runCInterpreter } from './lib/cInterpreter';
import { CodeEditorTile } from './components/CodeEditorTile';
import { StageOutputTile, StageSimpleWordsBox } from './components/StageOutputTile';
import { CompareTab } from './components/CompareTab';
import { GraphTab } from './components/GraphTab';
import { PassesTab } from './components/PassesTab';
import { WatchItRunTab } from './components/WatchItRunTab';
import { FactoryConveyor } from './components/FactoryConveyor';
import { SpeedBars } from './components/SpeedBars';
import { CountUpNumber } from './components/CountUpNumber';
import { GlossaryModal, ShortcutsModal } from './components/JargonText';
import { TourPanel } from './components/TourPanel';
import { DebugPanel } from './components/DebugPanel';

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
          <p className="mt-2 font-sans text-base text-[#3A4740]">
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
  const [highlightedLine, setHighlightedLine] = useState(null);
  const [flowHighlightLines, setFlowHighlightLines] = useState([]);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [sizeInfoOpen, setSizeInfoOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [fontSizePx, setFontSizePx] = useState(16);
  const [lastRequestMeta, setLastRequestMeta] = useState(null);
  const [recentTimings, setRecentTimings] = useState([]);

  const showDebugPanel = useMemo(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('debug') === '1',
    []
  );

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.style.fontSize = `${fontSizePx}px`;
    }
  }, [fontSizePx]);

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

            <nav aria-label="Primary actions" className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => goToTourStep(0)}
                className="min-h-[44px] rounded-[10px] border border-[#0F2B21] bg-[#DDE3D0] px-3.5 py-2 font-sans text-sm font-medium text-[#111A14] transition-colors hover:bg-[#0F2B21] hover:text-[#F1EDE0]"
              >
                Take the 60-second tour
              </button>

              <button
                type="button"
                onClick={handleCopyShareLink}
                aria-label="Copy share link to clipboard"
                className="min-h-[44px] rounded-[10px] border hairline-cream px-3 py-2 font-mono text-xs uppercase text-[#111A14] hover:bg-[#F1EDE0]"
              >
                {shareCopied ? 'Copied link' : 'Copy share link'}
              </button>

              <button
                type="button"
                onClick={() => setGlossaryOpen(true)}
                className="min-h-[44px] rounded-[10px] border hairline-cream px-3 py-2 font-mono text-xs uppercase text-[#111A14] hover:bg-[#F1EDE0]"
              >
                Glossary
              </button>

              <div
                role="group"
                aria-label="Text size"
                className="inline-flex min-h-[44px] items-center rounded-[10px] border hairline-cream bg-[#F1EDE0] p-0.5 font-mono text-xs"
              >
                <button
                  type="button"
                  aria-label="Decrease text size"
                  disabled={fontSizePx <= 14}
                  onClick={() => setFontSizePx((s) => Math.max(14, s - 1))}
                  className="min-h-[38px] rounded-[8px] px-2.5 text-[#111A14] hover:bg-[#DDE3D0] disabled:opacity-40"
                >
                  A-
                </button>
                <button
                  type="button"
                  aria-label="Increase text size"
                  disabled={fontSizePx >= 20}
                  onClick={() => setFontSizePx((s) => Math.min(20, s + 1))}
                  className="min-h-[38px] rounded-[8px] px-2.5 text-[#111A14] hover:bg-[#DDE3D0] disabled:opacity-40"
                >
                  A+
                </button>
              </div>

              <button
                type="button"
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts (?)"
                onClick={() => setShortcutsOpen(true)}
                className="flex h-11 w-11 items-center justify-center rounded-[10px] border hairline-cream font-mono text-xs text-[#55635A] hover:bg-[#F1EDE0] hover:text-[#111A14]"
              >
                ?
              </button>
            </nav>
          </motion.header>

          {/* 2. SLIM STICKY BAR (~56px tall desktop, compact 2-row on phone): Opt Chips + Stat Chips + Compile */}
          <div className="sticky top-2 z-30 tile-cream relative flex min-h-[56px] flex-col justify-between gap-2.5 px-4 py-2 lg:flex-row lg:items-center">
            {compiling && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-3 bottom-0 h-[2px] overflow-hidden rounded-full"
              >
                <motion.div
                  initial={{ x: '-45%' }}
                  animate={{ x: '145%' }}
                  transition={{ repeat: Infinity, duration: 1.15, ease: 'easeInOut' }}
                  className="h-full w-1/3 bg-[#CDF25A]"
                />
              </div>
            )}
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

              {scrolledAway && (
                <button
                  type="button"
                  onClick={() => scrollToResults({ highlight: true })}
                  className="min-h-[38px] rounded-[10px] border border-[#0F2B21] bg-[#DDE3D0] px-3 py-1.5 font-mono text-xs font-medium text-[#0F2B21] hover:bg-[#CDF25A]"
                >
                  Jump to results
                </button>
              )}

              <button
                type="button"
                onClick={handleCompileClick}
                disabled={compiling}
                aria-label="Compile code with GCC"
                className="group inline-flex min-h-[40px] items-center gap-2 rounded-[10px] bg-[#0F2B21] px-4 py-1.5 font-sans text-sm font-medium text-[#F1EDE0] transition-colors hover:bg-[#CDF25A] hover:text-[#111A14] disabled:opacity-60"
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
                <div className="mt-5 flex flex-col gap-1.5 border-t hairline-cream pt-3">
                  <p className="font-sans text-sm text-[#55635A]">
                    <strong className="font-medium text-[#111A14]">What to look for:</strong>{' '}
                    {activeExample.lookFor}
                  </p>
                  {activeExample.tryThis && (
                    <p className="font-sans text-sm text-[#0F2B21]">
                      <span className="mr-1.5 inline-block rounded-[6px] bg-[#DDE3D0] px-2 py-0.5 font-mono text-[11px] font-medium uppercase text-[#0F2B21]">
                        Try this
                      </span>
                      {activeExample.tryThis}
                    </p>
                  )}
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
                  Active Stage · {activeStage.num} / 06
                </span>
                <span className="mono-label text-[#CDF25A]">
                  -{optLevel}
                </span>
              </div>

              <div className="my-4 flex items-baseline gap-4">
                <span className="font-serif text-6xl italic leading-none tracking-tight text-[#CDF25A] sm:text-7xl">
                  ({activeStage.num})
                </span>
                <span className="font-serif text-2xl text-[#F1EDE0] sm:text-3xl">
                  {activeStage.plain}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t hairline-pine pt-3 font-sans text-xs leading-relaxed text-[#F1EDE0]/75">
                <span>1. Simplify steps · 2. Optimize work · 3. Emit CPU binary</span>
                <div className="flex items-center gap-1.5" aria-label={`Stage ${activeStage.num} of 06`}>
                  {STAGES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setActiveStageId(st.id)}
                      aria-label={`Jump to stage ${st.num}: ${st.plain}`}
                      className={`h-2 rounded-full transition-all ${
                        st.id === activeStage.id
                          ? 'w-5 bg-[#CDF25A]'
                          : 'w-2 bg-[#F1EDE0]/30 hover:bg-[#F1EDE0]/60'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </motion.section>
          </div>

          {/* UNIFIED 6-STATION FACTORY CONVEYOR */}
          <FactoryConveyor
            activeStageId={activeStageId}
            onSelectStage={(id) => setActiveStageId(id)}
            code={code}
            compileResult={compileResult}
            compiling={compiling}
            tourStep={tourStep}
          />

          {/* 4. BALANCED WORKSPACE: Code Editor (left 6 cols) + Plain-English Stage Guide (right 6 cols) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
            <div className="lg:col-span-6">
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
              />
            </div>

            <div className="flex flex-col gap-4 lg:col-span-6">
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

              <div
                className={`tile-cream flex flex-1 flex-col justify-between gap-4 p-6 ${
                  errorText ? 'border-l-4 border-l-[#C9573B]' : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b hairline-cream pb-2.5">
                    <span className="mono-label text-[#55635A]">
                      What GCC did · -{optLevel}
                    </span>
                    <span className="font-mono text-[11px] uppercase tracking-wider text-[#55635A]">
                      ({activeStage.num}) · {activeStage.plain} · {activeStage.tech}
                    </span>
                  </div>

                  {errorText ? (
                    <p className="font-sans text-sm leading-relaxed text-[#55635A]">
                      <strong className="font-medium text-[#C9573B]">
                        {errorLocation?.line ? `Error near line ${errorLocation.line}:` : 'Compile error:'}
                      </strong>{' '}
                      Fix the syntax in the editor and click Compile -&gt; to unlock Flow map, What changed, and Optimizer step by step.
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
                          <span className="mono-label text-[#55635A]">
                            Passes
                          </span>
                          <div className="mt-0.5 font-serif text-2xl italic text-[#111A14]">
                            {compileResult?.ok ? compileResult.passes?.length ?? 0 : '--'}
                          </div>
                        </div>
                        <div className="px-3.5 py-2.5">
                          <span className="mono-label text-[#55635A]">Instructions</span>
                          <div className="mt-0.5 font-serif text-2xl italic text-[#111A14]">
                            {compileResult?.ok ? asmCount || '--' : '--'}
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
                          {compileResult?.ok
                            ? `GCC ran ${compileResult.passes?.length ?? 0} passes on your code.`
                            : optLevel === 'O0'
                              ? 'Running literal unoptimized code. Switch to -O2 or -O3 above to compare.'
                              : 'Select Flow map or What changed below to inspect transformations.'}
                        </p>
                      )}
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t hairline-cream pt-3 font-mono text-[11px] text-[#55635A]">
                  <span>Keys 1–6 switch stages · ? shortcuts</span>
                  <span>
                    {compileResult?.ok
                      ? `${compileResult.passes?.length ?? 0} passes · ${
                          compileResult.cfg ? Object.keys(compileResult.cfg).length : 0
                        } fns`
                      : 'Waiting for compile'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* FULL-WIDTH SELECTED STAGE OUTPUT (zero blank left space) */}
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
              />
            </motion.div>
          </AnimatePresence>

          {/* COMPACT SPEED BARS */}
          <SpeedBars
            code={code}
            lang={lang}
            optLevel={optLevel}
            compileResult={compileResult}
            onSelectOpt={(id) => setOptLevel(id)}
            onSummaryLoaded={(scopeKey, counts) => setSummaryState({ scopeKey, counts })}
          />

          {/* 5. LOWER VISUAL EXPLAINER EDITORIAL TABS */}
          <div id="lower-explainers" className="border-b hairline-cream pt-2">
            <div
              role="tablist"
              aria-label="Visual explainers"
              className="flex flex-wrap items-center gap-6 sm:gap-8"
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
                    className={`relative pb-3.5 font-serif text-xl tracking-tight transition-colors sm:text-2xl ${
                      selected
                        ? 'text-[#111A14]'
                        : 'text-[#55635A] hover:text-[#111A14]'
                    }`}
                  >
                    <span>{tab.label}</span>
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
        <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      </div>
    </MotionConfig>
  );
}
