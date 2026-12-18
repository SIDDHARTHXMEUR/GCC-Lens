import { useEffect, useMemo, useState } from 'react';
import { compileSource } from '../lib/api';
import { cleanGimpleLine } from '../lib/analysis';
import { parseDotCfg } from '../lib/dotParser';
import { JargonText } from './JargonText';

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
  travelDotPos
}) {
  if (!graph || graph.nodes.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-[12px] bg-[#0F2B21] p-6 text-center font-sans text-base text-[#F1EDE0]/80">
        This function was removed or combined into another function at this level.
      </div>
    );
  }

  if (graph.tooLarge) {
    return (
      <div className="flex h-64 items-center justify-center rounded-[12px] border border-[#CFCABA] bg-[#F7F4EA] p-6 text-center">
        <div>
          <p className="font-serif text-2xl text-[#111A14]">
            Too many steps to draw clearly ({graph.nodes.length} boxes)
          </p>
          <p className="mt-2 font-sans text-base text-[#55635A]">
            Flow map renders up to 40 boxes so every label stays large and readable. Try -O2 or -O3, or pick a smaller function.
          </p>
        </div>
      </div>
    );
  }

  return (
    <svg
      viewBox={`0 0 ${graph.width} ${graph.height}`}
      className="h-auto max-h-[500px] w-full select-none rounded-[12px] bg-[#0F2B21]"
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

      {graph.edges.map((edge) => {
        const isHighlighted =
          selectedBlockKey === `${layerTag}::${edge.source}` ||
          selectedBlockKey === `${layerTag}::${edge.target}`;
        const pts = edge.points;
        let d = '';
        if (edge.isBackEdge && pts.length >= 2) {
          const p0 = pts[0];
          const pN = pts[pts.length - 1];
          const cx = Math.max(p0.x, pN.x) + 68;
          const cy = (p0.y + pN.y) / 2;
          d = `M ${p0.x} ${p0.y} Q ${cx} ${cy} ${pN.x} ${pN.y}`;
        } else if (pts.length >= 2) {
          d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
        }

        return (
          <path
            key={edge.id}
            d={d}
            fill="none"
            stroke={isHighlighted || edge.isBackEdge ? '#CDF25A' : '#F1EDE0'}
            strokeWidth={isHighlighted ? 2.5 : edge.isBackEdge ? 2 : 1.5}
            strokeOpacity={isHighlighted ? 1 : 0.78}
            strokeDasharray={edge.isBackEdge ? '6 4' : undefined}
            markerEnd={
              isHighlighted || edge.isBackEdge
                ? `url(#flow-arrow-lime-${markerSuffix})`
                : `url(#flow-arrow-cream-${markerSuffix})`
            }
          />
        );
      })}

      {graph.nodes.map((node) => {
        const key = `${layerTag}::${node.id}`;
        const isSelected = selectedBlockKey === key;
        const isDotHere = travelDotPos?.id === node.id;
        const fill = isSelected ? '#CDF25A' : '#F7F4EA';
        const subText =
          node.kind === 'block'
            ? `${node.shortLabel} · ${node.instructionCount} ${node.instructionCount === 1 ? 'step' : 'steps'}`
            : node.shortLabel;

        return (
          <g
            key={key}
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
            <text
              x={node.width / 2}
              y={node.height / 2 - 8}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#111A14"
              fontFamily='"Inter Tight", system-ui, sans-serif'
              fontSize="15"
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
              fontFamily='"IBM Plex Mono", ui-monospace, monospace'
              fontSize="11.5"
            >
              {subText}
            </text>
          </g>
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
          style={{ transition: 'cx 0.45s ease-out, cy 0.45s ease-out' }}
        />
      )}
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

function Layered3DFlowMap({
  o0Graph,
  optGraph,
  optTag,
  selectedBlockKey,
  onSelectBlock,
  loadingOpt,
  o0Dot,
  optDot
}) {
  const [tiltX, setTiltX] = useState(48);
  const [rotZ, setRotZ] = useState(-14);
  const [layerGap, setLayerGap] = useState(95);
  const [dragging, setDragging] = useState(false);
  const [dragOrigin, setDragOrigin] = useState(null);

  const removedCount = useMemo(() => {
    if (!o0Graph || !optGraph) return 0;
    return Math.max(0, o0Graph.nodes.length - optGraph.nodes.length);
  }, [o0Graph, optGraph]);

  const survivingKinds = useMemo(() => {
    if (!optGraph) return new Set();
    return new Set(optGraph.nodes.map((n) => n.plainTitle));
  }, [optGraph]);

  if (!o0Graph || o0Graph.tooLarge || optGraph?.tooLarge) {
    return (
      <div className="tile-cream p-8 text-center">
        <p className="font-serif text-xl text-[#111A14]">
          3D Layers supports functions up to 40 blocks.
        </p>
      </div>
    );
  }

  return (
    <div className="tile-cream space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="mono-label text-[#55635A]">
            3D Architectural Stack · Drag to Orbit
          </span>
          {optGraph && (
            <span className="tag-chip border hairline-cream bg-[#DDE3D0] text-[#0F2B21]">
              {removedCount > 0
                ? `${removedCount} steps removed in -${optTag}`
                : `${optGraph.nodes.length} steps in -${optTag}`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 font-mono text-[11px] text-[#55635A]">
            <span>Spread</span>
            <input
              type="range"
              aria-label="3D layer separation"
              min={40}
              max={150}
              value={layerGap}
              onChange={(e) => setLayerGap(Number(e.target.value))}
              className="w-20 accent-[#0F2B21]"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setTiltX(48);
              setRotZ(-14);
              setLayerGap(95);
            }}
            className="rounded-[8px] border hairline-cream bg-[#F1EDE0] px-2.5 py-1 font-mono text-[11px] text-[#111A14] hover:bg-[#DDE3D0]"
          >
            Reset angle
          </button>
        </div>
      </div>

      {/* Interactive 3D Viewport */}
      <div
        onPointerDown={(e) => {
          setDragging(true);
          setDragOrigin({ x: e.clientX, y: e.clientY, tiltX, rotZ });
        }}
        onPointerMove={(e) => {
          if (!dragging || !dragOrigin) return;
          const dx = e.clientX - dragOrigin.x;
          const dy = e.clientY - dragOrigin.y;
          setRotZ(Math.max(-45, Math.min(45, dragOrigin.rotZ + dx * 0.25)));
          setTiltX(Math.max(15, Math.min(68, dragOrigin.tiltX - dy * 0.22)));
        }}
        onPointerUp={() => setDragging(false)}
        onPointerLeave={() => setDragging(false)}
        style={{ perspective: '1200px' }}
        className={`relative flex min-h-[470px] items-center justify-center overflow-hidden rounded-[12px] bg-[#0F2B21] p-6 select-none ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div
          style={{
            transformStyle: 'preserve-3d',
            transform: `rotateX(${tiltX}deg) rotateZ(${rotZ}deg)`,
            transition: dragging ? 'none' : 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)'
          }}
          className="relative w-full max-w-[440px]"
        >
          {/* Vertical 3D Alignment Pillars */}
          <div
            style={{
              transform: `translateZ(0px)`,
              height: `${layerGap * 2}px`
            }}
            className="pointer-events-none absolute inset-x-10 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          >
            <div className="flex h-full justify-between px-6">
              <span className="h-full border-l border-dashed border-[#F1EDE0]/25" />
              <span className="h-full border-l border-dashed border-[#CDF25A]/40" />
              <span className="h-full border-l border-dashed border-[#F1EDE0]/25" />
            </div>
          </div>

          {/* Top Plane: -O0 Unoptimized */}
          <div
            style={{
              transform: `translateZ(${layerGap}px)`,
              transformStyle: 'preserve-3d'
            }}
            className="rounded-[12px] border border-[#F1EDE0]/35 bg-[#133629]/90 p-3"
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[#F1EDE0]/80">
                Top Plane · -O0 ({o0Graph.nodes.length} steps)
              </span>
              <span className="font-mono text-[10px] text-[#F1EDE0]/55">
                faded = removed
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {o0Graph.nodes.map((node) => {
                const key = `O0::${node.id}`;
                const isSelected = selectedBlockKey === key;
                const survived = survivingKinds.has(node.plainTitle);
                const isDot = o0Dot?.id === node.id;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectBlock({ key, layer: 'O0', node });
                    }}
                    className={`rounded-[8px] border px-2 py-2 text-left transition-all ${
                      isSelected
                        ? 'border-[#CDF25A] bg-[#CDF25A] text-[#111A14]'
                        : survived
                          ? 'border-[#CFCABA] bg-[#F7F4EA] text-[#111A14] hover:border-[#CDF25A]'
                          : 'border-dashed border-[#C9573B]/70 bg-[#183E30] text-[#F1EDE0]/50 hover:opacity-90'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-sans text-xs font-semibold leading-none">
                        {node.plainTitle}
                      </span>
                      {isDot && (
                        <span className="h-2 w-2 rounded-full bg-[#CDF25A] ring-1 ring-[#0F2B21]" />
                      )}
                    </div>
                    <div className="mt-1 font-mono text-[10px] opacity-75">
                      {node.shortLabel}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Plane: Optimized Level */}
          <div
            style={{
              transform: `translateZ(-${layerGap}px)`,
              transformStyle: 'preserve-3d'
            }}
            className="mt-2 rounded-[12px] border-2 border-[#CDF25A]/75 bg-[#0C221A]/95 p-3"
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[#CDF25A]">
                Bottom Plane · -{optTag} ({optGraph ? `${optGraph.nodes.length} steps` : '...'})
              </span>
            </div>
            {loadingOpt || !optGraph ? (
              <div className="h-16 animate-pulse rounded-[8px] bg-[#1A3F31]" />
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {optGraph.nodes.map((node) => {
                  const key = `${optTag}::${node.id}`;
                  const isSelected = selectedBlockKey === key;
                  const isDot = optDot?.id === node.id;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectBlock({ key, layer: optTag, node });
                      }}
                      className={`rounded-[8px] border px-2 py-2 text-left transition-all ${
                        isSelected
                          ? 'border-[#111A14] bg-[#CDF25A] text-[#111A14]'
                          : 'border-[#CFCABA] bg-[#F7F4EA] text-[#111A14] hover:border-[#CDF25A]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-sans text-xs font-semibold leading-none">
                          {node.plainTitle}
                        </span>
                        {isDot && (
                          <span className="h-2 w-2 rounded-full bg-[#CDF25A] ring-1 ring-[#0F2B21]" />
                        )}
                      </div>
                      <div className="mt-1 font-mono text-[10px] text-[#55635A]">
                        {node.shortLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function GraphTab({ code, lang, optLevel, compileResult, loading, onHighlightSourceLines }) {
  const cfg = compileResult?.ok ? compileResult.cfg : null;
  const fnNames = useMemo(() => (cfg ? Object.keys(cfg) : []), [cfg]);

  const [selectedFn, setSelectedFn] = useState('');
  const [viewMode, setViewMode] = useState('2d');
  const [o0Result, setO0Result] = useState(null);
  const [o3PreviewResult, setO3PreviewResult] = useState(null);
  const [compareO3InO0, setCompareO3InO0] = useState(false);
  const [loadingO0, setLoadingO0] = useState(false);
  const [loadingO3Preview, setLoadingO3Preview] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState(null);
  const [showRawInspector, setShowRawInspector] = useState(false);
  const [roadPlaying, setRoadPlaying] = useState(true);
  const [travelIdx, setTravelIdx] = useState(0);

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const effectiveFn = useMemo(() => {
    if (fnNames.length === 0) return '';
    return selectedFn && fnNames.includes(selectedFn) ? selectedFn : fnNames[0];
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
      if ((!compareO3InO0 && viewMode !== '3d') || !code.trim()) return undefined;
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
  }, [optLevel, code, lang, compileResult, compareO3InO0, viewMode]);

  const activeGraph = useMemo(() => {
    if (!cfg || !effectiveFn || !cfg[effectiveFn]) return null;
    return parseDotCfg(cfg[effectiveFn]);
  }, [cfg, effectiveFn]);

  const o0Graph = useMemo(() => {
    if (optLevel === 'O0') return activeGraph;
    if (!o0Result?.ok || !effectiveFn || !o0Result.cfg?.[effectiveFn]) return null;
    return parseDotCfg(o0Result.cfg[effectiveFn]);
  }, [optLevel, activeGraph, o0Result, effectiveFn]);

  const o3PreviewGraph = useMemo(() => {
    if (optLevel !== 'O0' || (!compareO3InO0 && viewMode !== '3d')) return null;
    if (!o3PreviewResult?.ok || !effectiveFn || !o3PreviewResult.cfg?.[effectiveFn]) return null;
    return parseDotCfg(o3PreviewResult.cfg[effectiveFn]);
  }, [optLevel, compareO3InO0, viewMode, o3PreviewResult, effectiveFn]);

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
        <p className="mt-2 font-sans text-base text-[#55635A]">
          Fix the compile error in your code first, then GCC will generate the flow steps for each function.
        </p>
      </section>
    );
  }

  if (!cfg || fnNames.length === 0 || !activeGraph) {
    return (
      <section aria-label="Program flow map" className="tile-cream p-10 text-center">
        <p className="font-serif text-2xl text-[#111A14]">Flow map unavailable for this code.</p>
        <p className="mt-2 font-sans text-base text-[#55635A]">
          GCC did not emit basic-block flow data for this snippet. Try compiling one of the built-in examples.
        </p>
      </section>
    );
  }

  const loopWord = activeGraph.loopCount === 1 ? 'loop' : 'loops';
  const decisionWord = activeGraph.decisionCount === 1 ? 'decision' : 'decisions';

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
      {/* Plain-English Legend Sage Tile */}
      <div className="tile-sage flex flex-wrap items-center justify-between gap-4 px-6 py-5">
        <div className="max-w-3xl">
          <span className="mono-label text-[#55635A]">Control Flow Map</span>
          <p className="mt-1 font-serif text-2xl text-[#111A14]">
            <JargonText text="Each box is a step. Arrows show where the program can go next. An arrow pointing back up means a loop." />
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!prefersReduced && (
            <div
              role="group"
              aria-label="Flow map view mode"
              className="inline-flex rounded-[10px] border hairline-sage bg-[#F7F4EA] p-0.5"
            >
              {[
                { id: '2d', label: '2D Flat' },
                { id: '3d', label: '3D Layers' }
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id)}
                  aria-pressed={viewMode === m.id}
                  className={`rounded-[8px] px-3 py-1.5 font-mono text-xs transition-colors ${
                    viewMode === m.id
                      ? 'bg-[#0F2B21] text-[#CDF25A]'
                      : 'text-[#55635A] hover:text-[#111A14]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}

          {optLevel === 'O0' && viewMode === '2d' && (
            <button
              type="button"
              onClick={() => setCompareO3InO0((v) => !v)}
              className={`rounded-[10px] border px-3.5 py-2 font-mono text-xs transition-colors ${
                compareO3InO0
                  ? 'border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]'
                  : 'border-[#C5CCB6] bg-[#F7F4EA] text-[#111A14] hover:bg-[#F1EDE0]'
              }`}
            >
              {compareO3InO0 ? 'Hide -O3 compare' : 'Compare -O0 vs -O3'}
            </button>
          )}

          {!prefersReduced && (
            <>
              <button
                type="button"
                onClick={() => setRoadPlaying((v) => !v)}
                className="rounded-[10px] border border-[#0F2B21] bg-[#0F2B21] px-3.5 py-2 font-mono text-xs text-[#CDF25A] hover:bg-[#194032]"
              >
                {roadPlaying ? 'Pause dot' : 'Play dot'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoadPlaying(false);
                  setTravelIdx((v) => v + 1);
                }}
                className="rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3 py-2 font-mono text-xs text-[#111A14] hover:bg-[#F1EDE0]"
              >
                Step dot
              </button>
            </>
          )}

          {fnNames.length > 1 && (
            <label className="flex items-center gap-2">
              <span className="mono-label text-[#55635A]">Function</span>
              <select
                aria-label="Select function"
                value={effectiveFn}
                title={effectiveFn}
                onChange={(e) => {
                  setSelectedFn(e.target.value);
                  setSelectedBlock(null);
                  setTravelIdx(0);
                }}
                className="max-w-[240px] truncate rounded-[10px] border hairline-sage bg-[#F7F4EA] px-3 py-2 font-mono text-xs text-[#111A14]"
              >
                {fnNames.map((fn) => (
                  <option key={fn} value={fn}>
                    {fn}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {/* Caption comparing O0 vs selected optimization level */}
      {optLevel !== 'O0' && (
        <div className="tile-cream flex flex-wrap items-center justify-between gap-2 px-6 py-3.5">
          <span className="font-sans text-base font-medium text-[#111A14]">
            {loadingO0
              ? 'Loading the -O0 baseline map for comparison...'
              : o0Graph
                ? o0Graph.nodes.length > activeGraph.nodes.length
                  ? `At -O0 there are ${o0Graph.nodes.length} steps. At -${optLevel} GCC reduced them to ${activeGraph.nodes.length}.`
                  : o0Graph.nodes.length < activeGraph.nodes.length
                    ? `At -O0 there are ${o0Graph.nodes.length} steps. At -${optLevel} GCC expanded them to ${activeGraph.nodes.length} for speed.`
                    : `Both -O0 and -${optLevel} have ${activeGraph.nodes.length} steps.`
                : `At -${optLevel} there are ${activeGraph.nodes.length} steps.`}
          </span>
          <span className="mono-label text-[#55635A]">Click any box to inspect it</span>
        </div>
      )}

      {/* Flow Map Canvas(es) + Side Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {viewMode === '3d' && !prefersReduced ? (
            <Layered3DFlowMap
              o0Graph={optLevel === 'O0' ? activeGraph : o0Graph}
              optGraph={optLevel === 'O0' ? o3PreviewGraph : activeGraph}
              optTag={optLevel === 'O0' ? 'O3' : optLevel}
              selectedBlockKey={selectedBlock?.key || null}
              onSelectBlock={setSelectedBlock}
              loadingOpt={optLevel === 'O0' ? loadingO3Preview : loadingO0}
              o0Dot={optLevel === 'O0' ? activeDot : o0Dot}
              optDot={optLevel === 'O0' ? o3PreviewDot : activeDot}
            />
          ) : optLevel === 'O0' && !compareO3InO0 ? (
            <div className="tile-cream p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="mono-label text-[#55635A]">
                  {effectiveFn} at -O0 ({activeGraph.nodes.length} steps)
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
              <FlowMapSvg
                graph={activeGraph}
                layerTag="O0"
                selectedBlockKey={selectedBlock?.key || null}
                onSelectBlock={setSelectedBlock}
                markerSuffix="single"
                travelDotPos={activeDot}
              />
            </div>
          ) : optLevel === 'O0' && compareO3InO0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="tile-cream p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="mono-label text-[#55635A]">Without optimization (-O0)</span>
                  <span className="tag-chip border hairline-cream text-[#55635A]">
                    {activeGraph.nodes.length} steps
                  </span>
                </div>
                <FlowMapSvg
                  graph={activeGraph}
                  layerTag="O0"
                  selectedBlockKey={selectedBlock?.key || null}
                  onSelectBlock={setSelectedBlock}
                  markerSuffix="left"
                  travelDotPos={activeDot}
                />
              </div>

              <div className="tile-cream p-4">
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
                    selectedBlockKey={selectedBlock?.key || null}
                    onSelectBlock={setSelectedBlock}
                    markerSuffix="right"
                    travelDotPos={o3PreviewDot}
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="tile-cream p-4">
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
                    selectedBlockKey={selectedBlock?.key || null}
                    onSelectBlock={setSelectedBlock}
                    markerSuffix="left"
                    travelDotPos={o0Dot}
                  />
                )}
              </div>

              <div className="tile-cream p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="mono-label text-[#111A14]">Current (-{optLevel})</span>
                  <span className="tag-chip border border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]">
                    {activeGraph.nodes.length} steps
                  </span>
                </div>
                <FlowMapSvg
                  graph={activeGraph}
                  layerTag={optLevel}
                  selectedBlockKey={selectedBlock?.key || null}
                  onSelectBlock={setSelectedBlock}
                  markerSuffix="right"
                  travelDotPos={activeDot}
                />
              </div>
            </div>
          )}

          <div className="tile-cream px-5 py-3.5">
            <p className="font-sans text-base text-[#111A14]">
              This program has <strong>{activeGraph.loopCount}</strong> {loopWord} and{' '}
              <strong>{activeGraph.decisionCount}</strong> {decisionWord} (at -{optLevel}).
            </p>
          </div>
        </div>

        {/* Selected Box Inspector Tile */}
        <aside
          aria-label="Selected step inspector"
          className="tile-cream flex flex-col overflow-hidden lg:col-span-4"
        >
          <div className="border-b hairline-cream px-5 py-4">
            <span className="mono-label text-[#55635A]">(Step Inspector)</span>
            <h3 className="mt-1 font-serif text-2xl text-[#111A14]">
              {selectedBlock
                ? `${selectedBlock.node.plainTitle} (${selectedBlock.node.shortLabel})`
                : 'Click a box'}
            </h3>
            {selectedBlock && (
              <p className="mt-1.5 font-sans text-base text-[#55635A]">
                {selectedBlock.node.plainSummary}
              </p>
            )}
          </div>

          {selectedBlock ? (
            <div className="code-scroll flex-1 overflow-auto p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="mono-label text-[#55635A]">
                  Steps inside this box (-{selectedBlock.layer}):
                </span>
                <button
                  type="button"
                  onClick={() => setShowRawInspector((v) => !v)}
                  className="rounded-[8px] border hairline-cream bg-[#F1EDE0] px-2.5 py-1 font-mono text-[11px] text-[#55635A] hover:text-[#111A14]"
                >
                  {showRawInspector ? 'Simple view' : 'Raw GIMPLE'}
                </button>
              </div>
              <pre className="mt-3 whitespace-pre-wrap font-mono text-[13px] leading-relaxed text-[#111A14]">
                {(showRawInspector
                  ? selectedBlock.node.lines
                  : selectedBlock.node.lines.map(cleanGimpleLine)
                ).join('\n')}
              </pre>
            </div>
          ) : (
            <div className="flex flex-1 flex-col justify-center p-6 text-center">
              <p className="font-serif text-xl text-[#111A14]">
                Pick any box on the Flow map.
              </p>
              <p className="mt-2 font-sans text-base text-[#55635A]">
                You will see the exact steps inside that box and what role it plays in your program.
              </p>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
