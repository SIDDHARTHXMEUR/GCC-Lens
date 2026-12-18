import assert from 'node:assert/strict';
import { loadApiEnv } from '../../api/src/env.js';
import { compileCode } from '../../api/src/compiler.js';
import { EXAMPLES } from '../src/data/examples.js';
import { parseDotCfg } from '../src/lib/dotParser.js';
import { analyzeSolvedInAdvance, countLoopsInCfg } from '../src/lib/analysis.js';
import { sanitizeDumpText } from '../src/lib/sanitizer.js';
import { runCInterpreter } from '../src/lib/cInterpreter.js';

loadApiEnv();

const expectedO0Loops = {
  'loop-sum': 1,
  'recursive-factorial': 0,
  'bubble-sort': 2,
  'matrix-multiply': 3,
  'inlining-demo': 0,
  'constant-folding': 0,
  'dead-code-demo': 0,
  'array-sum': 1,
  'switch-demo': 0,
  'struct-demo': 0,
  'pointer-demo': 0,
  'strlen-demo': 1
};

const errorExampleIds = new Set(['hello-typo', 'break-undeclared']);

for (const ex of EXAMPLES) {
  if (errorExampleIds.has(ex.id)) {
    const errRes = await compileCode({ code: ex.code, lang: ex.lang, optLevel: 'O0' });
    assert.equal(errRes.ok, false, `${ex.id} must fail compilation cleanly`);
    assert.ok(errRes.errors.length > 0);
    continue;
  }

  const sim = runCInterpreter(ex.code);

  const o0 = await compileCode({ code: ex.code, lang: ex.lang, optLevel: 'O0' });
  const o3 = await compileCode({ code: ex.code, lang: ex.lang, optLevel: 'O3' });
  assert.equal(o0.ok, true);
  assert.equal(o3.ok, true);

  const o0Loops = countLoopsInCfg(o0.cfg);
  const o3Loops = countLoopsInCfg(o3.cfg);

  assert.equal(
    o0Loops,
    expectedO0Loops[ex.id],
    `${ex.id} O0 loop count mismatch: expected ${expectedO0Loops[ex.id]}, got ${o0Loops}`
  );

  // Verify Flow map & clean dumps contain zero leaked GCC block header fragments
  for (const [label, res] of [['O0', o0], ['O3', o3]]) {
    for (const dumpField of [res.gimpleClean, res.optimizedClean, res.rtlClean]) {
      assert.ok(!/\[local count|\[probability|\b\d{4,}\]:/.test(dumpField), `${ex.id} ${label} leaked header fragment in dump`);
      assert.ok(!/\bgoto\s*;/.test(dumpField), `${ex.id} ${label} contains stripped empty goto ;`);
    }
    if (ex.id === 'loop-sum' && label === 'O0') {
      assert.match(res.optimizedClean, /\blabel_1:/, 'Loop sum at -O0 must keep distinct label_1');
      assert.match(res.optimizedClean, /\blabel_2:/, 'Loop sum at -O0 must keep distinct label_2');
    }
    for (const pass of res.passes) {
      const cleanedPass = sanitizeDumpText(pass.cleanContent || pass.content, { beginner: true });
      assert.ok(!/\[local count|\[probability|\b\d{4,}\]:/.test(cleanedPass), `${ex.id} ${label} pass ${pass.name} leaked header fragment`);
    }
    for (const [fn, dot] of Object.entries(res.cfg)) {
      const g = parseDotCfg(dot);
      assert.equal(g.tooLarge, false, `${ex.id} ${label} ${fn} exceeded 40 blocks`);
      assert.ok(g.nodes.length > 0, `${ex.id} ${label} ${fn} empty`);
      const inspectorText = g.nodes.flatMap((n) => n.lines).join('\n');
      assert.ok(!/\[local count|\[probability|\b\d{4,}\]:/.test(inspectorText), `${ex.id} ${label} ${fn} CFG inspector leaked fragment`);
    }
  }

  const solvedO3 = analyzeSolvedInAdvance({ compileResult: o3, interpreterResult: sim });
  if (ex.id === 'loop-sum') {
    assert.equal(solvedO3.status, 'yes', 'Loop sum at O3 must be Yes');
    assert.equal(solvedO3.value, 55);
  }
  if (ex.id === 'bubble-sort') {
    assert.notEqual(solvedO3.status, 'yes', 'Bubble sort at O3 must not be Yes');
  }
  if (ex.id === 'inlining-demo') {
    assert.equal(solvedO3.status, 'yes');
    assert.equal(solvedO3.value, 25);
  }
  if (ex.id === 'constant-folding') {
    assert.equal(solvedO3.status, 'yes');
    assert.equal(solvedO3.value, 100);
  }

  console.log(
    `PASS ${ex.id}: O0 loops=${o0Loops}, O3 loops=${o3Loops}, solvedO3=${solvedO3.label}`
  );
}

console.log('ALL REAL-GCC E2E ANALYSIS CHECKS PASSED');
