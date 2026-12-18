import dagre from 'dagre';

function unescapeDotLabel(raw) {
  // Join line continuations (`\` followed by newline)
  const joined = raw.replace(/\\\n/g, '');
  // Strip outer braces { ... } used by record shapes
  const trimmed = joined.replace(/^\{|\}$/g, '');
  const parts = trimmed
    .split('|')
    .map((segment) =>
      segment
        .replace(/\\l/g, '\n')
        .replace(/\\n/g, '\n')
        .replace(/\\([<> {}|\\"])/g, '$1')
        .trim()
    )
    .filter(Boolean);

  const lines = [];
  let bbHeader = null;

  for (const part of parts) {
    for (const line of part.split('\n')) {
      const clean = line.trim();
      if (!clean) continue;
      if (/^FREQ:\d+/i.test(clean)) continue;
      const bbMatch = clean.match(/^<bb\s+(\d+)>:?$/i);
      if (bbMatch) {
        bbHeader = `BB ${bbMatch[1]}`;
        continue;
      }
      lines.push(clean);
    }
  }

  return { bbHeader, lines };
}

export function parseDotCfg(dotText) {
  if (!dotText || typeof dotText !== 'string') {
    return { nodes: [], edges: [], tooLarge: false };
  }

  const normalized = dotText.replace(/\r\n/g, '\n').replace(/\\\n/g, '');
  const nodesMap = new Map();
  const edges = [];

  // Match nodes: fn_X_basic_block_Y [attrs...];
  const nodeRe = /(fn_\d+_basic_block_(\d+))\s*\[([\s\S]*?)\];/g;
  let nMatch;
  while ((nMatch = nodeRe.exec(normalized)) !== null) {
    const id = nMatch[1];
    const bbIndex = Number(nMatch[2]);
    const attrs = nMatch[3];
    const labelMatch = attrs.match(/label="((?:[^"\\]|\\.)*)"/);
    const rawLabel = labelMatch ? labelMatch[1] : `bb ${bbIndex}`;

    let shortLabel = `BB ${bbIndex}`;
    let kind = 'block';
    let lines = [];

    if (rawLabel === 'ENTRY') {
      shortLabel = 'ENTRY';
      kind = 'entry';
      lines = ['Function entry'];
    } else if (rawLabel === 'EXIT') {
      shortLabel = 'EXIT';
      kind = 'exit';
      lines = ['Function exit'];
    } else {
      const parsed = unescapeDotLabel(rawLabel);
      if (parsed.bbHeader) shortLabel = parsed.bbHeader;
      lines = parsed.lines.length > 0 ? parsed.lines : ['(empty block)'];
    }

    const instructionCount = kind === 'block' ? Math.max(1, lines.length) : 1;
    nodesMap.set(id, {
      id,
      bbIndex,
      shortLabel,
      kind,
      lines,
      instructionCount
    });
  }

  // Match edges: src(:port)? -> dst(:port)? [attrs...];
  const edgeRe = /(fn_\d+_basic_block_\d+)(?::[nswe]+)?\s*->\s*(fn_\d+_basic_block_\d+)(?::[nswe]+)?\s*\[([\s\S]*?)\];/g;
  let eMatch;
  while ((eMatch = edgeRe.exec(normalized)) !== null) {
    const source = eMatch[1];
    const target = eMatch[2];
    const attrs = eMatch[3];
    if (/style\s*=\s*"?invis"?/i.test(attrs)) continue;
    if (!nodesMap.has(source) || !nodesMap.has(target)) continue;

    const isDotted = /dotted/i.test(attrs) || /constraint\s*=\s*false/i.test(attrs);
    const labelMatch = attrs.match(/label="([^"]*)"/);

    edges.push({
      id: `${source}->${target}-${edges.length}`,
      source,
      target,
      isBackEdgeHint: isDotted,
      weightLabel: labelMatch ? labelMatch[1] : ''
    });
  }

  const nodes = Array.from(nodesMap.values());
  if (nodes.length > 60) {
    return { nodes, edges, tooLarge: true };
  }

  if (nodes.length === 0) {
    return { nodes: [], edges: [], tooLarge: false };
  }

  const g = new dagre.graphlib.Graph();
  g.setGraph({
    rankdir: 'TB',
    nodesep: 42,
    ranksep: 64,
    marginx: 28,
    marginy: 28
  });
  g.setDefaultEdgeLabel(() => ({}));

  for (const node of nodes) {
    const height = node.kind === 'block' ? Math.min(110, 44 + node.instructionCount * 9) : 40;
    const width = node.kind === 'block' ? 128 : 96;
    g.setNode(node.id, { width, height });
  }

  for (const edge of edges) {
    g.setEdge(edge.source, edge.target);
  }

  dagre.layout(g);

  const layoutNodes = nodes.map((node) => {
    const pos = g.node(node.id);
    return {
      ...node,
      x: pos.x,
      y: pos.y,
      width: pos.width,
      height: pos.height
    };
  });

  const posById = new Map(layoutNodes.map((n) => [n.id, n]));
  const layoutEdges = edges.map((edge) => {
    const src = posById.get(edge.source);
    const dst = posById.get(edge.target);
    const dagreEdge = g.edge(edge.source, edge.target);
    const isBackEdge = edge.isBackEdgeHint || (dst && src && dst.y <= src.y);
    return {
      ...edge,
      isBackEdge,
      points: dagreEdge?.points || [
        { x: src.x, y: src.y },
        { x: dst.x, y: dst.y }
      ]
    };
  });

  const graphInfo = g.graph();
  return {
    nodes: layoutNodes,
    edges: layoutEdges,
    width: Math.max(320, graphInfo.width || 400),
    height: Math.max(280, graphInfo.height || 360),
    tooLarge: false
  };
}
