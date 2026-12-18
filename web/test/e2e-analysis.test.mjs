import assert from 'node:assert/strict';
import { loadApiEnv } from '../../api/src/env.js';
import { compileCode } from '../../api/src/compiler.js';
import { EXAMPLES } from '../src/data/examples.js';
import { parseDotCfg } from '../src/lib/dotParser.js';
import { analyzeSolvedInAdvance, countLoopsInCfg } from '../src/lib/analysis.js';
import { runCInterpreter } from '../src/lib/cInterpreter.js';

loadApiEnv();

const expectedO0Loops = {
  'loop-sum': 1,
  'recursive-factorial': 0,
  'bubble-sort': 2,
  'matrix-multiply': 3,
  'inlining-demo': 0,
  'constant-folding': 0
};

for (const ex of EXAMPLES) {
  if (ex.id === 'hello-typo') continue;

  const sim = runCInterpreter(ex.code);
  assert.equal(sim.supported, true, `${ex.id} interpreter must succeed`);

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

  // Verify Flow map renders (not tooLarge) for every function
  for (const [fn, dot] of Object.entries(o0.cfg)) {
    const g = parseDotCfg(dot);
    assert.equal(g.tooLarge, false, `${ex.id} O0 ${fn} exceeded 40 blocks`);
    assert.ok(g.nodes.length > 0, `${ex.id} O0 ${fn} empty`);
  }
  for (const [fn, dot] of Object.entries(o3.cfg)) {
    const g = parseDotCfg(dot);
    assert.equal(g.tooLarge, false, `${ex.id} O3 ${fn} exceeded 40 blocks`);
    assert.ok(g.nodes.length > 0, `${ex.id} O3 ${fn} empty`);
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
