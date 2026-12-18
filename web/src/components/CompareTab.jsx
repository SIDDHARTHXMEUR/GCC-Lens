import { useEffect, useState } from 'react';
import ReactDiffViewerImport from 'react-diff-viewer-continued';
import { OPT_LEVELS, STAGES } from '../data/stages';
import { compileSource } from '../lib/api';

const ReactDiffViewer = ReactDiffViewerImport?.default || ReactDiffViewerImport;

const COMPARE_STAGES = [
  ...STAGES.filter((s) => s.apiField).map((s) => ({
    id: s.id,
    label: `(${s.num}) ${s.title}`,
    field: s.apiField
  })),
  { id: 'optimized', label: '(03+) Optimized GIMPLE', field: 'optimized' }
];

const DIFF_STYLES = {
  variables: {
    light: {
      diffViewerBackground: '#F6F3E8',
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
      gutterColor: '#5E6A60',
      addedGutterColor: '#14301F',
      removedGutterColor: '#7B3423',
      codeFoldContentColor: '#5E6A60'
    }
  },
  diffContainer: {
    fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
    fontSize: '12px',
    lineHeight: '1.55'
  },
  line: {
    padding: '1px 8px'
  }
};

export function CompareTab({ code, lang, currentOpt, currentResult }) {
  const [stageId, setStageId] = useState('assembly');
  const [leftOpt, setLeftOpt] = useState('O0');
  const [rightOpt, setRightOpt] = useState(currentOpt === 'O0' ? 'O3' : currentOpt);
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
  const leftText = leftRes?.ok ? leftRes[stageMeta.field] || '' : '';
  const rightText = rightRes?.ok ? rightRes[stageMeta.field] || '' : '';

  return (
    <section aria-label="Side by side optimization comparison" className="tile-cream overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b hairline-cream px-5 py-4">
        <div>
          <span className="mono-label text-[#5E6A60]">(Compare) Side-by-Side Diff</span>
          <h2 className="mt-0.5 font-serif text-2xl text-[#111A14]">
            Optimization level comparison
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2">
            <span className="mono-label text-[#5E6A60]">Stage</span>
            <select
              aria-label="Comparison stage"
              value={stageId}
              onChange={(e) => setStageId(e.target.value)}
              className="rounded-[10px] border hairline-cream bg-[#EFEBDD] px-3 py-1.5 font-mono text-xs text-[#111A14]"
            >
              {COMPARE_STAGES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2">
            <span className="mono-label text-[#5E6A60]">Left</span>
            <select
              aria-label="Left optimization level"
              value={leftOpt}
              onChange={(e) => setLeftOpt(e.target.value)}
              className="rounded-[10px] border hairline-cream bg-[#EFEBDD] px-3 py-1.5 font-mono text-xs text-[#111A14]"
            >
              {OPT_LEVELS.map((o) => (
                <option key={o.id} value={o.id}>
                  -{o.label}
                </option>
              ))}
            </select>
          </label>

          <span className="font-mono text-xs text-[#5E6A60]">vs</span>

          <label className="flex items-center gap-2">
            <span className="mono-label text-[#5E6A60]">Right</span>
            <select
              aria-label="Right optimization level"
              value={rightOpt}
              onChange={(e) => setRightOpt(e.target.value)}
              className="rounded-[10px] border hairline-cream bg-[#EFEBDD] px-3 py-1.5 font-mono text-xs text-[#111A14]"
            >
              {OPT_LEVELS.map((o) => (
                <option key={o.id} value={o.id}>
                  -{o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {loading && (
        <div className="px-5 py-6">
          <p className="mono-label text-[#5E6A60]">Waking the compiler for comparison...</p>
          <div className="mt-3 h-[2px] w-full bg-[#CFCABA]">
            <div className="h-full w-1/3 animate-pulse bg-[#C6F24E]" />
          </div>
        </div>
      )}

      {!loading && error && (
        <div className="m-5 rounded-[10px] border border-[#CFCABA] border-l-4 border-l-[#F0552D] bg-[#EFEBDD] p-4">
          <pre className="whitespace-pre-wrap font-mono text-xs text-[#111A14]">{error}</pre>
        </div>
      )}

      {!loading && !error && (
        <div className="code-scroll max-h-[520px] overflow-auto border-t hairline-cream">
          <ReactDiffViewer
            oldValue={leftText}
            newValue={rightText}
            splitView
            leftTitle={`${stageMeta.label} — -${leftOpt}`}
            rightTitle={`${stageMeta.label} — -${rightOpt}`}
            styles={DIFF_STYLES}
            useDarkTheme={false}
          />
        </div>
      )}
    </section>
  );
}
