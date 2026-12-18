import { useEffect, useMemo, useState } from 'react';
import ReactDiffViewerImport from 'react-diff-viewer-continued';
import { OPT_LEVELS, STAGES } from '../data/stages';
import { compileSource } from '../lib/api';
import { parseDotCfg } from '../lib/dotParser';
import { JargonText } from './JargonText';

const ReactDiffViewer = ReactDiffViewerImport?.default || ReactDiffViewerImport;

const COMPARE_STAGES = [
  ...STAGES.filter((s) => s.apiField).map((s) => ({
    id: s.id,
    label: s.title,
    field: s.id === 'disassembly' ? 'disassemblyNoBytes' : s.cleanField || s.apiField
  })),
  { id: 'optimized', label: 'Optimized GIMPLE', field: 'optimizedClean' }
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

function buildStoryCards(leftRes, rightRes, leftOpt, rightOpt) {
  if (!leftRes?.ok || !rightRes?.ok) return null;

  const leftAsm = leftRes.stats?.asmInstructions ?? 0;
  const rightAsm = rightRes.stats?.asmInstructions ?? 0;
  const leftBytes = leftRes.stats?.textBytes ?? leftRes.stats?.objectBytes ?? 0;
  const rightBytes = rightRes.stats?.textBytes ?? rightRes.stats?.objectBytes ?? 0;

  const pct = leftAsm > 0 ? Math.round(((leftAsm - rightAsm) / leftAsm) * 100) : 0;
  const instrCaption =
    pct > 0
      ? `Your program got ${pct}% shorter (${leftBytes} B -> ${rightBytes} B).`
      : pct < 0
        ? `Expanded ${Math.abs(pct)}% to unroll work for speed.`
        : `Same instruction count at -${leftOpt} and -${rightOpt}.`;

  const countLoops = (cfgObj) => {
    if (!cfgObj) return 0;
    let total = 0;
    for (const dot of Object.values(cfgObj)) {
      total += parseDotCfg(dot).loopCount;
    }
    return total;
  };

  const leftLoops = countLoops(leftRes.cfg);
  const rightLoops = countLoops(rightRes.cfg);
  let loopValue = 'No loops';
  let loopCaption = 'This program had no repeating loops to begin with.';
  if (leftLoops > 0 && rightLoops === 0) {
    loopValue = 'Yes';
    loopCaption = `GCC removed all ${leftLoops} repeating loop${leftLoops > 1 ? 's' : ''}.`;
  } else if (leftLoops > rightLoops) {
    loopValue = 'Partially';
    loopCaption = `Loops dropped from ${leftLoops} down to ${rightLoops}.`;
  } else if (leftLoops > 0) {
    loopValue = 'No';
    loopCaption = `Still has ${rightLoops} loop${rightLoops > 1 ? 's' : ''}, made faster inside.`;
  }

  const optText = rightRes.optimizedClean || rightRes.optimized || '';
  const constReturnMatch = optText.match(/main\s*\([^)]*\)\s*\{[\s\S]*?return\s+(-?\d+)\s*;/);
  const countCalls = (asm) => ((asm || '').match(/^\s*call\w*\b/gim) || []).length;
  const leftCalls = countCalls(leftRes.assemblyClean || leftRes.assembly);
  const rightCalls = countCalls(rightRes.assemblyClean || rightRes.assembly);

  let constValue = 'No';
  let constCaption = 'The CPU still computes the answer when the program runs.';
  if (constReturnMatch && rightLoops === 0 && rightCalls === 0) {
    constValue = `Yes (${constReturnMatch[1]})`;
    constCaption = `GCC worked out the answer (${constReturnMatch[1]}) before the program even runs.`;
  } else if (Object.keys(leftRes.cfg || {}).length > Object.keys(rightRes.cfg || {}).length || (leftCalls > rightCalls && rightCalls === 0)) {
    constValue = 'Inlined';
    constCaption = 'GCC copied a small helper function straight into main so no call is needed.';
  }

  return {
    leftAsm,
    rightAsm,
    instrCaption,
    loopValue,
    loopCaption,
    constValue,
    constCaption
  };
}

export function CompareTab({ code, lang, currentOpt, currentResult, beginnerMode }) {
  const [stageId, setStageId] = useState('assembly');
  const [leftOpt, setLeftOpt] = useState('O0');
  const [rightOpt, setRightOpt] = useState('O3');
  const [leftRes, setLeftRes] = useState(null);
  const [rightRes, setRightRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showDiff, setShowDiff] = useState(!beginnerMode);

  useEffect(() => {
    setShowDiff(!beginnerMode);
  }, [beginnerMode]);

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
    () => buildStoryCards(leftRes, rightRes, leftOpt, rightOpt),
    [leftRes, rightRes, leftOpt, rightOpt]
  );

  return (
    <section aria-label="What changed story and diff" className="space-y-6">
      {/* 3 Big-Number Story Cards */}
      <div className="tile-sage p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="mono-label text-[#55635A]">
            (What Changed?) Story from -{leftOpt} to -{rightOpt}
          </span>
          <div className="flex items-center gap-2 font-mono text-xs text-[#55635A]">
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

        {!loading && !error && story && (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="tile-pine flex flex-col justify-between p-5">
              <span className="mono-label text-[#F1EDE0]/70">(1) Instructions</span>
              <div className="my-2 font-serif text-4xl italic text-[#CDF25A]">
                {story.leftAsm} -&gt; {story.rightAsm}
              </div>
              <p className="font-sans text-sm leading-relaxed text-[#F1EDE0]/85">
                <JargonText text={story.instrCaption} />
              </p>
            </div>

            <div className="tile-cream flex flex-col justify-between p-5">
              <span className="mono-label text-[#55635A]">(2) Loop Removed?</span>
              <div className="my-2 font-serif text-4xl italic text-[#0F2B21]">
                {story.loopValue}
              </div>
              <p className="font-sans text-sm leading-relaxed text-[#55635A]">
                <JargonText text={story.loopCaption} />
              </p>
            </div>

            <div className="tile-cream flex flex-col justify-between p-5">
              <span className="mono-label text-[#55635A]">(3) Solved in Advance?</span>
              <div className="my-2 font-serif text-4xl italic text-[#0F2B21]">
                {story.constValue}
              </div>
              <p className="font-sans text-sm leading-relaxed text-[#55635A]">
                <JargonText text={story.constCaption} />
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
                  {s.label}
                </option>
              ))}
            </select>
            <span>at -{leftOpt} vs -{rightOpt}</span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-3 font-mono text-xs text-[#55635A]">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded border border-[#CFCABA] bg-[#F3DFD9]" />
                red = removed
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded border border-[#CFCABA] bg-[#E4EBD6]" />
                green = added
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
              <div className="code-scroll max-h-[500px] overflow-auto border-t hairline-cream">
                <ReactDiffViewer
                  oldValue={leftText}
                  newValue={rightText}
                  splitView
                  leftTitle={`${stageMeta.label} at -${leftOpt}`}
                  rightTitle={`${stageMeta.label} at -${rightOpt}`}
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
