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
    field: s.cleanField || s.apiField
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

function summarizeComparison(leftRes, rightRes, leftOpt, rightOpt) {
  if (!leftRes?.ok || !rightRes?.ok) return null;

  const leftAsm = leftRes.stats?.asmInstructions ?? 0;
  const rightAsm = rightRes.stats?.asmInstructions ?? 0;
  const leftBytes = leftRes.stats?.objectBytes ?? 0;
  const rightBytes = rightRes.stats?.objectBytes ?? 0;

  const sentences = [];
  if (leftAsm > 0) {
    const pct = Math.round(((leftAsm - rightAsm) / leftAsm) * 100);
    if (pct > 0) {
      sentences.push(`Your program got ${pct}% shorter (${leftAsm} -> ${rightAsm} instructions).`);
    } else if (pct < 0) {
      sentences.push(
        `GCC expanded the code by ${Math.abs(pct)}% (${leftAsm} -> ${rightAsm} instructions) to make it run faster.`
      );
    } else {
      sentences.push(`Both -${leftOpt} and -${rightOpt} produced ${rightAsm} assembly instructions.`);
    }
  }

  // Count loops in CFG across functions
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
  const leftFns = Object.keys(leftRes.cfg || {}).length;
  const rightFns = Object.keys(rightRes.cfg || {}).length;

  const countCalls = (asm) => ((asm || '').match(/^\s*call\w*\b/gim) || []).length;
  const leftCalls = countCalls(leftRes.assemblyClean || leftRes.assembly);
  const rightCalls = countCalls(rightRes.assemblyClean || rightRes.assembly);

  // Detect constant-folded main
  const optText = rightRes.optimizedClean || rightRes.optimized || '';
  const constReturnMatch = optText.match(/main\s*\([^)]*\)\s*\{[\s\S]*?return\s+(-?\d+)\s*;/);

  if (leftLoops > 0 && rightLoops === 0) {
    if (constReturnMatch) {
      sentences.push(
        `GCC removed the loop. It worked out the answer (${constReturnMatch[1]}) before the program even runs.`
      );
    } else {
      sentences.push('GCC removed the loop by unrolling or simplifying the repetition.');
    }
  } else if (constReturnMatch && leftAsm > rightAsm && rightCalls === 0) {
    sentences.push(
      `GCC worked out the final answer (${constReturnMatch[1]}) at compile time before the program runs.`
    );
  }

  if (leftFns > rightFns || (leftCalls > rightCalls && rightCalls === 0)) {
    sentences.push(
      'A helper function call disappeared because GCC inlined it (copied the code straight in).'
    );
  }

  const byteDiff = rightBytes - leftBytes;
  const sizeNote =
    byteDiff === 0
      ? `Object file size stayed ${rightBytes} bytes.`
      : `Object file size changed from ${leftBytes} B to ${rightBytes} B (${byteDiff > 0 ? '+' : ''}${byteDiff} B).`;

  return {
    leftAsm,
    rightAsm,
    leftBytes,
    rightBytes,
    sentences,
    sizeNote
  };
}

export function CompareTab({ code, lang, currentOpt, currentResult }) {
  const [stageId, setStageId] = useState('assembly');
  const [leftOpt, setLeftOpt] = useState('O0');
  const [rightOpt, setRightOpt] = useState('O3');
  const [leftRes, setLeftRes] = useState(null);
  const [rightRes, setRightRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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

  const summary = useMemo(
    () => summarizeComparison(leftRes, rightRes, leftOpt, rightOpt),
    [leftRes, rightRes, leftOpt, rightOpt]
  );

  return (
    <section aria-label="What changed comparison" className="space-y-6">
      {/* Plain-English Summary Card */}
      <div className="tile-sage px-6 py-5">
        <span className="mono-label text-[#55635A]">(What Changed?) Plain-English Summary</span>
        {loading && (
          <div className="mt-3 space-y-2">
            <div className="h-5 w-2/3 animate-pulse rounded bg-[#C9D1BA]" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-[#C9D1BA]" />
          </div>
        )}
        {!loading && error && (
          <p className="mt-2 font-sans text-base text-[#111A14]">
            Fix the compile error in your code to compare optimization levels.
          </p>
        )}
        {!loading && !error && summary && (
          <div className="mt-2 space-y-2">
            <h2 className="font-serif text-3xl leading-snug text-[#111A14]">
              <JargonText text={summary.sentences.join(' ')} />
            </h2>
            <p className="font-mono text-xs text-[#55635A]">
              -{leftOpt}: {summary.leftAsm} instructions · -{rightOpt}: {summary.rightAsm} instructions · {summary.sizeNote}
            </p>
          </div>
        )}
      </div>

      {/* Side-by-Side Diff Tile */}
      <div className="tile-cream overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b hairline-cream px-5 py-4">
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
            <span>at</span>
            <select
              aria-label="Left optimization level"
              value={leftOpt}
              onChange={(e) => setLeftOpt(e.target.value)}
              className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-3 py-1.5 font-mono text-xs text-[#111A14]"
            >
              {OPT_LEVELS.map((o) => (
                <option key={o.id} value={o.id}>
                  -{o.label}
                </option>
              ))}
            </select>
            <span>vs</span>
            <select
              aria-label="Right optimization level"
              value={rightOpt}
              onChange={(e) => setRightOpt(e.target.value)}
              className="rounded-[10px] border hairline-cream bg-[#F1EDE0] px-3 py-1.5 font-mono text-xs text-[#111A14]"
            >
              {OPT_LEVELS.map((o) => (
                <option key={o.id} value={o.id}>
                  -{o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-4 font-mono text-xs text-[#55635A]">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded border border-[#CFCABA] bg-[#F3DFD9]" />
              red = removed
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded border border-[#CFCABA] bg-[#E4EBD6]" />
              green = added
            </span>
          </div>
        </div>

        {loading && (
          <div className="space-y-3 p-6">
            <p className="mono-label text-[#55635A]">Comparing -{leftOpt} and -{rightOpt}...</p>
            <div className="h-44 animate-pulse rounded bg-[#E6E0CE]" />
          </div>
        )}

        {!loading && error && (
          <div className="m-5 rounded-[10px] border border-[#CFCABA] border-l-4 border-l-[#C9573B] bg-[#F1EDE0] p-4">
            <pre className="whitespace-pre-wrap font-mono text-xs text-[#111A14]">{error}</pre>
          </div>
        )}

        {!loading && !error && (
          <div className="code-scroll max-h-[520px] overflow-auto border-t hairline-cream">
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
      </div>
    </section>
  );
}
