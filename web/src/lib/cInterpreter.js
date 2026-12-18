const MAX_STEPS = 5000;

function stripCommentsAndCollectDefines(source) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const defines = new Map();
  const cleanedLines = [];

  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i];
    // Strip single-line comments
    line = line.replace(/\/\/.*$/, '');
    const trimmed = line.trim();

    if (trimmed.startsWith('#')) {
      const defMatch = trimmed.match(/^#\s*define\s+([A-Za-z_]\w*)\s+(-?\d+)\s*$/);
      if (defMatch) {
        defines.set(defMatch[1], defMatch[2]);
        cleanedLines.push('');
        continue;
      }
      if (/^#\s*include\b/.test(trimmed)) {
        // #include <stdio.h> ok if code doesn't call unsupported stdio functions, otherwise caught at runtime
        cleanedLines.push('');
        continue;
      }
      return { error: 'Preprocessor directives other than #define constants are not supported.' };
    }
    cleanedLines.push(line);
  }

  // Replace simple #define macros while preserving line numbers
  const replaced = cleanedLines.map((line) => {
    let out = line;
    for (const [k, v] of defines.entries()) {
      out = out.replace(new RegExp(`\\b${k}\\b`, 'g'), v);
    }
    return out;
  });

  if (/\/\*/.test(replaced.join('\n'))) {
    return { error: 'Block comments are not supported in Watch it run.' };
  }

  return { lines: replaced };
}

const KEYWORDS = new Set(['int', 'void', 'static', 'if', 'else', 'for', 'while', 'return']);
const MULTI_OPS = ['<=', '>=', '==', '!=', '&&', '||', '++', '--', '+=', '-=', '*=', '/='];

function tokenize(lines) {
  const tokens = [];
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const text = lines[lineIdx];
    const lineNum = lineIdx + 1;
    let i = 0;
    while (i < text.length) {
      if (/\s/.test(text[i])) {
        i += 1;
        continue;
      }
      const two = text.slice(i, i + 2);
      if (MULTI_OPS.includes(two)) {
        tokens.push({ type: 'op', value: two, line: lineNum });
        i += 2;
        continue;
      }
      if (/[0-9]/.test(text[i])) {
        let j = i;
        while (j < text.length && /[0-9]/.test(text[j])) j += 1;
        if (text[j] === '.') {
          throw new Error('Floating-point numbers are not supported.');
        }
        tokens.push({ type: 'num', value: Number(text.slice(i, j)), line: lineNum });
        i = j;
        continue;
      }
      if (/[A-Za-z_]/.test(text[i])) {
        let j = i;
        while (j < text.length && /[A-Za-z0-9_]/.test(text[j])) j += 1;
        const word = text.slice(i, j);
        tokens.push({
          type: KEYWORDS.has(word) ? 'kw' : 'ident',
          value: word,
          line: lineNum
        });
        i = j;
        continue;
      }
      if ('+-*/%<>=!&|;,.(){}[]'.includes(text[i])) {
        tokens.push({ type: 'op', value: text[i], line: lineNum });
        i += 1;
        continue;
      }
      throw new Error(`Unsupported character "${text[i]}" on line ${lineNum}.`);
    }
  }
  return tokens;
}

function createParser(tokens) {
  let pos = 0;
  const peek = (offset = 0) => tokens[pos + offset] || null;
  const next = () => tokens[pos++] || null;
  const match = (type, value) => {
    const t = peek();
    if (t && t.type === type && (value === undefined || t.value === value)) {
      pos += 1;
      return t;
    }
    return null;
  };
  const expect = (type, value) => {
    const t = match(type, value);
    if (!t) {
      const got = peek();
      throw new Error(`Expected ${value || type} near line ${got?.line ?? 'EOF'}`);
    }
    return t;
  };

  function parseProgram() {
    const functions = new Map();
    while (pos < tokens.length) {
      while (match('kw', 'static')) {
        // optional static
      }
      const retType = peek();
      if (!retType || (retType.value !== 'int' && retType.value !== 'void')) {
        throw new Error(`Unsupported top-level declaration on line ${retType?.line ?? '?'}`);
      }
      next();
      const nameTok = expect('ident');
      expect('op', '(');
      const params = [];
      if (!match('op', ')')) {
        do {
          expect('kw', 'int');
          let isPtr = Boolean(match('op', '*'));
          const pName = expect('ident').value;
          const dims = [];
          while (match('op', '[')) {
            const dimTok = expect('num');
            dims.push(dimTok.value);
            expect('op', ']');
            isPtr = true;
          }
          params.push({ name: pName, isRef: isPtr, dims });
        } while (match('op', ','));
        expect('op', ')');
      }
      const body = parseBlock();
      functions.set(nameTok.value, { name: nameTok.value, retType: retType.value, params, body });
    }
    return functions;
  }

  function parseBlock() {
    const open = expect('op', '{');
    const stmts = [];
    while (!match('op', '}')) {
      if (!peek()) throw new Error('Unclosed block');
      stmts.push(parseStmt());
    }
    return { kind: 'Block', line: open.line, stmts };
  }

  function parseInitList() {
    expect('op', '{');
    const items = [];
    if (!match('op', '}')) {
      do {
        if (peek()?.value === '{') {
          items.push(parseInitList());
        } else {
          items.push(parseExpr());
        }
      } while (match('op', ','));
      expect('op', '}');
    }
    return { kind: 'InitList', items };
  }

  function parseVarDecl(requireSemi = true) {
    const kw = expect('kw', 'int');
    const decls = [];
    do {
      const nameTok = expect('ident');
      const dims = [];
      while (match('op', '[')) {
        dims.push(expect('num').value);
        expect('op', ']');
      }
      let init = null;
      if (match('op', '=')) {
        init = peek()?.value === '{' ? parseInitList() : parseExpr();
      }
      decls.push({ name: nameTok.value, dims, init, line: nameTok.line });
    } while (match('op', ','));
    if (requireSemi) expect('op', ';');
    return { kind: 'VarDecl', line: kw.line, decls };
  }

  function parseStmt() {
    const t = peek();
    if (!t) throw new Error('Unexpected end of file');
    if (t.value === '{') return parseBlock();
    if (t.type === 'kw' && t.value === 'int') return parseVarDecl(true);
    if (t.type === 'kw' && t.value === 'return') {
      next();
      const expr = match('op', ';') ? null : parseExpr();
      if (expr) expect('op', ';');
      return { kind: 'Return', line: t.line, expr };
    }
    if (t.type === 'kw' && t.value === 'if') {
      next();
      expect('op', '(');
      const cond = parseExpr();
      expect('op', ')');
      const thenBranch = parseStmt();
      const elseBranch = match('kw', 'else') ? parseStmt() : null;
      return { kind: 'If', line: t.line, cond, thenBranch, elseBranch };
    }
    if (t.type === 'kw' && t.value === 'while') {
      next();
      expect('op', '(');
      const cond = parseExpr();
      expect('op', ')');
      const body = parseStmt();
      return { kind: 'While', line: t.line, cond, body };
    }
    if (t.type === 'kw' && t.value === 'for') {
      next();
      expect('op', '(');
      let init = null;
      if (!match('op', ';')) {
        init = peek()?.value === 'int' ? parseVarDecl(false) : parseExpr();
        expect('op', ';');
      }
      let cond = null;
      if (!match('op', ';')) {
        cond = parseExpr();
        expect('op', ';');
      }
      let post = null;
      if (!match('op', ')')) {
        post = parseExpr();
        expect('op', ')');
      }
      const body = parseStmt();
      return { kind: 'For', line: t.line, init, cond, post, body };
    }
    if (match('op', ';')) return { kind: 'Empty', line: t.line };
    const expr = parseExpr();
    expect('op', ';');
    return { kind: 'ExprStmt', line: t.line, expr };
  }

  function parseExpr() {
    return parseAssign();
  }

  function parseAssign() {
    const left = parseLogicalOr();
    const opTok = peek();
    if (opTok && ['=', '+=', '-=', '*=', '/='].includes(opTok.value)) {
      next();
      const right = parseAssign();
      return { kind: 'Assign', op: opTok.value, left, right, line: opTok.line };
    }
    return left;
  }

  function parseLogicalOr() {
    let left = parseLogicalAnd();
    while (match('op', '||')) {
      const right = parseLogicalAnd();
      left = { kind: 'Binary', op: '||', left, right, line: left.line };
    }
    return left;
  }

  function parseLogicalAnd() {
    let left = parseEquality();
    while (match('op', '&&')) {
      const right = parseEquality();
      left = { kind: 'Binary', op: '&&', left, right, line: left.line };
    }
    return left;
  }

  function parseEquality() {
    let left = parseRelational();
    while (peek() && ['==', '!='].includes(peek().value)) {
      const op = next().value;
      const right = parseRelational();
      left = { kind: 'Binary', op, left, right, line: left.line };
    }
    return left;
  }

  function parseRelational() {
    let left = parseAdd();
    while (peek() && ['<', '<=', '>', '>='].includes(peek().value)) {
      const op = next().value;
      const right = parseAdd();
      left = { kind: 'Binary', op, left, right, line: left.line };
    }
    return left;
  }

  function parseAdd() {
    let left = parseMul();
    while (peek() && ['+', '-'].includes(peek().value)) {
      const op = next().value;
      const right = parseMul();
      left = { kind: 'Binary', op, left, right, line: left.line };
    }
    return left;
  }

  function parseMul() {
    let left = parseUnary();
    while (peek() && ['*', '/', '%'].includes(peek().value)) {
      const op = next().value;
      const right = parseUnary();
      left = { kind: 'Binary', op, left, right, line: left.line };
    }
    return left;
  }

  function parseUnary() {
    const t = peek();
    if (t && ['-', '+', '!', '++', '--'].includes(t.value)) {
      next();
      const arg = parseUnary();
      return { kind: 'Unary', op: t.value, prefix: true, arg, line: t.line };
    }
    return parsePostfix();
  }

  function parsePostfix() {
    let expr = parsePrimary();
    while (peek()) {
      if (match('op', '[')) {
        const idx = parseExpr();
        expect('op', ']');
        expr = { kind: 'Index', target: expr, index: idx, line: expr.line };
      } else if (match('op', '(')) {
        if (expr.kind !== 'Var') throw new Error('Unsupported function call target');
        const args = [];
        if (!match('op', ')')) {
          do {
            args.push(parseExpr());
          } while (match('op', ','));
          expect('op', ')');
        }
        expr = { kind: 'Call', name: expr.name, args, line: expr.line };
      } else if (peek()?.value === '++' || peek()?.value === '--') {
        const op = next().value;
        expr = { kind: 'Unary', op, prefix: false, arg: expr, line: expr.line };
      } else {
        break;
      }
    }
    return expr;
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error('Unexpected end of expression');
    if (t.type === 'num') {
      next();
      return { kind: 'Num', value: t.value, line: t.line };
    }
    if (t.type === 'ident') {
      next();
      return { kind: 'Var', name: t.value, line: t.line };
    }
    if (match('op', '(')) {
      const inner = parseExpr();
      expect('op', ')');
      return inner;
    }
    throw new Error(`Unsupported syntax "${t.value}" on line ${t.line}`);
  }

  return { parseProgram };
}

class ReturnSignal {
  constructor(value) {
    this.value = value;
  }
}

function detectUnsupportedFeature(code) {
  const src = code || '';
  if (/\b(?:printf|scanf|puts|putchar|fprintf|cout|cin|std::cout|std::cin)\b/.test(src)) {
    return 'This player does not support printf or console input/output yet. Try an example.';
  }
  if (/\bstruct\b|\bunion\b|\benum\b/.test(src)) {
    return 'This player does not support structs or custom types yet. Try an example.';
  }
  if (/\bswitch\s*\(/.test(src)) {
    return 'This player does not support switch statements yet. Try an example.';
  }
  if (/\b(?:float|double)\b|\d+\.\d+/.test(src)) {
    return 'This player only supports whole integers (int), not decimals yet. Try an example.';
  }
  if (/\bchar\b|["']/.test(src.replace(/#include\s+[<"][^>"]+[>"]/g, ''))) {
    return 'This player does not support text strings or characters yet. Try an example.';
  }
  // Pointers: catch &var, -> access, `int *p = ...`/`int *p;`, or unary `*ptr` dereference
  // (without false-triggering multiplication `x * x` or Bubble Sort's `int *arr` param).
  const noParams = src.replace(/\(\s*(?:[^)]*?)\*\s*[A-Za-z_]\w*\s*(?:,|\))/g, '(');
  if (
    /&\s*[A-Za-z_]/.test(src) ||
    /->/.test(src) ||
    /\bint\s*\*\s*[A-Za-z_]\w*\s*[=;]/.test(src) ||
    /(?:^|[=(,;{}\s]return\s+|^\s*|[{;]\s*)\*\s*[A-Za-z_]\w*/m.test(noParams)
  ) {
    return 'This player does not support pointers yet. Try an example.';
  }
  return '';
}

export function runCInterpreter(code) {
  const featureReason = detectUnsupportedFeature(code);
  if (featureReason) {
    return { supported: false, reason: featureReason };
  }

  const prep = stripCommentsAndCollectDefines(code || '');
  if (prep.error) {
    return { supported: false, reason: prep.error };
  }

  let functions;
  try {
    const tokens = tokenize(prep.lines);
    functions = createParser(tokens).parseProgram();
  } catch (err) {
    return {
      supported: false,
      reason: err?.message
        ? `Watch it run could not trace this code (${err.message}). Try one of the examples.`
        : 'This player supports simple integer programs. Try an example.'
    };
  }

  if (!functions.has('main')) {
    return { supported: false, reason: 'No main() function found to run.' };
  }

  const trace = [];
  const callStack = [];
  let truncated = false;
  let comparisons = 0;
  let swaps = 0;
  let pendingSwap = null;
  let nextArrayUid = 1;

  function snapshotLocals(scopes) {
    const scalars = {};
    const arrays = {};
    const arrayBarIds = {};
    for (const scope of scopes) {
      for (const [k, entry] of scope.entries()) {
        if (entry.isArray) {
          arrays[k] = entry.data.map((row) =>
            Array.isArray(row) ? [...row] : row
          );
          if (entry.barIds) {
            arrayBarIds[k] = [...entry.barIds];
          }
        } else {
          scalars[k] = entry.value;
        }
      }
    }
    return { scalars, arrays, arrayBarIds };
  }

  function recordStep(line, description, scopes, extra = {}) {
    if (trace.length >= MAX_STEPS) {
      truncated = true;
      throw new Error('STEP_LIMIT');
    }
    const snap = snapshotLocals(scopes);
    trace.push({
      step: trace.length,
      line,
      description,
      scalars: snap.scalars,
      arrays: snap.arrays,
      arrayBarIds: snap.arrayBarIds,
      callStack: [...callStack],
      comparisons,
      swaps,
      compared: extra.compared || null,
      swapped: extra.swapped || null,
      returned: extra.returned ?? null
    });
  }

  function lookup(scopes, name) {
    for (let i = scopes.length - 1; i >= 0; i -= 1) {
      if (scopes[i].has(name)) return scopes[i].get(name);
    }
    throw new Error(`Unknown variable "${name}"`);
  }

  function resolveLValue(scopes, node) {
    if (node.kind === 'Var') {
      const entry = lookup(scopes, node.name);
      if (entry.isArray) throw new Error(`Cannot assign directly to array "${node.name}"`);
      return {
        label: node.name,
        get: () => entry.value,
        set: (v) => {
          entry.value = v | 0;
        }
      };
    }
    if (node.kind === 'Index') {
      const idx = evalExpr(scopes, node.index) | 0;
      if (node.target.kind === 'Var') {
        const entry = lookup(scopes, node.target.name);
        if (!entry.isArray) throw new Error(`${node.target.name} is not an array`);
        if (idx < 0 || idx >= entry.data.length) throw new Error('Array index out of bounds');
        if (Array.isArray(entry.data[idx])) {
          return { isRow: true, row: entry.data[idx], label: `${node.target.name}[${idx}]` };
        }
        return {
          label: `${node.target.name}[${idx}]`,
          arrayName: node.target.name,
          arrayUid: entry.uid,
          barIds: entry.barIds,
          index: idx,
          get: () => entry.data[idx],
          set: (v) => {
            entry.data[idx] = v | 0;
          }
        };
      }
      if (node.target.kind === 'Index') {
        const outer = resolveLValue(scopes, node.target);
        if (!outer.isRow) throw new Error('Invalid 2D array access');
        if (idx < 0 || idx >= outer.row.length) throw new Error('Array index out of bounds');
        return {
          label: `${outer.label}[${idx}]`,
          get: () => outer.row[idx],
          set: (v) => {
            outer.row[idx] = v | 0;
          }
        };
      }
    }
    throw new Error('Invalid assignment target');
  }

  function evalExpr(scopes, node) {
    switch (node.kind) {
      case 'Num':
        return node.value | 0;
      case 'Var': {
        const entry = lookup(scopes, node.name);
        return entry.isArray ? entry : entry.value;
      }
      case 'Index': {
        const lval = resolveLValue(scopes, node);
        return lval.isRow ? lval.row : lval.get();
      }
      case 'Unary': {
        if (node.op === '-') return -(evalExpr(scopes, node.arg) | 0);
        if (node.op === '+') return evalExpr(scopes, node.arg) | 0;
        if (node.op === '!') return evalExpr(scopes, node.arg) ? 0 : 1;
        if (node.op === '++' || node.op === '--') {
          const lval = resolveLValue(scopes, node.arg);
          const oldVal = lval.get();
          const newVal = node.op === '++' ? oldVal + 1 : oldVal - 1;
          lval.set(newVal);
          return node.prefix ? newVal : oldVal;
        }
        throw new Error(`Unsupported unary op ${node.op}`);
      }
      case 'Binary': {
        if (node.op === '&&') {
          return evalExpr(scopes, node.left) ? (evalExpr(scopes, node.right) ? 1 : 0) : 0;
        }
        if (node.op === '||') {
          return evalExpr(scopes, node.left) ? 1 : evalExpr(scopes, node.right) ? 1 : 0;
        }
        const readHits = [];
        const evalSide = (side) => {
          if (side.kind === 'Index' && side.target.kind === 'Var') {
            const lval = resolveLValue(scopes, side);
            if (lval.arrayName) readHits.push({ name: lval.arrayName, index: lval.index });
            return lval.get();
          }
          return evalExpr(scopes, side) | 0;
        };
        const a = evalSide(node.left);
        const b = evalSide(node.right);
        if (['<', '<=', '>', '>=', '==', '!='].includes(node.op) && readHits.length >= 1) {
          comparisons += 1;
          const primaryName = readHits[0].name;
          const indices = readHits.filter((h) => h.name === primaryName).map((h) => h.index);
          scopes.__lastCompare = { name: primaryName, indices };
        }
        switch (node.op) {
          case '+': return (a + b) | 0;
          case '-': return (a - b) | 0;
          case '*': return Math.imul(a, b);
          case '/':
            if (b === 0) throw new Error('Division by zero');
            return (a / b) | 0;
          case '%':
            if (b === 0) throw new Error('Modulo by zero');
            return a % b;
          case '<': return a < b ? 1 : 0;
          case '<=': return a <= b ? 1 : 0;
          case '>': return a > b ? 1 : 0;
          case '>=': return a >= b ? 1 : 0;
          case '==': return a === b ? 1 : 0;
          case '!=': return a !== b ? 1 : 0;
          default: throw new Error(`Unsupported operator ${node.op}`);
        }
      }
      case 'Assign': {
        const lval = resolveLValue(scopes, node.left);
        let rightSourceArr = null;
        if (node.right.kind === 'Index' && node.right.target.kind === 'Var') {
          const rLval = resolveLValue(scopes, node.right);
          if (rLval.arrayName) rightSourceArr = rLval;
        }
        const rval = rightSourceArr ? rightSourceArr.get() : evalExpr(scopes, node.right) | 0;
        const oldVal = lval.get();
        let nextVal = rval;
        if (node.op === '+=') nextVal = (oldVal + rval) | 0;
        else if (node.op === '-=') nextVal = (oldVal - rval) | 0;
        else if (node.op === '*=') nextVal = Math.imul(oldVal, rval);
        else if (node.op === '/=') {
          if (rval === 0) throw new Error('Division by zero');
          nextVal = (oldVal / rval) | 0;
        }
        lval.set(nextVal);

        // Detect swap pattern on 1D arrays (e.g. arr[j] = arr[j+1]; arr[j+1] = tmp;)
        if (lval.arrayUid && node.op === '=') {
          if (rightSourceArr && rightSourceArr.arrayUid === lval.arrayUid && rightSourceArr.index !== lval.index) {
            pendingSwap = {
              arrayUid: lval.arrayUid,
              arrayName: lval.arrayName,
              indexA: lval.index,
              indexB: rightSourceArr.index,
              savedA: oldVal
            };
          } else if (
            pendingSwap &&
            pendingSwap.arrayUid === lval.arrayUid &&
            lval.index === pendingSwap.indexB &&
            nextVal === pendingSwap.savedA
          ) {
            swaps += 1;
            if (lval.barIds) {
              const tmpId = lval.barIds[pendingSwap.indexA];
              lval.barIds[pendingSwap.indexA] = lval.barIds[pendingSwap.indexB];
              lval.barIds[pendingSwap.indexB] = tmpId;
            }
            scopes.__lastSwap = {
              name: lval.arrayName,
              indices: [pendingSwap.indexA, pendingSwap.indexB]
            };
            pendingSwap = null;
          } else {
            pendingSwap = null;
          }
        }
        return nextVal;
      }
      case 'Call': {
        if (!functions.has(node.name)) {
          throw new Error(`Function "${node.name}" is not defined in this file.`);
        }
        const argVals = node.args.map((a) => evalExpr(scopes, a));
        return callFunction(node.name, argVals, node.line);
      }
      default:
        throw new Error(`Unsupported expression ${node.kind}`);
    }
  }

  function buildArray(dims, initNode, scopes) {
    if (dims.length === 1) {
      const arr = new Array(dims[0]).fill(0);
      if (initNode?.kind === 'InitList') {
        initNode.items.slice(0, dims[0]).forEach((item, idx) => {
          arr[idx] = evalExpr(scopes, item) | 0;
        });
      }
      return arr;
    }
    if (dims.length === 2) {
      const matrix = Array.from({ length: dims[0] }, () => new Array(dims[1]).fill(0));
      if (initNode?.kind === 'InitList') {
        initNode.items.slice(0, dims[0]).forEach((rowItem, r) => {
          if (rowItem?.kind === 'InitList') {
            rowItem.items.slice(0, dims[1]).forEach((cell, c) => {
              matrix[r][c] = evalExpr(scopes, cell) | 0;
            });
          } else {
            matrix[r][0] = evalExpr(scopes, rowItem) | 0;
          }
        });
      }
      return matrix;
    }
    throw new Error('Only 1D and 2D arrays are supported.');
  }

  function execVarDecl(scopes, stmt) {
    const scope = scopes[scopes.length - 1];
    for (const d of stmt.decls) {
      if (d.dims.length > 0) {
        const data = buildArray(d.dims, d.init, scopes);
        const uid = nextArrayUid++;
        const barIds = d.dims.length === 1 ? data.map((_, i) => `${uid}-${i}`) : null;
        scope.set(d.name, { isArray: true, data, uid, barIds });
        recordStep(d.line, `Create array ${d.name}`, scopes);
      } else {
        const val = d.init ? evalExpr(scopes, d.init) | 0 : 0;
        scope.set(d.name, { isArray: false, value: val });
        recordStep(d.line, `Set ${d.name} = ${val}`, scopes);
      }
    }
  }

  function execStmt(scopes, stmt) {
    switch (stmt.kind) {
      case 'Empty':
        return;
      case 'Block': {
        const blockScope = new Map();
        scopes.push(blockScope);
        try {
          for (const s of stmt.stmts) {
            execStmt(scopes, s);
          }
        } finally {
          scopes.pop();
        }
        return;
      }
      case 'VarDecl':
        execVarDecl(scopes, stmt);
        return;
      case 'ExprStmt': {
        scopes.__lastSwap = null;
        const val = evalExpr(scopes, stmt.expr);
        const swapped = scopes.__lastSwap;
        scopes.__lastSwap = null;
        const desc = swapped
          ? `Swapped ${swapped.name}[${swapped.indices[0]}] and ${swapped.name}[${swapped.indices[1]}]`
          : stmt.expr.kind === 'Assign'
            ? `Update ${stmt.expr.left.name || 'value'} -> ${val}`
            : stmt.expr.kind === 'Call'
              ? `Finished ${stmt.expr.name}()`
              : stmt.expr.kind === 'Unary'
                ? `Updated ${stmt.expr.arg.name || 'value'}`
                : `Evaluated expression (${val})`;
        recordStep(stmt.line, desc, scopes, { swapped });
        return;
      }
      case 'If': {
        scopes.__lastCompare = null;
        const condVal = Boolean(evalExpr(scopes, stmt.cond));
        const compared = scopes.__lastCompare;
        scopes.__lastCompare = null;
        recordStep(stmt.line, `Check condition (${condVal ? 'true' : 'false'})`, scopes, { compared });
        if (condVal) execStmt(scopes, stmt.thenBranch);
        else if (stmt.elseBranch) execStmt(scopes, stmt.elseBranch);
        return;
      }
      case 'While': {
        while (true) {
          scopes.__lastCompare = null;
          const condVal = Boolean(evalExpr(scopes, stmt.cond));
          const compared = scopes.__lastCompare;
          scopes.__lastCompare = null;
          recordStep(stmt.line, `Loop check (${condVal ? 'keep going' : 'stop'})`, scopes, { compared });
          if (!condVal) break;
          execStmt(scopes, stmt.body);
        }
        return;
      }
      case 'For': {
        const forScope = new Map();
        scopes.push(forScope);
        try {
          if (stmt.init) {
            if (stmt.init.kind === 'VarDecl') execVarDecl(scopes, stmt.init);
            else {
              evalExpr(scopes, stmt.init);
              recordStep(stmt.line, 'Initialize loop', scopes);
            }
          }
          while (true) {
            scopes.__lastCompare = null;
            const condVal = stmt.cond ? Boolean(evalExpr(scopes, stmt.cond)) : true;
            const compared = scopes.__lastCompare;
            scopes.__lastCompare = null;
            recordStep(stmt.line, `Loop check (${condVal ? 'keep going' : 'done'})`, scopes, { compared });
            if (!condVal) break;
            execStmt(scopes, stmt.body);
            if (stmt.post) {
              evalExpr(scopes, stmt.post);
              recordStep(stmt.line, 'Next loop step', scopes);
            }
          }
        } finally {
          scopes.pop();
        }
        return;
      }
      case 'Return': {
        const val = stmt.expr ? evalExpr(scopes, stmt.expr) | 0 : 0;
        recordStep(stmt.line, `Return ${val}`, scopes, { returned: val });
        throw new ReturnSignal(val);
      }
      default:
        throw new Error(`Unsupported statement ${stmt.kind}`);
    }
  }

  function callFunction(fnName, argVals, callLine) {
    const fn = functions.get(fnName);
    if (argVals.length !== fn.params.length) {
      throw new Error(`Wrong argument count calling ${fnName}`);
    }
    const fnScope = new Map();
    fn.params.forEach((p, idx) => {
      const val = argVals[idx];
      if (val && typeof val === 'object' && val.isArray) {
        fnScope.set(p.name, val); // pass array reference
      } else {
        fnScope.set(p.name, { isArray: false, value: val | 0 });
      }
    });

    const argPreview = argVals
      .map((v) => (v && typeof v === 'object' && v.isArray ? '[...]' : v))
      .join(', ');
    callStack.push(`${fnName}(${argPreview})`);
    const scopes = [fnScope];
    recordStep(callLine, `Enter ${fnName}(${argPreview})`, scopes);

    try {
      for (const s of fn.body.stmts) {
        execStmt(scopes, s);
      }
      callStack.pop();
      return 0;
    } catch (sig) {
      if (sig instanceof ReturnSignal) {
        callStack.pop();
        return sig.value;
      }
      throw sig;
    }
  }

  try {
    const mainFn = functions.get('main');
    const returnValue = callFunction('main', [], mainFn.body.line);
    return {
      supported: true,
      steps: trace,
      returnValue,
      totalSteps: trace.length,
      truncated: false
    };
  } catch (err) {
    if (err?.message === 'STEP_LIMIT') {
      return {
        supported: true,
        steps: trace,
        returnValue: null,
        totalSteps: trace.length,
        truncated: true
      };
    }
    return {
      supported: false,
      reason: err?.message || 'Unable to step through this program.'
    };
  }
}
