import { TOKENS, getLineIdentity } from '../styles/tokens';
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { compileSource } from '../lib/api';
import { cleanGimpleLine, countLoopsInCfg } from '../lib/analysis';
import { parseDotCfg } from '../lib/dotParser';

function buildTravelOrder(graph) {
  if (!graph || !graph.nodes?.length) return [];
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const adj = new Map();
  for (const e of graph.edges) {
    if (!adj.has(e.source)) adj.set(e.source, []);
    adj.get(e.source).push(e);
  }

  const start = graph.nodes.find((n) => n.kind === 'entry') || graph.nodes[0];
  const points = [];
  let curr = start;
  const visitedEdges = new Set();

  for (let step = 0; step < 18 && curr; step += 1) {
    points.push({ x: curr.x, y: curr.y, width: curr.width, height: curr.height, id: curr.id });
    const outgoing = adj.get(curr.id) || [];
    if (outgoing.length === 0) break;
    // Prefer unvisited back-edge first to show loop cycling, then normal edges
    const pick =
      outgoing.find((e) => e.isBackEdge && !visitedEdges.has(e.id)) ||
      outgoing.find((e) => !visitedEdges.has(e.id)) ||
      outgoing[0];
    if (visitedEdges.has(pick.id) && pick.target === curr.id) break;
    visitedEdges.add(pick.id);
    curr = byId.get(pick.target);
    if (curr?.kind === 'exit') {
      points.push({ x: curr.x, y: curr.y, width: curr.width, height: curr.height, id: curr.id });
      break;
    }
  }
  return points;
}

function FlowMapSvg({
  graph,
  layerTag,
  selectedBlockKey,
  onSelectBlock,
  markerSuffix,
  travelDotPos,
  sourceCode = '',
  sharedWidth = null,
  sharedHeight = null
}) {
  if (!graph || graph.nodes.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-[12px] bg-[#0F2B21] p-6 text-center font-sans text-body text-[#F1EDE0]/80">
        This function was removed or combined into another function at this level.
      </div>
    );
  }

  if (graph.tooLarge) {
    return (
      <div className="flex min-h-[260px] flex-col items-center justify-center rounded-[12px] border border-[#CFCABA] bg-[#F7F4EA] p-6 text-center">
        <span className="mono-label text-[#55635A]">Simplified Summary</span>
        <p className="mt-1 font-serif text-h2 text-[#111A14]">
          Too many steps to draw clearly ({graph.nodes.length} boxes)
        </p>
        <p className="mt-2 max-w-md font-sans text-body text-[#55635A]">
          Flow map draws up to 40 boxes so every label stays large and readable. Try switching to -O2 or -O3 to let GCC simplify this function.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-3 font-mono text-label text-[#111A14]">
          <span className="tag-chip border hairline-cream bg-[#F1EDE0]">
            {graph.nodes.length} boxes
          </span>
          <span className="tag-chip border hairline-cream bg-[#F1EDE0]">
            {graph.loopCount} {graph.loopCount === 1 ? 'loop' : 'loops'}
          </span>
          <span className="tag-chip border hairline-cream bg-[#F1EDE0]">
            {graph.edges.length} arrows
          </span>
        </div>
      </div>
    );
  }

  const vw = sharedWidth || graph.width;
  const vh = sharedHeight || graph.height;
  const offsetX = (vw - graph.width) / 2;
  const offsetY = (vh - graph.height) / 2;

  return (
    <svg
      viewBox={`0 0 ${vw} ${vh}`}
      className="h-auto max-h-[540px] w-full select-none rounded-[12px] bg-[#0F2B21]"
      onClick={() => onSelectBlock(null)}
    >
      <defs>
        <marker
          id={`flow-arrow-cream-${markerSuffix}`}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#F1EDE0" />
        </marker>
        <marker
          id={`flow-arrow-lime-${markerSuffix}`}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#CDF25A" />
        </marker>
      </defs>

      <g transform={`translate(${offsetX}, ${offsetY})`}>

      {(() => {
        const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
        return graph.edges.map((edge, edgeIdx) => {
          const isHighlighted =
            selectedBlockKey === `${layerTag}::${edge.source}` ||
            selectedBlockKey === `${layerTag}::${edge.target}`;
          const pts = edge.points;
          let d = '';
          let labelPos = null;

          if (edge.isBackEdge && pts.length >= 2) {
            const p0 = pts[0];
            const pN = pts[pts.length - 1];
            const cx = Math.max(p0.x, pN.x) + 68;
            const cy = (p0.y + pN.y) / 2;
            d = `M ${p0.x} ${p0.y} Q ${cx} ${cy} ${pN.x} ${pN.y}`;
            labelPos = {
              x: 0.25 * p0.x + 0.5 * cx + 0.25 * pN.x,
              y: 0.25 * p0.y + 0.5 * cy + 0.25 * pN.y
            };
          } else if (pts.length >= 2) {
            d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
            const mid = pts[Math.floor(pts.length / 2)];
            const prev = pts[Math.max(0, Math.floor(pts.length / 2) - 1)];
            labelPos = {
              x: (mid.x + prev.x) / 2,
              y: (mid.y + prev.y) / 2
            };
          }

          const srcNode = nodeById.get(edge.source);
          const dstNode = nodeById.get(edge.target);
          let edgeLabel = edge.isBackEdge ? 'go back and repeat' : '';
          if (!edgeLabel && srcNode && dstNode?.shortLabel) {
            const bbMatch = dstNode.shortLabel.match(/^BB\s+(\d+)$/i);
            if (bbMatch) {
              const bbTag = `<bb ${bbMatch[1]}>`;
              const joined = (srcNode.lines || []).join('\n');
              const branchMatch = joined.match(
                /if\s*\([^)]+\)[\s\S]*?goto\s+(<bb\s+\d+>)[\s\S]*?else[\s\S]*?goto\s+(<bb\s+\d+>)/i
              );
              if (branchMatch) {
                if (branchMatch[1].replace(/\s+/g, ' ') === bbTag) edgeLabel = 'yes';
                else if (branchMatch[2].replace(/\s+/g, ' ') === bbTag) edgeLabel = 'no';
              }
            }
          }

          const pillW = edgeLabel === 'go back and repeat' ? 116 : 36;

          return (
            <g key={edge.id}>
              <motion.path
                d={d}
                fill="none"
                stroke={isHighlighted || edge.isBackEdge ? '#CDF25A' : '#F1EDE0'}
                strokeWidth={isHighlighted ? 2.5 : edge.isBackEdge ? 2 : 1.5}
                strokeDasharray={edge.isBackEdge ? '6 4' : undefined}
                initial={{ pathLength: edge.isBackEdge ? 1 : 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: isHighlighted || edge.isBackEdge ? 1 : 0.78 }}
                transition={{
                  delay: edgeIdx * 0.02,
                  duration: TOKENS.motion.slow,
                  ease: TOKENS.motion.ease
                }}
                markerEnd={
                  isHighlighted || edge.isBackEdge
                    ? `url(#flow-arrow-lime-${markerSuffix})`
                    : `url(#flow-arrow-cream-${markerSuffix})`
                }
              />
              {edgeLabel && labelPos && (
                <g transform={`translate(${labelPos.x}, ${labelPos.y})`}>
                  <rect
                    x={-pillW / 2}
                    y={-9}
                    width={pillW}
                    height={18}
                    rx={6}
                    fill="#0F2B21"
                    stroke={edge.isBackEdge || isHighlighted ? '#CDF25A' : 'rgba(241,237,224,0.35)'}
                    strokeWidth={1}
                  />
                  <text
                    x={0}
                    y={0.5}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={edge.isBackEdge || isHighlighted ? '#CDF25A' : '#F1EDE0'}
                    fontFamily={TOKENS.fonts.mono}
                    fontSize={TOKENS.fontSize.label}
                  >
                    {edgeLabel}
                  </text>
                </g>
              )}
            </g>
          );
        });
      })()}

      {graph.nodes.map((node, nodeIdx) => {
        const key = `${layerTag}::${node.id}`;
        const isSelected = selectedBlockKey === key;
        const isDotHere = travelDotPos?.id === node.id;
        const fill = isSelected ? '#CDF25A' : '#F7F4EA';
        const subText = node.friendlySubtitle || node.plainTitle;

        return (
          <motion.g
            key={key}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{
              delay: nodeIdx * 0.03,
              duration: TOKENS.motion.medium,
              ease: TOKENS.motion.ease
            }}
            transform={`translate(${node.x - node.width / 2}, ${node.y - node.height / 2})`}
            style={{ cursor: 'pointer' }}
            onClick={(e) => {
              e.stopPropagation();
              onSelectBlock({ key, layer: layerTag, node });
            }}
          >
            <rect
              width={node.width}
              height={node.height}
              rx={12}
              fill={fill}
              stroke={isDotHere ? '#CDF25A' : isSelected ? '#111A14' : '#0F2B21'}
              strokeWidth={isDotHere ? 3 : isSelected ? 2.5 : 1.5}
            />
            {node.kind === 'block' && (() => {
              const matchedLines = matchBlockToSourceLines(node, sourceCode);
              const primaryLine = matchedLines[0] || Number(String(node.id).replace(/\D/g, '')) || 1;
              const tone = getLineIdentity(primaryLine);
              return (
                <rect
                  x={2}
                  y={6}
                  width={4}
                  height={Math.max(12, node.height - 12)}
                  rx={2}
                  fill={tone.hex}
                />
              );
            })()}
            <text
              x={node.width / 2}
              y={node.height / 2 - 9}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#111A14"
              fontFamily={TOKENS.fonts.sans}
              fontSize={TOKENS.fontSize.small}
              fontWeight="600"
            >
              {node.plainTitle}
            </text>
            <text
              x={node.width / 2}
              y={node.height / 2 + 12}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#55635A"
              fontFamily={TOKENS.fonts.mono}
              fontSize={TOKENS.fontSize.label}
            >
              {subText}
            </text>
          </motion.g>
        );
      })}

      {/* Animated Road Traveler Dot positioned cleanly at box corner */}
      {travelDotPos && (
        <circle
          cx={travelDotPos.x + (travelDotPos.width || 140) / 2 - 10}
          cy={travelDotPos.y - (travelDotPos.height || 52) / 2 + 10}
          r={6}
          fill="#CDF25A"
          stroke="#0F2B21"
          strokeWidth={2}
          style={{
            transition:
              'cx 360ms cubic-bezier(0.2, 0.8, 0.2, 1), cy 360ms cubic-bezier(0.2, 0.8, 0.2, 1)'
          }}
        />
      )}
      </g>
    </svg>
  );
}

function matchBlockToSourceLines(blockNode, code) {
  if (!blockNode || !code || blockNode.kind === 'entry' || blockNode.kind === 'exit') return [];
  const srcLines = code.replace(/\r\n/g, '\n').split('\n');
  const cleanedLines = blockNode.lines.map(cleanGimpleLine);
  const blockText = cleanedLines.join(' ');
  const matched = [];

  const hasReturn = /\breturn\b/.test(blockText);
  const hasIf = /\bif\s*\(/.test(blockText);
  const assignedVars = [...blockText.matchAll(/\b([A-Za-z_]\w*)\s*=/g)].map((m) => m[1]);
  const tokens = new Set(assignedVars.filter((v) => !['temp', 't1', 't2'].includes(v)));

  srcLines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line || line === '{' || line === '}') return;
    if (hasReturn && /\breturn\b/.test(line)) {
      matched.push(idx + 1);
      return;
    }
    if (hasIf && (/\bif\s*\(/.test(line) || /\bfor\s*\(/.test(line) || /\bwhile\s*\(/.test(line))) {
      matched.push(idx + 1);
      return;
    }
    for (const tok of tokens) {
      if (new RegExp(`\\b${tok}\\b`).test(line)) {
        matched.push(idx + 1);
        return;
      }
    }
  });
  return matched;
}

export function GraphTab({ code, lang, optLevel, compileResult, loading, onHighlightSourceLines }) {
  const cfg = compileResult?.ok ? compileResult.cfg : null;
  const fnNames = useMemo(() => (cfg ? Object.keys(cfg) : []), [cfg]);

  const [selectedFn, setSelectedFn] = useState('');
  const [o0Result, setO0Result] = useState(null);
  const [o3PreviewResult, setO3PreviewResult] = useState(null);
  const [viewMode, setViewMode] = useState(optLevel === 'O0' ? 'before' : 'both');
  const [loadingO0, setLoadingO0] = useState(false);
  const [loadingO3Preview, setLoadingO3Preview] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState(null);
  const [showRawInspector, setShowRawInspector] = useState(false);
  const [roadPlaying, setRoadPlaying] = useState(true);
  const [travelIdx, setTravelIdx] = useState(0);

  useEffect(() => {
    setViewMode(optLevel === 'O0' ? 'before' : 'both');
  }, [optLevel]);

  const compareO3InO0 = optLevel === 'O0' && viewMode !== 'before';

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const effectiveFn = useMemo(() => {
    if (fnNames.length === 0) return '';
    if (selectedFn && fnNames.includes(selectedFn)) return selectedFn;
    return fnNames.includes('main') ? 'main' : fnNames[0];
  }, [fnNames, selectedFn]);

  useEffect(() => {
    setSelectedBlock(null);
    setTravelIdx(0);
    onHighlightSourceLines?.([]);
  }, [effectiveFn, onHighlightSourceLines]);

  useEffect(() => {
    if (!onHighlightSourceLines) return;
    if (!selectedBlock?.node) {
      onHighlightSourceLines([]);
      return;
    }
    onHighlightSourceLines(matchBlockToSourceLines(selectedBlock.node, code));
  }, [selectedBlock, code, onHighlightSourceLines]);

  useEffect(() => {
    let cancelled = false;
    if (optLevel === 'O0') {
      if (compileResult?.ok) setO0Result(compileResult);
      if (!compareO3InO0 || !code.trim()) return undefined;
      setLoadingO3Preview(true);
      compileSource({ code, lang, optLevel: 'O3' })
        .then((res) => {
          if (!cancelled) setO3PreviewResult(res);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoadingO3Preview(false);
        });
      return () => {
        cancelled = true;
      };
    }
    if (!code.trim()) return undefined;

    async function loadO0() {
      setLoadingO0(true);
      try {
        const res = await compileSource({ code, lang, optLevel: 'O0' });
        if (!cancelled) setO0Result(res);
      } catch {
        // Non-fatal
      } finally {
        if (!cancelled) setLoadingO0(false);
      }
    }

    loadO0();
    return () => {
      cancelled = true;
    };
  }, [optLevel, code, lang, compileResult, compareO3InO0]);

  const activeGraph = useMemo(() => {
    if (!cfg || !effectiveFn || !cfg[effectiveFn]) return null;
    return parseDotCfg(cfg[effectiveFn]);
  }, [cfg, effectiveFn]);

  useEffect(() => {
    if (!activeGraph?.nodes?.length) return;
    const picked =
      activeGraph.nodes.find((n) => n.plainTitle === 'CHECK') ||
      activeGraph.nodes.find((n) => n.plainTitle === 'REPEAT') ||
      activeGraph.nodes.find((n) => n.plainTitle === 'RETURN') ||
      activeGraph.nodes.find((n) => n.kind === 'block') ||
      activeGraph.nodes[0];
    if (picked) {
      setSelectedBlock({ key: `${optLevel}::${picked.id}`, layer: optLevel, node: picked });
    }
  }, [activeGraph, optLevel]);

  const o0Graph = useMemo(() => {
    if (optLevel === 'O0') return activeGraph;
    if (!o0Result?.ok || !effectiveFn || !o0Result.cfg?.[effectiveFn]) return null;
    return parseDotCfg(o0Result.cfg[effectiveFn]);
  }, [optLevel, activeGraph, o0Result, effectiveFn]);

  const o3PreviewGraph = useMemo(() => {
    if (optLevel !== 'O0' || !compareO3InO0) return null;
    if (!o3PreviewResult?.ok || !effectiveFn || !o3PreviewResult.cfg?.[effectiveFn]) return null;
    return parseDotCfg(o3PreviewResult.cfg[effectiveFn]);
  }, [optLevel, compareO3InO0, o3PreviewResult, effectiveFn]);

  const travelPathActive = useMemo(() => buildTravelOrder(activeGraph), [activeGraph]);
  const travelPathO0 = useMemo(() => buildTravelOrder(o0Graph), [o0Graph]);
  const travelPathO3Preview = useMemo(() => buildTravelOrder(o3PreviewGraph), [o3PreviewGraph]);

  useEffect(() => {
    if (!roadPlaying || prefersReduced) return undefined;
    const maxLen = Math.max(travelPathActive.length, travelPathO0.length);
    if (maxLen <= 1) return undefined;
    const id = setInterval(() => {
      setTravelIdx((prev) => prev + 1);
    }, 650);
    return () => clearInterval(id);
  }, [roadPlaying, prefersReduced, travelPathActive.length, travelPathO0.length]);

  if (loading) {
    return (
      <section aria-label="Program flow map" className="tile-cream space-y-3 p-6">
        <p className="mono-label text-[#55635A]">Building Flow map...</p>
        <div className="h-48 animate-pulse rounded-[12px] bg-[#E6E0CE]" />
      </section>
    );
  }

  if (compileResult && !compileResult.ok) {
    return (
      <section aria-label="Program flow map" className="tile-cream border-l-4 border-l-[#C9573B] p-6">
        <p className="mono-label text-[#111A14]">Cannot draw Flow map yet</p>
        <p className="mt-2 font-sans text-body text-[#55635A]">
          Fix the compile error in your code first, then GCC will generate the flow steps for each function.
        </p>
      </section>
    );
  }

  if (!cfg || fnNames.length === 0 || !activeGraph) {
    return (
      <section aria-label="Program flow map" className="tile-cream p-10 text-center">
        <p className="font-serif text-h2 text-[#111A14]">Flow map unavailable for this code.</p>
        <p className="mt-2 font-sans text-body text-[#55635A]">
          GCC did not emit basic-block flow data for this snippet. Try compiling one of the built-in examples.
        </p>
      </section>
    );
  }

  const loopWord = activeGraph.loopCount === 1 ? 'loop' : 'loops';
  const decisionWord = activeGraph.decisionCount === 1 ? 'decision' : 'decisions';

  const compareGraph =
    optLevel === 'O0' ? (compareO3InO0 ? o3PreviewGraph : null) : o0Graph;
  const o0TotalLoops = o0Result?.ok ? countLoopsInCfg(o0Result.cfg) : activeGraph.loopCount;
  const activeTotalLoops = countLoopsInCfg(cfg);

  let twoLevelCaption = `At -${optLevel}: ${activeGraph.loopCount} ${loopWord} and ${activeGraph.decisionCount} ${decisionWord} in ${effectiveFn}.`;
  if (optLevel !== 'O0' && o0Graph) {
    const o0LoopWord = o0Graph.loopCount === 1 ? 'loop' : 'loops';
    const o0DecWord = o0Graph.decisionCount === 1 ? 'decision' : 'decisions';
    let summaryNote = '';
    if (o0Graph.loopCount > activeGraph.loopCount && activeGraph.loopCount === 0) {
      summaryNote = ' GCC removed the loop.';
    } else if (o0Graph.nodes.length > activeGraph.nodes.length) {
      summaryNote = ` Steps dropped from ${o0Graph.nodes.length} to ${activeGraph.nodes.length}.`;
    } else if (activeGraph.nodes.length > o0Graph.nodes.length) {
      summaryNote = ` GCC expanded ${o0Graph.nodes.length} steps to ${activeGraph.nodes.length} for speed.`;
    }
    twoLevelCaption = `At -O0: ${o0Graph.loopCount} ${o0LoopWord} and ${o0Graph.decisionCount} ${o0DecWord}. At -${optLevel}: ${activeGraph.loopCount} ${loopWord} and ${activeGraph.decisionCount} ${decisionWord}.${summaryNote}`;
  } else if (optLevel === 'O0' && compareGraph) {
    const o3LoopWord = compareGraph.loopCount === 1 ? 'loop' : 'loops';
    const o3DecWord = compareGraph.decisionCount === 1 ? 'decision' : 'decisions';
    const removedNote =
      activeGraph.loopCount > compareGraph.loopCount && compareGraph.loopCount === 0
        ? ' GCC removed the loop.'
        : '';
    twoLevelCaption = `At -O0: ${activeGraph.loopCount} ${loopWord} and ${activeGraph.decisionCount} ${decisionWord}. At -O3: ${compareGraph.loopCount} ${o3LoopWord} and ${compareGraph.decisionCount} ${o3DecWord}.${removedNote}`;
  } else if (fnNames.length > 1 && o0TotalLoops !== activeTotalLoops) {
    twoLevelCaption += ` (${activeTotalLoops} program loops total).`;
  }

  const activeDot =
    !prefersReduced && travelPathActive.length > 0
      ? travelPathActive[travelIdx % travelPathActive.length]
      : null;
  const o0Dot =
    !prefersReduced && travelPathO0.length > 0
      ? travelPathO0[travelIdx % travelPathO0.length]
      : null;
  const o3PreviewDot =
    !prefersReduced && travelPathO3Preview.length > 0
      ? travelPathO3Preview[travelIdx % travelPathO3Preview.length]
      : null;
  const currentDotNode = activeDot
    ? activeGraph.nodes.find((n) => n.id === activeDot.id)
    : null;

  return (
    <section aria-label="Program flow map" className="space-y-6">
      <div className="tile-cream flex flex-wrap items-center justify-between gap-4 px-5 py-3.5">
        <span className="mono-label text-[#4A5A50]">Control flow</span>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Flow map comparison mode"
            className="inline-flex rounded-[10px] border hairline-cream bg-[#F1EDE0] p-0.5 font-mono text-label"
          >
            {[
              { id: 'before', label: 'Before' },
              { id: 'after', label: 'After' },
              { id: 'both', label: 'Both' }
            ].map((m) => {
              const selected = viewMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setViewMode(m.id)}
                  className={`rounded-[8px] px-3 py-1 transition-colors ${
                    selected
                      ? 'bg-[#0F2B21] text-[#CDF25A]'
                      : 'text-[#4A5A50] hover:text-[#111A14]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {!prefersReduced && (
            <>
              <button
                type="button"
                onClick={() => setRoadPlaying((v) => !v)}
                className="rounded-[10px] border border-[#0F2B21] bg-[#0F2B21] px-3.5 py-2 font-mono text-label text-[#CDF25A] hover:bg-[#194032]"
              >
                {roadPlaying ? 'Pause dot' : 'Play dot'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoadPlaying(false);
                  setTravelIdx((v) => v + 1);
                }}
                className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3 py-2 font-mono text-label text-[#111A14] hover:bg-[#F1EDE0]"
              >
                Step dot
              </button>
            </>
          )}

          {fnNames.length > 1 && (
            <div
              role="tablist"
              aria-label="Choose function flow map"
              className="inline-flex flex-wrap items-center gap-1 rounded-[10px] border hairline-sage bg-[#F7F4EA] p-1"
            >
              {fnNames.map((fn) => {
                const isActive = fn === effectiveFn;
                return (
                  <button
                    key={fn}
                    role="tab"
                    type="button"
                    aria-selected={isActive}
                    onClick={() => {
                      setSelectedFn(fn);
                      setSelectedBlock(null);
                      setTravelIdx(0);
                    }}
                    className={`rounded-[8px] px-3 py-1 font-mono text-label transition-colors ${
                      isActive
                        ? 'bg-[#0F2B21] text-[#CDF25A]'
                        : 'text-[#55635A] hover:bg-[#F1EDE0] hover:text-[#111A14]'
                    }`}
                  >
                    {fn}()
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <p className="sr-only">
        {`Flow map for ${effectiveFn}: ${twoLevelCaption}`}
      </p>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {(() => {
            const leftCmp = optLevel === 'O0' ? activeGraph : o0Graph;
            const rightCmp = optLevel === 'O0' ? o3PreviewGraph : activeGraph;
            const sharedW = Math.max(leftCmp?.width || 0, rightCmp?.width || 0, activeGraph.width || 440);
            const sharedH = Math.max(leftCmp?.height || 0, rightCmp?.height || 0, activeGraph.height || 380);

            if (viewMode === 'before') {
              return (
                <div className="tile-cream p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="mono-label text-[#55635A]">
                      {effectiveFn}() at -O0 ({(optLevel === 'O0' ? activeGraph : o0Graph)?.nodes.length ?? 0} steps)
                    </span>
                    <div className="flex items-center gap-3">
                      {currentDotNode && (
                        <span className="tag-chip border hairline-cream bg-[#F1EDE0] text-[#111A14]">
                          Dot at: {currentDotNode.plainTitle}
                        </span>
                      )}
                      <span className="mono-label text-[#55635A]">Dashed lime arrow = loop</span>
                    </div>
                  </div>
                  {optLevel !== 'O0' && loadingO0 ? (
                    <div className="h-64 animate-pulse rounded-[12px] bg-[#E6E0CE]" />
                  ) : (
                    <FlowMapSvg
                      graph={optLevel === 'O0' ? activeGraph : o0Graph}
                      layerTag="O0"
                      sourceCode={code}
                      selectedBlockKey={selectedBlock?.key || null}
                      onSelectBlock={setSelectedBlock}
                      markerSuffix="single-o0"
                      travelDotPos={optLevel === 'O0' ? activeDot : o0Dot}
                    />
                  )}
                </div>
              );
            }

            if (viewMode === 'after') {
              const afterGraph = optLevel === 'O0' ? o3PreviewGraph : activeGraph;
              const afterTag = optLevel === 'O0' ? 'O3' : optLevel;
              return (
                <div className="tile-cream p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="mono-label text-[#111A14]">
                      {effectiveFn}() at -{afterTag} ({afterGraph?.nodes.length ?? '...'} steps)
                    </span>
                    {currentDotNode && (
                      <span className="tag-chip border hairline-cream bg-[#F1EDE0] text-[#111A14]">
                        Dot at: {currentDotNode.plainTitle}
                      </span>
                    )}
                  </div>
                  {optLevel === 'O0' && loadingO3Preview ? (
                    <div className="h-64 animate-pulse rounded-[12px] bg-[#E6E0CE]" />
                  ) : (
                    <FlowMapSvg
                      graph={afterGraph}
                      layerTag={afterTag}
                      sourceCode={code}
                      selectedBlockKey={selectedBlock?.key || null}
                      onSelectBlock={setSelectedBlock}
                      markerSuffix="single-after"
                      travelDotPos={optLevel === 'O0' ? o3PreviewDot : activeDot}
                    />
                  )}
                </div>
              );
            }

            if (optLevel === 'O0') {
              return (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="tile-cream flex flex-col p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="mono-label text-[#55635A]">Without optimization (-O0)</span>
                      <span className="tag-chip border hairline-cream text-[#55635A]">
                        {activeGraph.nodes.length} steps
                      </span>
                    </div>
                    <FlowMapSvg
                      graph={activeGraph}
                      layerTag="O0"
                      sourceCode={code}
                      selectedBlockKey={selectedBlock?.key || null}
                      onSelectBlock={setSelectedBlock}
                      markerSuffix="left"
                      travelDotPos={activeDot}
                      sharedWidth={sharedW}
                      sharedHeight={sharedH}
                    />
                  </div>

                  <div className="tile-cream flex flex-col p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="mono-label text-[#111A14]">Optimized (-O3)</span>
                      <span className="tag-chip border border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]">
                        {o3PreviewGraph ? `${o3PreviewGraph.nodes.length} steps` : '...'}
                      </span>
                    </div>
                    {loadingO3Preview ? (
                      <div className="h-64 animate-pulse rounded-[12px] bg-[#E6E0CE]" />
                    ) : (
                      <FlowMapSvg
                        graph={o3PreviewGraph}
                        layerTag="O3"
                        sourceCode={code}
                        selectedBlockKey={selectedBlock?.key || null}
                        onSelectBlock={setSelectedBlock}
                        markerSuffix="right"
                        travelDotPos={o3PreviewDot}
                        sharedWidth={sharedW}
                        sharedHeight={sharedH}
                      />
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="tile-cream flex flex-col p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="mono-label text-[#55635A]">Without optimization (-O0)</span>
                    <span className="tag-chip border hairline-cream text-[#55635A]">
                      {o0Graph ? `${o0Graph.nodes.length} steps` : '...'}
                    </span>
                  </div>
                  {loadingO0 ? (
                    <div className="h-64 animate-pulse rounded-[12px] bg-[#E6E0CE]" />
                  ) : (
                    <FlowMapSvg
                      graph={o0Graph}
                      layerTag="O0"
                      sourceCode={code}
                      selectedBlockKey={selectedBlock?.key || null}
                      onSelectBlock={setSelectedBlock}
                      markerSuffix="left"
                      travelDotPos={o0Dot}
                      sharedWidth={sharedW}
                      sharedHeight={sharedH}
                    />
                  )}
                </div>

                <div className="tile-cream flex flex-col p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="mono-label text-[#111A14]">Current (-{optLevel})</span>
                    <span className="tag-chip border border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]">
                      {activeGraph.nodes.length} steps
                    </span>
                  </div>
                  <FlowMapSvg
                    graph={activeGraph}
                    layerTag={optLevel}
                    sourceCode={code}
                    selectedBlockKey={selectedBlock?.key || null}
                    onSelectBlock={setSelectedBlock}
                    markerSuffix="right"
                    travelDotPos={activeDot}
                    sharedWidth={sharedW}
                    sharedHeight={sharedH}
                  />
                </div>
              </div>
            );
          })()}

          <div className="tile-cream px-5 py-3.5">
            <p className="font-sans text-body text-[#111A14]">
              {twoLevelCaption}
            </p>
            <p className="mt-1 font-mono text-label text-[#4A5A50]">
              Boxes = step sequences · Solid arrow = next step (yes / no) · Dashed arrow = repeat loop
            </p>
          </div>
        </div>

        {/* Selected Box Inspector Tile */}
        <aside
          aria-label="Selected step inspector"
          className="tile-cream flex flex-col overflow-hidden lg:col-span-4"
        >
          <div className="border-b hairline-cream px-5 py-4">
            <span className="mono-label text-[#4A5A50]">Inspector</span>
            <h3 className="mt-1 flex flex-wrap items-baseline gap-2 font-serif text-h2 text-[#111A14]">
              <span>{selectedBlock ? selectedBlock.node.plainTitle : 'Click a box'}</span>
              {selectedBlock && selectedBlock.node.shortLabel && (
                <span className="font-mono text-label text-[#4A5A50]">
                  {selectedBlock.node.shortLabel.replace(/^BB\s+(\d+)$/i, 'Step $1')}
                </span>
              )}
            </h3>
            {selectedBlock && (
              <p className="mt-1.5 font-sans text-body text-[#55635A]">
                {selectedBlock.node.plainSummary}
              </p>
            )}
          </div>

          {selectedBlock ? (
            <div className="flex-1 overflow-x-auto p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="mono-label text-[#4A5A50]">
                  Steps · −{selectedBlock.layer}
                </span>
                <div
                  role="group"
                  aria-label="Inspector view"
                  className="inline-flex rounded-[8px] border hairline-cream bg-[#F1EDE0] p-0.5 font-mono text-label"
                >
                  <button
                    type="button"
                    aria-pressed={!showRawInspector}
                    onClick={() => setShowRawInspector(false)}
                    className={`rounded-[6px] px-2 py-0.5 ${
                      !showRawInspector ? 'bg-[#0F2B21] text-[#CDF25A]' : 'text-[#4A5A50]'
                    }`}
                  >
                    Guide
                  </button>
                  <button
                    type="button"
                    aria-pressed={showRawInspector}
                    onClick={() => setShowRawInspector(true)}
                    className={`rounded-[6px] px-2 py-0.5 ${
                      showRawInspector ? 'bg-[#0F2B21] text-[#CDF25A]' : 'text-[#4A5A50]'
                    }`}
                  >
                    Raw
                  </button>
                </div>
              </div>
              <pre className="mt-3 whitespace-pre-wrap font-mono text-code leading-relaxed text-[#111A14]">
                {(showRawInspector
                  ? selectedBlock.node.lines
                  : selectedBlock.node.lines.map(cleanGimpleLine).filter(Boolean)
                ).join('\n')}
              </pre>
            </div>
          ) : (
            <div className="flex flex-1 flex-col justify-center p-6 text-center">
              <p className="font-serif text-h3 text-[#111A14]">
                Pick any box on the Flow map.
              </p>
              <p className="mt-2 font-sans text-body text-[#55635A]">
                You will see the exact steps inside that box and what role it plays in your program.
              </p>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
