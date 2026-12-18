import { Component, useEffect, useMemo, useState } from 'react';
import { compileSource } from '../lib/api';
import { parseDotCfg } from '../lib/dotParser';
import { GraphScene3D } from './GraphScene3D';

class WebGLErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function SvgGraphLayer({
  graph,
  layerTag,
  offsetY = 0,
  selectedBlockKey,
  onSelectBlock,
  onHoverBlock,
  matchedKeys,
  fadeUnmatched = false
}) {
  const connected = useMemo(() => {
    const set = new Set();
    if (!selectedBlockKey) return set;
    const [tag, nodeId] = selectedBlockKey.split('::');
    if (tag !== layerTag) return set;
    for (const e of graph.edges) {
      if (e.source === nodeId) set.add(e.target);
      if (e.target === nodeId) set.add(e.source);
    }
    return set;
  }, [selectedBlockKey, layerTag, graph.edges]);

  return (
    <g transform={`translate(0, ${offsetY})`}>
      {graph.edges.map((edge) => {
        const isHighlighted =
          selectedBlockKey === `${layerTag}::${edge.source}` ||
          selectedBlockKey === `${layerTag}::${edge.target}`;
        const pts = edge.points;
        let d = '';
        if (edge.isBackEdge && pts.length >= 2) {
          const p0 = pts[0];
          const pN = pts[pts.length - 1];
          const dx = 56;
          const cx = Math.max(p0.x, pN.x) + dx;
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
            stroke={isHighlighted ? '#C6F24E' : '#EFEBDD'}
            strokeWidth={isHighlighted ? 2.2 : 1.2}
            strokeOpacity={isHighlighted ? 1 : 0.7}
            strokeDasharray={edge.isBackEdge ? '5 4' : undefined}
            markerEnd={isHighlighted ? 'url(#arrow-lime)' : 'url(#arrow-cream)'}
          />
        );
      })}

      {graph.nodes.map((node) => {
        const key = `${layerTag}::${node.id}`;
        const isSelected = selectedBlockKey === key;
        const isConnected = connected.has(node.id);
        const isFaded = fadeUnmatched && matchedKeys && !matchedKeys.has(node.shortLabel);
        const fill = isSelected ? '#C6F24E' : isConnected ? '#DFF78F' : '#EFEBDD';

        return (
          <g
            key={key}
            transform={`translate(${node.x - node.width / 2}, ${node.y - node.height / 2})`}
            style={{ cursor: 'pointer', opacity: isFaded ? 0.28 : 1 }}
            onClick={(e) => {
              e.stopPropagation();
              onSelectBlock({ key, layer: layerTag === 'o0' ? 'O0' : 'current', node });
            }}
            onMouseEnter={(e) => onHoverBlock(node, e.clientX, e.clientY)}
            onMouseLeave={() => onHoverBlock(null)}
          >
            <rect
              width={node.width}
              height={node.height}
              rx={node.kind === 'block' ? 6 : 12}
              fill={fill}
              stroke={isSelected ? '#111A14' : '#264532'}
              strokeWidth={isSelected ? 2 : 1}
            />
            <text
              x={node.width / 2}
              y={node.height / 2 - 4}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#111A14"
              fontFamily='"IBM Plex Mono", ui-monospace, monospace'
              fontSize="12"
              fontWeight="600"
            >
              {node.shortLabel}
            </text>
            <text
              x={node.width / 2}
              y={node.height / 2 + 12}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#5E6A60"
              fontFamily='"IBM Plex Mono", ui-monospace, monospace'
              fontSize="10"
            >
              {node.kind === 'block' ? `${node.instructionCount} ops` : node.kind}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function GraphCanvas2D({
  graph,
  o0Graph,
  layered,
  optLevel,
  selectedBlockKey,
  onSelectBlock,
  onHoverBlock,
  matchedKeys
}) {
  const gap = 52;
  const totalWidth = Math.max(graph.width, layered && o0Graph ? o0Graph.width : 0);
  const o0Height = layered && o0Graph ? o0Graph.height : 0;
  const totalHeight = layered && o0Graph ? o0Height + gap + graph.height : graph.height;
  const mainOffsetY = layered && o0Graph ? o0Height + gap : 0;

  const crossLinks = useMemo(() => {
    if (!layered || !o0Graph) return [];
    const mainByLabel = new Map(graph.nodes.map((n) => [n.shortLabel, n]));
    const links = [];
    for (const o0Node of o0Graph.nodes) {
      const target = mainByLabel.get(o0Node.shortLabel);
      if (target) {
        links.push({
          key: `${o0Node.id}-${target.id}`,
          x1: o0Node.x,
          y1: o0Node.y + o0Node.height / 2,
          x2: target.x,
          y2: mainOffsetY + target.y - target.height / 2
        });
      }
    }
    return links;
  }, [layered, o0Graph, graph.nodes, mainOffsetY]);

  return (
    <svg
      viewBox={`0 0 ${totalWidth} ${totalHeight}`}
      className="h-full w-full select-none bg-[#14301F]"
      onClick={() => onSelectBlock(null)}
    >
      <defs>
        <marker
          id="arrow-cream"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#EFEBDD" />
        </marker>
        <marker
          id="arrow-lime"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#C6F24E" />
        </marker>
      </defs>

      {layered && o0Graph && (
        <>
          <text
            x={16}
            y={20}
            fill="#EFEBDD"
            fillOpacity="0.65"
            fontFamily='"IBM Plex Mono", ui-monospace, monospace'
            fontSize="11"
          >
            LAYER 1: -O0 (BASELINE)
          </text>
          <line
            x1={16}
            y1={o0Height + gap / 2}
            x2={totalWidth - 16}
            y2={o0Height + gap / 2}
            stroke="#EFEBDD"
            strokeOpacity="0.18"
          />
          <text
            x={16}
            y={mainOffsetY + 20}
            fill="#C6F24E"
            fontFamily='"IBM Plex Mono", ui-monospace, monospace'
            fontSize="11"
          >
            LAYER 2: -{optLevel} (CURRENT)
          </text>
          {crossLinks.map((l) => (
            <line
              key={l.key}
              x1={l.x1}
              y1={l.y1}
              x2={l.x2}
              y2={l.y2}
              stroke="#EFEBDD"
              strokeOpacity="0.24"
              strokeDasharray="3 4"
            />
          ))}
          <SvgGraphLayer
            graph={o0Graph}
            layerTag="o0"
            offsetY={0}
            selectedBlockKey={selectedBlockKey}
            onSelectBlock={onSelectBlock}
            onHoverBlock={onHoverBlock}
            matchedKeys={matchedKeys}
            fadeUnmatched
          />
        </>
      )}

      <SvgGraphLayer
        graph={graph}
        layerTag="main"
        offsetY={mainOffsetY}
        selectedBlockKey={selectedBlockKey}
        onSelectBlock={onSelectBlock}
        onHoverBlock={onHoverBlock}
      />
    </svg>
  );
}

export function GraphTab({ code, lang, optLevel, compileResult, loading }) {
  const cfg = compileResult?.ok ? compileResult.cfg : null;
  const fnNames = useMemo(() => (cfg ? Object.keys(cfg) : []), [cfg]);

  const [selectedFn, setSelectedFn] = useState('');
  const [mode, setMode] = useState('3d');
  const [layered, setLayered] = useState(false);
  const [o0Result, setO0Result] = useState(null);
  const [loadingO0, setLoadingO0] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState(null);
  const [hovered, setHovered] = useState(null);
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => {
    if (fnNames.length === 0) {
      setSelectedFn('');
      return;
    }
    setSelectedFn((prev) => (prev && fnNames.includes(prev) ? prev : fnNames[0]));
    setSelectedBlock(null);
  }, [fnNames]);

  useEffect(() => {
    let cancelled = false;
    if (!layered || optLevel === 'O0') {
      if (optLevel === 'O0' && compileResult?.ok) {
        setO0Result(compileResult);
      }
      return undefined;
    }

    async function fetchBaseline() {
      setLoadingO0(true);
      try {
        const res = await compileSource({ code, lang, optLevel: 'O0' });
        if (!cancelled) setO0Result(res);
      } catch {
        // Keep previous if network fails
      } finally {
        if (!cancelled) setLoadingO0(false);
      }
    }

    fetchBaseline();
    return () => {
      cancelled = true;
    };
  }, [layered, optLevel, code, lang, compileResult]);

  const activeGraph = useMemo(() => {
    if (!cfg || !selectedFn || !cfg[selectedFn]) return null;
    return parseDotCfg(cfg[selectedFn]);
  }, [cfg, selectedFn]);

  const o0Graph = useMemo(() => {
    if (!layered || !o0Result?.ok || !selectedFn || !o0Result.cfg?.[selectedFn]) {
      return null;
    }
    return parseDotCfg(o0Result.cfg[selectedFn]);
  }, [layered, o0Result, selectedFn]);

  const matchedKeys = useMemo(() => {
    if (!activeGraph) return new Set();
    return new Set(activeGraph.nodes.map((n) => n.shortLabel));
  }, [activeGraph]);

  const removedCount = useMemo(() => {
    if (!layered || !o0Graph || !activeGraph) return 0;
    return Math.max(0, o0Graph.nodes.length - activeGraph.nodes.length);
  }, [layered, o0Graph, activeGraph]);

  function handleHover(node, x, y) {
    if (!node) {
      setHovered(null);
      return;
    }
    setHovered({ node, x, y });
  }

  if (loading) {
    return (
      <section className="tile-cream p-6">
        <p className="mono-label text-[#5E6A60]">Waking the compiler...</p>
      </section>
    );
  }

  if (!cfg || fnNames.length === 0) {
    return (
      <section className="tile-cream p-10 text-center">
        <p className="font-serif text-xl text-[#111A14]">
          No control-flow graph available yet.
        </p>
        <p className="mt-1 font-sans text-sm text-[#5E6A60]">
          Compile valid C or C++ code to explore its basic blocks in 2D and 3D.
        </p>
      </section>
    );
  }

  if (activeGraph?.tooLarge) {
    return (
      <section className="tile-cream p-8">
        <span className="mono-label text-[#5E6A60]">(Graph) Size Limit</span>
        <h2 className="mt-1 font-serif text-2xl text-[#111A14]">
          Function &ldquo;{selectedFn}&rdquo; has {activeGraph.nodes.length} basic blocks
        </h2>
        <p className="mt-2 font-sans text-sm text-[#5E6A60]">
          To keep the interactive model fast and readable, functions with more than 60 blocks are not rendered in the graph view. Try a smaller function or enable optimization.
        </p>
      </section>
    );
  }

  const fallback2D = (
    <GraphCanvas2D
      graph={activeGraph}
      o0Graph={o0Graph}
      layered={layered}
      optLevel={optLevel}
      selectedBlockKey={selectedBlock?.key || null}
      onSelectBlock={setSelectedBlock}
      onHoverBlock={handleHover}
      matchedKeys={matchedKeys}
    />
  );

  return (
    <section aria-label="Control flow graph viewer" className="space-y-4">
      {/* Control Header Tile */}
      <div className="tile-cream flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div>
          <span className="mono-label text-[#5E6A60]">(Graph) Control Flow Model</span>
          <p className="mt-1 font-serif text-base text-[#111A14]">
            Each box is a straight run of code. Each line is a jump. A loop appears as a cycle.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {fnNames.length > 1 && (
            <label className="flex items-center gap-2">
              <span className="mono-label text-[#5E6A60]">Fn</span>
              <select
                aria-label="Select function"
                value={selectedFn}
                onChange={(e) => {
                  setSelectedFn(e.target.value);
                  setSelectedBlock(null);
                }}
                className="rounded-[10px] border hairline-cream bg-[#EFEBDD] px-3 py-1.5 font-mono text-xs text-[#111A14]"
              >
                {fnNames.map((fn) => (
                  <option key={fn} value={fn}>
                    {fn}
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Layered Optimization View toggle */}
          <button
            type="button"
            onClick={() => setLayered((v) => !v)}
            aria-pressed={layered}
            className={`rounded-[10px] border px-3 py-1.5 font-mono text-xs transition-colors ${
              layered
                ? 'border-[#14301F] bg-[#C6F24E] text-[#111A14]'
                : 'border-[#CFCABA] bg-[#F6F3E8] text-[#111A14] hover:bg-[#EFEBDD]'
            }`}
          >
            Layered O0 vs -{optLevel}
          </button>

          {/* 2D / 3D switch */}
          <div
            role="group"
            aria-label="Graph dimension mode"
            className="inline-flex rounded-[10px] border hairline-cream bg-[#EFEBDD] p-0.5"
          >
            <button
              type="button"
              onClick={() => setMode('2d')}
              aria-pressed={mode === '2d'}
              className={`rounded-[8px] px-3 py-1 font-mono text-xs transition-colors ${
                mode === '2d'
                  ? 'bg-[#14301F] text-[#C6F24E]'
                  : 'text-[#5E6A60] hover:text-[#111A14]'
              }`}
            >
              2D
            </button>
            <button
              type="button"
              onClick={() => setMode('3d')}
              aria-pressed={mode === '3d'}
              className={`rounded-[8px] px-3 py-1 font-mono text-xs transition-colors ${
                mode === '3d'
                  ? 'bg-[#14301F] text-[#C6F24E]'
                  : 'text-[#5E6A60] hover:text-[#111A14]'
              }`}
            >
              3D
            </button>
          </div>

          {mode === '3d' && (
            <button
              type="button"
              onClick={() => setResetSignal((n) => n + 1)}
              className="rounded-[10px] border hairline-cream px-3 py-1.5 font-mono text-xs text-[#111A14] hover:bg-[#EFEBDD]"
            >
              Reset View
            </button>
          )}
        </div>
      </div>

      {/* Layered Optimization Caption */}
      {layered && (
        <div className="tile-cream flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
          <span className="mono-label text-[#111A14]">
            {loadingO0
              ? 'Loading O0 baseline graph...'
              : o0Graph
                ? `O0: ${o0Graph.nodes.length} blocks -> -${optLevel}: ${activeGraph.nodes.length} blocks (${removedCount} block${removedCount === 1 ? '' : 's'} removed or merged)`
                : `Function "${selectedFn}" did not exist separately at O0 (or was inlined).`}
          </span>
          <span className="mono-label text-[#5E6A60]">
            Faded blocks in top layer were eliminated
          </span>
        </div>
      )}

      {/* Main Graph Viewport + Block Inspector Side Tile */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="tile-forest relative h-[460px] overflow-hidden lg:col-span-8">
          <div className="pointer-events-none absolute left-4 top-3 z-10 flex items-center gap-2">
            <span className="tag-chip border hairline-forest bg-[#14301F]/90 text-[#EFEBDD]">
              {selectedFn} · {activeGraph.nodes.length} blocks
            </span>
            <span className="mono-label text-[#EFEBDD]/55 hidden sm:inline">
              {mode === '3d' ? 'Drag to orbit · Scroll to zoom · Click block' : 'Click any block to inspect'}
            </span>
          </div>

          {mode === '2d' ? (
            <div className="h-full w-full p-3 pt-10">{fallback2D}</div>
          ) : (
            <WebGLErrorBoundary fallback={<div className="h-full w-full p-3 pt-10">{fallback2D}</div>}>
              <GraphScene3D
                graph={activeGraph}
                o0Graph={o0Graph}
                layered={layered}
                selectedBlockKey={selectedBlock?.key || null}
                onSelectBlock={setSelectedBlock}
                onHoverBlock={handleHover}
                matchedKeys={matchedKeys}
                resetSignal={resetSignal}
              />
            </WebGLErrorBoundary>
          )}

          {hovered && (
            <div
              className="pointer-events-none fixed z-50 rounded-[8px] border border-[#CFCABA] bg-[#F6F3E8] px-2.5 py-1 font-mono text-[11px] text-[#111A14]"
              style={{ left: hovered.x + 14, top: hovered.y + 14 }}
            >
              {hovered.node.shortLabel} ({hovered.node.instructionCount}{' '}
              {hovered.node.instructionCount === 1 ? 'op' : 'ops'})
            </div>
          )}
        </div>

        {/* Selected Block Inspector Tile */}
        <aside
          aria-label="Selected basic block code"
          className="tile-cream flex flex-col overflow-hidden lg:col-span-4"
        >
          <div className="border-b hairline-cream px-4 py-3">
            <span className="mono-label text-[#5E6A60]">(Inspector) Basic Block</span>
            <h3 className="mt-0.5 font-serif text-xl text-[#111A14]">
              {selectedBlock
                ? `${selectedBlock.node.shortLabel} (${selectedBlock.layer === 'O0' ? 'O0 layer' : optLevel})`
                : 'Select a block'}
            </h3>
          </div>

          {selectedBlock ? (
            <div className="code-scroll flex-1 overflow-auto p-4">
              <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-[#111A14]">
                {selectedBlock.node.lines.join('\n')}
              </pre>
            </div>
          ) : (
            <div className="flex flex-1 flex-col justify-center p-6 text-center">
              <p className="font-serif text-lg text-[#111A14]">Click any box in the graph.</p>
              <p className="mt-1 font-sans text-xs text-[#5E6A60]">
                Its GIMPLE operations and connected jumps will highlight in lime.
              </p>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
