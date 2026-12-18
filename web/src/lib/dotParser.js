import dagre from 'dagre';
import { sanitizeDumpLine } from './sanitizer.js';

function unescapeDotLabel(raw) {
  const joined = raw.replace(/\\\n/g, '');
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
      if (/^COUNT:\d+/i.test(clean)) {
        const inlineBb = clean.match(/<bb\s+(\d+)>:?/i);
        if (inlineBb) bbHeader = `BB ${inlineBb[1]}`;
        continue;
      }
      const inlineBbMatch = clean.match(/<bb\s+(\d+)>/i);
      if (inlineBbMatch && /^<bb\s+\d+>/i.test(clean)) {
        bbHeader = `BB ${inlineBbMatch[1]}`;
      }

      const sanitized = sanitizeDumpLine(clean, { beginner: false }).trim();
      if (!sanitized) continue;
      lines.push(sanitized);
    }
  }

  return { bbHeader, lines };
}

/**
 * Find true CFG back-edges via DFS from ENTRY so each natural loop
 * (unique back-edge target header) is counted exactly once.
 */
function findDfsBackEdges(nodes, edges) {
  const adj = new Map();
  for (const n of nodes) adj.set(n.id, []);
  for (const e of edges) {
    adj.get(e.source)?.push(e);
  }

  const visited = new Set();
  const inStack = new Set();
  const backEdgeIds = new Set();
  const loopHeaders = new Set();

  function dfs(u) {
    visited.add(u);
    inStack.add(u);
    for (const e of adj.get(u) || []) {
      if (inStack.has(e.target)) {
        backEdgeIds.add(e.id);
        loopHeaders.add(e.target);
      } else if (!visited.has(e.target)) {
        dfs(e.target);
      }
    }
    inStack.delete(u);
  }

  const entry = nodes.find((n) => n.kind === 'entry') || nodes[0];
  if (entry) dfs(entry.id);
  for (const n of nodes) {
    if (!visited.has(n.id)) dfs(n.id);
  }

  return { backEdgeIds, loopHeaders };
}

function summarizeBlockSubtitle(node, isLoopBody, hasIf, branchesOut, hasReturn) {
  const cleaned = (node.lines || [])
    .map((l) => sanitizeDumpLine(l, { beginner: true }).trim())
    .filter(Boolean);
  const joined = cleaned.join(' ');

  if (hasIf || branchesOut) {
    const ifMatch = joined.match(/if\s*\(([^)]+)\)/);
    if (ifMatch) {
      const cond = ifMatch[1]
        .replace(/<=/g, ' <= ')
        .replace(/>=/g, ' >= ')
        .replace(/\s+/g, ' ')
        .trim();
      return `Check: ${cond}?`;
    }
    return 'Pick which path to follow';
  }
  if (isLoopBody) {
    const op = cleaned.find((l) => /[=+\-*/]/.test(l) && !/^jump\b|^if\b/.test(l));
    if (op) return `Repeat: ${op.replace(/;$/, '').slice(0, 26)}`;
    return 'Repeat steps inside loop';
  }
  if (hasReturn) {
    const ret = cleaned.find((l) => /\breturn\b/.test(l));
    if (ret) return `Send back: ${ret.replace(/^return\s+/, '').replace(/;$/, '').slice(0, 22)}`;
    return 'Send back the answer';
  }
  const firstOp = cleaned.find((l) => l && !/^jump\b/.test(l));
  if (firstOp) return firstOp.replace(/;$/, '').slice(0, 28);
  return 'Move straight to next step';
}

export function parseDotCfg(dotText) {
  if (!dotText || typeof dotText !== 'string') {
    return { nodes: [], edges: [], loopCount: 0, decisionCount: 0, tooLarge: false };
  }

  const normalized = dotText.replace(/\r\n/g, '\n').replace(/\\\n/g, '');
  const nodesMap = new Map();
  const edges = [];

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
      lines = ['Function starts here'];
    } else if (rawLabel === 'EXIT') {
      shortLabel = 'EXIT';
      kind = 'exit';
      lines = ['Function ends here'];
    } else {
      const parsed = unescapeDotLabel(rawLabel);
      if (parsed.bbHeader) shortLabel = parsed.bbHeader;
      lines = parsed.lines.length > 0 ? parsed.lines : ['(empty step)'];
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

  const edgeRe = /(fn_\d+_basic_block_\d+)(?::[nswe]+)?\s*->\s*(fn_\d+_basic_block_\d+)(?::[nswe]+)?\s*\[([\s\S]*?)\];/g;
  let eMatch;
  while ((eMatch = edgeRe.exec(normalized)) !== null) {
    const source = eMatch[1];
    const target = eMatch[2];
    const attrs = eMatch[3];
    if (/style\s*=\s*"?invis"?/i.test(attrs)) continue;
    if (!nodesMap.has(source) || !nodesMap.has(target)) continue;

    edges.push({
      id: `${source}->${target}-${edges.length}`,
      source,
      target
    });
  }

  const nodes = Array.from(nodesMap.values());
  if (nodes.length > 40) {
    const { loopHeaders } = findDfsBackEdges(nodes, edges);
    return { nodes, edges, loopCount: loopHeaders.size, decisionCount: 0, tooLarge: true };
  }

  if (nodes.length === 0) {
    return { nodes: [], edges: [], loopCount: 0, decisionCount: 0, tooLarge: false };
  }

  const { backEdgeIds, loopHeaders } = findDfsBackEdges(nodes, edges);

  const g = new dagre.graphlib.Graph();
  g.setGraph({
    rankdir: 'TB',
    nodesep: 48,
    ranksep: 64,
    marginx: 32,
    marginy: 32
  });
  g.setDefaultEdgeLabel(() => ({}));

  for (const node of nodes) {
    const width = node.kind === 'block' ? 182 : 136;
    const height = node.kind === 'block' ? 64 : 48;
    g.setNode(node.id, { width, height });
  }

  for (const edge of edges) {
    g.setEdge(edge.source, edge.target);
  }

  dagre.layout(g);

  const posNodes = nodes.map((node) => {
    const pos = g.node(node.id);
    return {
      ...node,
      x: pos.x,
      y: pos.y,
      width: pos.width,
      height: pos.height
    };
  });

  const posById = new Map(posNodes.map((n) => [n.id, n]));
  const layoutEdges = edges.map((edge) => {
    const src = posById.get(edge.source);
    const dst = posById.get(edge.target);
    const dagreEdge = g.edge(edge.source, edge.target);
    return {
      ...edge,
      isBackEdge: backEdgeIds.has(edge.id),
      points: dagreEdge?.points || [
        { x: src.x, y: src.y },
        { x: dst.x, y: dst.y }
      ]
    };
  });

  const loopNodeIds = new Set();
  const outCount = new Map();

  for (const e of layoutEdges) {
    outCount.set(e.source, (outCount.get(e.source) || 0) + 1);
    if (e.isBackEdge) {
      loopNodeIds.add(e.source);
      loopNodeIds.add(e.target);
    }
  }

  let decisionCount = 0;
  const enrichedNodes = posNodes.map((node) => {
    const hasIf = node.lines.some((l) => /\bif\s*\(/.test(l));
    const hasReturn = node.lines.some((l) => /\breturn\b/.test(l));
    const branchesOut = (outCount.get(node.id) || 0) > 1;
    const isLoopBody = loopNodeIds.has(node.id) && !(hasIf || branchesOut);

    let plainTitle = 'DO THE WORK';
    let plainSummary = 'Runs these operations straight through from top to bottom.';

    if (node.kind === 'entry') {
      plainTitle = 'START';
      plainSummary = 'Where this function begins running.';
    } else if (node.kind === 'exit') {
      plainTitle = 'END';
      plainSummary = 'Where this function finishes and exits.';
    } else if (hasIf || branchesOut) {
      plainTitle = 'CHECK';
      plainSummary = 'Checks a condition and chooses which arrow to follow next.';
      decisionCount += 1;
    } else if (loopNodeIds.has(node.id)) {
      plainTitle = 'REPEAT';
      plainSummary = 'Part of a repeating loop; runs again while the check stays true.';
    } else if (hasReturn) {
      plainTitle = 'RETURN';
      plainSummary = 'Computes or hands back the final answer.';
    }

    const friendlySubtitle =
      node.kind === 'entry'
        ? 'Function starts'
        : node.kind === 'exit'
          ? 'Function ends'
          : summarizeBlockSubtitle(node, isLoopBody, hasIf, branchesOut, hasReturn);

    return {
      ...node,
      plainTitle,
      plainSummary,
      friendlySubtitle
    };
  });

  const graphInfo = g.graph();
  return {
    nodes: enrichedNodes,
    edges: layoutEdges,
    loopCount: loopHeaders.size,
    decisionCount,
    width: Math.max(360, graphInfo.width || 440),
    height: Math.max(300, graphInfo.height || 380),
    tooLarge: false
  };
}
