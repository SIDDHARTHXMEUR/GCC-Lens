import { useEffect, useMemo, useState } from 'react';
import ReactDiffViewerImport from 'react-diff-viewer-continued';
import { OPT_LEVELS, STAGES } from '../data/stages';
import { compileSource } from '../lib/api';
import { analyzeSolvedInAdvance, countLoopsInCfg } from '../lib/analysis';
import { runCInterpreter } from '../lib/cInterpreter';
import { JargonText } from './JargonText';

const ReactDiffViewer = ReactDiffViewerImport?.default || ReactDiffViewerImport;

const COMPARE_STAGES = [
  ...STAGES.filter((s) => s.apiField).map((s) => ({
    id: s.id,
    label: s.title,
    friendlyLabel: s.friendlyTitle || s.title,
    field: s.id === 'disassembly' ? 'disassemblyNoBytes' : s.cleanField || s.apiField
  })),
  { id: 'optimized', label: 'Optimized GIMPLE', friendlyLabel: 'Simplified Steps (Final)', field: 'optimizedClean' }
];

const DIFF_STYLES = {
  variables: {
    light: {
      diffViewerBackground: '#F7F4EA',
      diffViewerColor: '#111A14',
      addedBackground: '#E4EBD6',
      addedColor: '#111A14',
      removedBackground: '#F3DFD9',
      removedColor: '#111A14',
      wordAddedBackground: '#D2E2B6',
      wordRemovedBackground: '#E8C5BB',
      addedGutterBackground: '#DCE5CC',
      removedGutterBackground: '#ECD3CC',
      gutterBackground: '#EFECE0',
      gutterBackgroundDark: '#E6E2D3',
      highlightBackground: '#EAE6D8',
      highlightGutterBackground: '#E2DDD0',
      codeFoldGutterBackground: '#EFECE0',
      codeFoldBackground: '#EFECE0',
      emptyLineBackground: '#F2EFE3',
      gutterColor: '#55635A',
      addedGutterColor: '#0F2B21',
      removedGutterColor: '#8A3B27',
      codeFoldContentColor: '#55635A'
    }
  },
  diffContainer: {
    fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
    fontSize: '12.5px',
    lineHeight: '1.6'
  },
  line: {
    padding: '2px 8px'
  }
};

function buildStoryCards(leftRes, rightRes, leftOpt, rightOpt, interpreterResult) {
  if (!leftRes?.ok || !rightRes?.ok) return null;

  const leftAsm = leftRes.stats?.asmInstructions ?? 0;
  const rightAsm = rightRes.stats?.asmInstructions ?? 0;
  const leftBytes = leftRes.stats?.textBytes ?? leftRes.stats?.objectBytes ?? 0;
  const rightBytes = rightRes.stats?.textBytes ?? rightRes.stats?.objectBytes ?? 0;

  const pct = leftAsm > 0 ? Math.round(((leftAsm - rightAsm) / leftAsm) * 100) : 0;
  const instrCaption =
    pct > 0
      ? `GCC wrote ${pct}% fewer instructions (${leftBytes} B -> ${rightBytes} B).`
      : pct < 0
        ? `GCC wrote ${Math.abs(pct)}% more instructions (like unrolling a loop) for speed.`
        : `Same instruction count at -${leftOpt} and -${rightOpt}.`;

  const leftLoops = countLoopsInCfg(leftRes.cfg);
  const rightLoops = countLoopsInCfg(rightRes.cfg);
  const leftFns = leftRes.cfg ? Object.keys(leftRes.cfg).length : 0;
  const rightFns = rightRes.cfg ? Object.keys(rightRes.cfg).length : 0;

  let card2Label = '02 · Loop Removed?';
  let loopValue = 'No loops';
  let loopCaption = 'This program had no repeating loops to begin with.';
  if (leftLoops > 0 && rightLoops === 0) {
    loopValue = 'Yes';
    loopCaption = `GCC removed ${leftLoops === 1 ? 'the 1 repeating loop' : `all ${leftLoops} repeating loops`}.`;
  } else if (leftLoops > rightLoops) {
    loopValue = 'Partially';
    loopCaption = `Loops dropped from ${leftLoops} down to ${rightLoops}.`;
  } else if (leftLoops > 0) {
    loopValue = 'No';
    loopCaption = `Still has ${rightLoops} ${rightLoops === 1 ? 'loop' : 'loops'}, streamlined inside.`;
  } else if (leftFns > rightFns && rightFns > 0) {
    card2Label = '02 · Function Inlined?';
    loopValue = 'Yes';
    loopCaption = `GCC merged helper code directly into its caller (${leftFns} -> ${rightFns} functions).`;
  }

  const solved = analyzeSolvedInAdvance({
    compileResult: rightRes,
    interpreterResult
  });

  return {
    leftAsm,
    rightAsm,
    instrCaption,
    card2Label,
    loopValue,
    loopCaption,
    solvedLabel: solved.label,
    solvedCaption: solved.caption
  };
}

export function CompareTab({ code, lang, currentOpt, currentResult, onJumpToFlowMap, beginnerMode = true }) {
  const [stageId, setStageId] = useState('assembly');
  const [leftOpt, setLeftOpt] = useState('O0');
  const [rightOpt, setRightOpt] = useState(currentOpt === 'O0' ? 'O3' : currentOpt);
  const [leftRes, setLeftRes] = useState(null);
  const [rightRes, setRightRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showDiff, setShowDiff] = useState(false);
  const [predictOpen, setPredictOpen] = useState(false);
  const [prediction, setPrediction] = useState(null);

  useEffect(() => {
    setRightOpt(currentOpt === 'O0' ? 'O3' : currentOpt);
  }, [currentOpt]);

  const interpreterResult = useMemo(() => runCInterpreter(code), [code]);

  useEffect(() => {
    let cancelled = false;

    async function loadBoth() {
      if (!code.trim()) return;
      setLoading(true);
      setError('');
      try {
        const fetchSide = async (opt) => {
          if (opt === currentOpt && currentResult?.ok) return currentResult;
          return compileSource({ code, lang, optLevel: opt });
        };

        const [l, r] = await Promise.all([fetchSide(leftOpt), fetchSide(rightOpt)]);
        if (cancelled) return;
        setLeftRes(l);
        setRightRes(r);
        if (!l.ok || !r.ok) {
          setError(l.errors || r.errors || 'Compilation failed.');
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || 'Unable to reach compiler API.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadBoth();
    return () => {
      cancelled = true;
    };
  }, [code, lang, leftOpt, rightOpt, currentOpt, currentResult]);

  const stageMeta = COMPARE_STAGES.find((s) => s.id === stageId) || COMPARE_STAGES[3];
  const leftText = leftRes?.ok
    ? leftRes[stageMeta.field] || leftRes[stageId] || ''
    : '';
  const rightText = rightRes?.ok
    ? rightRes[stageMeta.field] || rightRes[stageId] || ''
    : '';

  const story = useMemo(
    () => buildStoryCards(leftRes, rightRes, leftOpt, rightOpt, interpreterResult),
    [leftRes, rightRes, leftOpt, rightOpt, interpreterResult]
  );

  return (
    <section aria-label="What changed story and diff" className="space-y-6">
      {/* 3 Big-Number Story Cards */}
      <div className="tile-sage p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="mono-label text-[#55635A]">
            Optimization Story · -{leftOpt} to -{rightOpt}
          </span>
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-[#55635A]">
            <button
              type="button"
              onClick={() => {
                setPredictOpen((v) => !v);
                setPrediction(null);
              }}
              className={`rounded-[8px] border px-2.5 py-1 transition-colors ${
                predictOpen
                  ? 'border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]'
                  : 'hairline-sage bg-[#F7F4EA] text-[#111A14] hover:bg-[#F1EDE0]'
              }`}
            >
              {predictOpen ? 'Hide challenge' : 'Predict first?'}
            </button>
            <span>Compare:</span>
            <select
              aria-label="Story left optimization level"
              value={leftOpt}
              onChange={(e) => setLeftOpt(e.target.value)}
              className="rounded-[8px] border hairline-sage bg-[#F7F4EA] px-2.5 py-1 text-[#111A14]"
            >
              {OPT_LEVELS.map((o) => (
                <option key={o.id} value={o.id}>
                  -{o.label}
                </option>
              ))}
            </select>
            <span>vs</span>
            <select
              aria-label="Story right optimization level"
              value={rightOpt}
              onChange={(e) => setRightOpt(e.target.value)}
              className="rounded-[8px] border hairline-sage bg-[#F7F4EA] px-2.5 py-1 text-[#111A14]"
            >
              {OPT_LEVELS.map((o) => (
                <option key={o.id} value={o.id}>
                  -{o.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading && (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-[12px] bg-[#C9D1BA]" />
            ))}
          </div>
        )}

        {!loading && error && (
          <p className="mt-3 font-sans text-base text-[#111A14]">
            Fix the compile error in your code to see what GCC changed between optimization levels.
          </p>
        )}

        {!loading && !error && story && predictOpen && (
          <div className="mt-4 rounded-[12px] border hairline-sage bg-[#F7F4EA] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="mono-label text-[#55635A]">Quick Prediction</span>
                <p className="mt-0.5 font-sans text-sm font-medium text-[#111A14]">
                  At -{rightOpt}, did GCC eliminate loops and solve the final answer before running?
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'yes', label: 'Yes — solved at compile time' },
                  { id: 'partial', label: 'Kept a loop, reduced code' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPrediction(opt.id)}
                    className={`rounded-[8px] border px-3 py-1.5 font-mono text-xs transition-colors ${
                      prediction === opt.id
                        ? 'border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]'
                        : 'border-[#CFCABA] bg-[#F1EDE0] text-[#111A14] hover:bg-[#DDE3D0]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            {prediction && (
              <p className="mt-2.5 border-t hairline-cream pt-2 font-sans text-xs text-[#55635A]">
                <strong className="text-[#111A14]">
                  {(prediction === 'yes') === story.solvedLabel.startsWith('Yes')
                    ? 'Correct:'
                    : 'Actual GCC result:'}
                </strong>{' '}
                Solved in advance = <strong>{story.solvedLabel}</strong> · Loop removed ={' '}
                <strong>{story.loopValue}</strong>.
              </p>
            )}
          </div>
        )}

        {!loading && !error && story && (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div
              onClick={(e) => {
                if (e.target.closest('button')) return;
                setStageId('assembly');
                setShowDiff(true);
              }}
              className="tile-pine flex cursor-pointer flex-col justify-between p-5 transition-colors hover:border-[#CDF25A]"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="mono-label text-[#F1EDE0]/70">01 · Instructions</span>
                <button
                  type="button"
                  onClick={() => {
                    setStageId('assembly');
                    setShowDiff(true);
                  }}
                  className="font-mono text-[11px] text-[#CDF25A] underline-offset-4 hover:underline"
                >
                  View diff -&gt;
                </button>
              </div>
              <div className="my-2 font-serif text-4xl italic text-[#CDF25A]">
                {story.leftAsm} -&gt; {story.rightAsm}
              </div>
              <p className="font-sans text-sm leading-relaxed text-[#F1EDE0]/85">
                <JargonText text={story.instrCaption} />
              </p>
            </div>

            <div
              onClick={(e) => {
                if (e.target.closest('button')) return;
                if (onJumpToFlowMap) onJumpToFlowMap(rightOpt);
                else {
                  setStageId('optimized');
                  setShowDiff(true);
                }
              }}
              className="tile-cream flex cursor-pointer flex-col justify-between p-5 transition-colors hover:border-[#0F2B21]"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="mono-label text-[#55635A]">{story.card2Label}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (onJumpToFlowMap) onJumpToFlowMap(rightOpt);
                    else {
                      setStageId('optimized');
                      setShowDiff(true);
                    }
                  }}
                  className="font-mono text-[11px] text-[#0F2B21] underline-offset-4 hover:underline"
                >
                  Flow map -&gt;
                </button>
              </div>
              <div className="my-2 font-serif text-4xl italic text-[#0F2B21]">
                {story.loopValue}
              </div>
              <p className="font-sans text-sm leading-relaxed text-[#55635A]">
                <JargonText text={story.loopCaption} />
              </p>
            </div>

            <div
              onClick={(e) => {
                if (e.target.closest('button')) return;
                setStageId('optimized');
                setShowDiff(true);
              }}
              className="tile-cream flex cursor-pointer flex-col justify-between p-5 transition-colors hover:border-[#0F2B21]"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="mono-label text-[#55635A]">03 · Solved in Advance?</span>
                <button
                  type="button"
                  onClick={() => {
                    setStageId('optimized');
                    setShowDiff(true);
                  }}
                  className="font-mono text-[11px] text-[#0F2B21] underline-offset-4 hover:underline"
                >
                  {beginnerMode ? 'Final steps diff ->' : 'GIMPLE diff ->'}
                </button>
              </div>
              <div className="my-2 font-serif text-3xl italic text-[#0F2B21]">
                {story.solvedLabel}
              </div>
              <p className="font-sans text-sm leading-relaxed text-[#55635A]">
                <JargonText text={story.solvedCaption} />
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Side-by-Side Diff Tile */}
      <div className="tile-cream overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 font-sans text-base text-[#111A14]">
            <span>Compare</span>
            <select
              aria-label="Comparison stage"
              value={stageId}
              onChange={(e) => setStageId(e.target.value)}
              className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-3 py-1.5 font-mono text-xs text-[#111A14]"
            >
              {COMPARE_STAGES.map((s) => (
                <option key={s.id} value={s.id}>
                  {beginnerMode ? s.friendlyLabel || s.label : s.label}
                </option>
              ))}
            </select>
            <span>at -{leftOpt} vs -{rightOpt}</span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-[#3A4740]">
              <span className="flex items-center gap-1.5">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-[#9E3F27] border-dashed bg-[#F3DFD9] text-[10px] font-bold text-[#9E3F27]">
                  -
                </span>
                removed (-O0)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-[#0F2B21] bg-[#E4EBD6] text-[10px] font-bold text-[#0F2B21]">
                  +
                </span>
                added (-{rightOpt})
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowDiff((v) => !v)}
              aria-expanded={showDiff}
              className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-3.5 py-1.5 font-mono text-xs text-[#111A14] hover:bg-[#DDE3D0]"
            >
              {showDiff ? 'Hide line-by-line diff' : 'Show line-by-line diff'}
            </button>
          </div>
        </div>

        {showDiff && (
          <>
            {loading && (
              <div className="space-y-3 border-t hairline-cream p-6">
                <p className="mono-label text-[#55635A]">Loading diff...</p>
                <div className="h-44 animate-pulse rounded bg-[#E6E0CE]" />
              </div>
            )}

            {!loading && error && (
              <div className="m-5 rounded-[10px] border border-[#CFCABA] border-l-4 border-l-[#C9573B] bg-[#F1EDE0] p-4">
                <pre className="whitespace-pre-wrap font-mono text-xs text-[#111A14]">{error}</pre>
              </div>
            )}

            {!loading && !error && (
              <div className="overflow-x-auto border-t hairline-cream">
                <ReactDiffViewer
                  oldValue={leftText}
                  newValue={rightText}
                  splitView
                  leftTitle={`${beginnerMode ? stageMeta.friendlyLabel || stageMeta.label : stageMeta.label} at -${leftOpt}`}
                  rightTitle={`${beginnerMode ? stageMeta.friendlyLabel || stageMeta.label : stageMeta.label} at -${rightOpt}`}
                  styles={DIFF_STYLES}
                  useDarkTheme={false}
                />
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
