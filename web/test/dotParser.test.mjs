import assert from 'node:assert/strict';
import { parseDotCfg } from '../src/lib/dotParser.js';
import { describePass, describePassMeta } from '../src/data/passDescriptions.js';
import { describeInstruction, describeInstructionPair, describeSourceLine } from '../src/data/glossary.js';
import { runCInterpreter } from '../src/lib/cInterpreter.js';
import { analyzeSolvedInAdvance, buildOptimizationCallouts, cleanGimpleText, countLoopsInCfg } from '../src/lib/analysis.js';
import { sanitizeDumpLine, sanitizeDumpText } from '../src/lib/sanitizer.js';
import { explainCompileError } from '../src/lib/errorHelper.js';
import { decodeShareHash, encodeShareHash } from '../src/lib/shareLink.js';
import { EXAMPLES } from '../src/data/examples.js';

const SAMPLE_DOT = `digraph "main" {
overlap=false;
subgraph "cluster_main" {
\tlabel="main ()";
\tfn_0_basic_block_0 [shape=Mdiamond,style=filled,fillcolor=white,label="ENTRY"];
\tfn_0_basic_block_1 [shape=Mdiamond,style=filled,fillcolor=white,label="EXIT"];
\tfn_0_basic_block_2 [shape=record,style=filled,fillcolor=lightgrey,label="{ FREQ:0 |\\<bb\\ 2\\>:\\l\n|s_3\\ =\\ 0;\\l\n|i_4\\ =\\ 0;\\l\ngoto\\ \\<bb\\ 4\\>;\\l\n}"];
\tfn_0_basic_block_3 [shape=record,style=filled,fillcolor=lightgrey,label="{ FREQ:0 |\\<bb\\ 3\\>:\\l\n|s_5\\ =\\ s_1\\ +\\ i_2;\\l\n|i_6\\ =\\ i_2\\ +\\ 1;\\l\n}"];
\tfn_0_basic_block_4 [shape=record,style=filled,fillcolor=lightgrey,label="{ FREQ:0 |\\<bb\\ 4\\>:\\l\n|if\\ (i_2\\ \\<=\\ 9)\\l\n\\ \\ goto\\ \\<bb\\ 3\\>;\\l\nelse\\l\n\\ \\ goto\\ \\<bb\\ 5\\>;\\l\n}"];
\tfn_0_basic_block_5 [shape=record,style=filled,fillcolor=lightgrey,label="{ FREQ:0 |\\<bb\\ 5\\>:\\l\n|return\\ s_1;\\l\n}"];
\tfn_0_basic_block_0:s -> fn_0_basic_block_2:n [];
\tfn_0_basic_block_2:s -> fn_0_basic_block_4:n [];
\tfn_0_basic_block_3:s -> fn_0_basic_block_4:n [];
\tfn_0_basic_block_4:s -> fn_0_basic_block_3:n [];
\tfn_0_basic_block_4:s -> fn_0_basic_block_5:n [];
\tfn_0_basic_block_5:s -> fn_0_basic_block_1:n [];
\tfn_0_basic_block_0:s -> fn_0_basic_block_1:n [style="invis",constraint=true];
}
}`;

const parsed = parseDotCfg(SAMPLE_DOT);
assert.equal(parsed.tooLarge, false);
assert.equal(parsed.nodes.length, 6);
assert.equal(parsed.edges.length, 6);
assert.equal(parsed.loopCount, 1); // One natural loop (bb4)
assert.equal(parsed.decisionCount, 1);

const bb4 = parsed.nodes.find((n) => n.shortLabel === 'BB 4');
const bb3 = parsed.nodes.find((n) => n.shortLabel === 'BB 3');
const bb5 = parsed.nodes.find((n) => n.shortLabel === 'BB 5');
const exitNode = parsed.nodes.find((n) => n.kind === 'exit');
assert.equal(bb4?.plainTitle, 'CHECK');
assert.equal(bb3?.plainTitle, 'REPEAT');
assert.equal(bb5?.plainTitle, 'RETURN');
assert.equal(exitNode?.plainTitle, 'END');
assert.equal(countLoopsInCfg({ main: SAMPLE_DOT }), 1);

assert.match(
  describeSourceLine('for (int i = 1; i <= 10; i++) {', 3, ['movl $1, -8(%rbp)', 'jmp .L2']),
  /Set up loop start/
);
assert.match(
  describeSourceLine('for (int i = 1; i <= 10; i++) {', 3, ['addl $1, -8(%rbp)', 'cmpl $10, -8(%rbp)', 'jle .L3']),
  /Advance \(i\+\+\) and check/
);

const cleanedGimple = cleanGimpleText(';; Function main (main, funcdef_no=0)\nint D.2978;\nsum_3 = sum_1 + i_2;\ngoto <bb 4>; [INV]');
assert.ok(!cleanedGimple.includes('funcdef_no'));
assert.ok(!cleanedGimple.includes('D.2978'));
assert.ok(!cleanedGimple.includes('[INV]'));
assert.match(cleanedGimple, /sum = sum \+ i;/);
assert.match(cleanedGimple, /goto label_1;/);
assert.ok(!/\bgoto\s*;/.test(cleanedGimple), 'cleanGimpleText must preserve goto targets');

// Step 9 sanitizer test: distinct labels and zero empty `goto ;`
const loopDumpSample = `<bb 2> [local count: 118111600]:
  sum_3 = 0;
  i_4 = 1;
  goto <bb 4>; [INV]
<bb 3> [local count: 955630225]:
  sum_7 = sum_1 + i_2;
  i_8 = i_2 + 1;
<bb 4> [local count: 1073741824]:
  if (i_2 <= 10)
    goto <bb 3>; [89.00%]
  else
    goto <bb 5>; [11.00%]
<bb 5> [local count: 118111600]:
  return sum_1;`;
const loopSanitized = sanitizeDumpText(loopDumpSample, { beginner: true });
assert.ok(!/\bgoto\s*;/.test(loopSanitized), 'Loop sum dump must never contain empty goto ;');
assert.match(loopSanitized, /\blabel_1:/);
assert.match(loopSanitized, /\blabel_2:/);
assert.match(loopSanitized, /goto label_3;/);
assert.match(loopSanitized, /goto label_4;/);

assert.match(describePass('einline'), /Copies a small helper function/);
assert.equal(describePassMeta('ccp1').plainTitle, 'Replace constants · CCP');
assert.match(describePass('unknown_custom_pass'), /Internal GCC cleanup step/);

// Specific instruction explanations
assert.match(describeInstruction('movabsq $4294967301, %rax'), /packs two small numbers/);
assert.equal(describeInstruction('movabsq $5, %rax'), 'copy a 64-bit value');
assert.equal(describeInstruction('sall $2, %eax'), 'shift the bits: a fast way to multiply or divide by 2, 4, 8');
assert.equal(describeInstruction('leaq (%rcx,%rdx,4), %rax'), 'calculate an address or do quick arithmetic');
assert.equal(describeInstruction('xorl %eax, %eax'), 'set it to zero');
assert.equal(describeInstruction('movl $55, %eax'), 'copy a value');
assert.equal(describeInstruction('cmp $10, %eax'), 'compare two values');
assert.equal(describeInstruction('test %eax, %eax'), 'check a value (often against zero)');
assert.equal(describeInstruction('call compute'), 'run a function');
assert.equal(describeInstruction('pushq %rbp'), 'save a value onto the stack');
assert.equal(describeInstruction('popq %rbp'), 'take a saved value back off the stack');
assert.equal(describeInstruction('ret'), 'finish and go back');
assert.equal(
  describeInstructionPair('cmpl $10, -8(%rbp)', 'jle .L3'),
  'jump to .L3 if value is less than or equal (10)'
);

// Solved in advance tests
const loopSumSim = runCInterpreter(EXAMPLES[0].code);
const loopSumO3Res = {
  ok: true,
  cfg: { main: 'digraph "main" { subgraph "cluster_main" { fn_0_basic_block_0 [label="ENTRY"]; fn_0_basic_block_1 [label="EXIT"]; fn_0_basic_block_2 [label="{\\<bb\\ 2\\>:|return 55;}"]; fn_0_basic_block_0:s -> fn_0_basic_block_2:n []; fn_0_basic_block_2:s -> fn_0_basic_block_1:n []; } }' },
  assemblyClean: 'main:\n    subq\t$40, %rsp\n    call\t__main\n    movl\t$55, %eax\n    addq\t$40, %rsp\n    ret'
};
const solvedLoopSum = analyzeSolvedInAdvance({ compileResult: loopSumO3Res, interpreterResult: loopSumSim });
assert.equal(solvedLoopSum.status, 'yes');
assert.equal(solvedLoopSum.value, 55);

const bubbleSim = runCInterpreter(EXAMPLES[2].code);
const bubbleO3Res = {
  ok: true,
  cfg: { bubble_sort: SAMPLE_DOT, main: loopSumO3Res.cfg.main },
  assemblyClean: 'bubble_sort:\n    ret\nmain:\n    movl\t$1, %eax\n    ret'
};
const solvedBubble = analyzeSolvedInAdvance({ compileResult: bubbleO3Res, interpreterResult: bubbleSim });
assert.notEqual(solvedBubble.status, 'yes');

const loopCallouts = buildOptimizationCallouts({
  o0Cfg: { main: SAMPLE_DOT },
  compileResult: loopSumO3Res,
  optLevel: 'O3',
  interpreterResult: loopSumSim
});
assert.ok(loopCallouts.includes('Solved at compile time (55)'));
assert.ok(loopCallouts.includes('Loop eliminated'));

// Verify C-subset interpreter across all examples (including expected unsupported messages)
const expectedReturns = {
  'loop-sum': 55,
  'recursive-factorial': 720,
  'bubble-sort': 1,
  'matrix-multiply': 2,
  'inlining-demo': 25,
  'constant-folding': 100,
  'dead-code-demo': 42,
  'array-sum': 72
};
const unsupportedIds = new Set([
  'hello-typo',
  'break-undeclared',
  'switch-demo',
  'struct-demo',
  'pointer-demo',
  'strlen-demo'
]);
for (const ex of EXAMPLES) {
  const sim = runCInterpreter(ex.code);
  if (unsupportedIds.has(ex.id)) {
    assert.equal(sim.supported, false);
    assert.ok(sim.reason && sim.reason.length > 0, `${ex.id} should explain unsupported reason`);
  } else {
    assert.equal(sim.supported, true, `${ex.id} interpreter failed: ${sim.reason}`);
    assert.equal(sim.returnValue, expectedReturns[ex.id], `${ex.id} return mismatch`);
    assert.ok(sim.steps.length > 0, `${ex.id} steps empty`);
    if (ex.id === 'bubble-sort') {
      const last = sim.steps[sim.steps.length - 1];
      assert.ok(last.comparisons > 0, 'Bubble sort should count comparisons');
      assert.ok(last.swaps > 0, 'Bubble sort should count swaps');
    }
  }
}

// Sanitizer regression tests (1a)
assert.equal(sanitizeDumpLine('97603131]:', { beginner: false }), '');
assert.equal(sanitizeDumpLine('<bb 2> [local count: 1073741824]:', { beginner: true }), 'label_2:');
assert.equal(sanitizeDumpLine('[probability: 89.00%]', { beginner: true }), '');
assert.equal(sanitizeDumpLine('# .MEM_4 = PHI <.MEM_2(2), .MEM_3(3)>', { beginner: true }), '');
const messyBlockDot = `digraph "main" {
subgraph "cluster_main" {
\tfn_0_basic_block_0 [label="ENTRY"];
\tfn_0_basic_block_1 [label="EXIT"];
\tfn_0_basic_block_2 [label="{ FREQ:0 |\\<bb\\ 2\\>\\ [local\\ count:\\ 97603131]:\\l|97603131]:\\l|#\\ .MEM_2\\ =\\ PHI\\ \\<.MEM_1(0)\\>\\l|sum_3\\ =\\ 0;\\ [100.00%]\\l}"];
\tfn_0_basic_block_0:s -> fn_0_basic_block_2:n [];
\tfn_0_basic_block_2:s -> fn_0_basic_block_1:n [];
}
}`;
const messyParsed = parseDotCfg(messyBlockDot);
const messyJoined = messyParsed.nodes.flatMap((n) => n.lines).map((l) => sanitizeDumpLine(l, { beginner: true })).join('\n');
assert.ok(!/\[local count|\[probability|97603131\]:|\.MEM_/.test(messyJoined), `Unexpected dump fragment: ${messyJoined}`);
assert.match(messyJoined, /sum = 0;/);

const sanitizedMulti = sanitizeDumpText('int D.2978;\n<bb 3> [local count: 100]:\n97603131]:\nsum_5 = sum_1 + i_2; [50.00%]', { beginner: true });
assert.ok(!sanitizedMulti.includes('D.2978') && !sanitizedMulti.includes('97603131]:') && !sanitizedMulti.includes('[local count'));

// Friendly compile error explanations (1i)
const semiErr = explainCompileError("main.c:4:34: error: expected ';' before 'return'");
assert.match(semiErr.title, /Missing semicolon/i);
assert.match(semiErr.hint, /;/);
const undeclErr = explainCompileError("main.c:3:12: error: 'totl' undeclared (first use in this function)");
assert.match(undeclErr.title, /Unknown name "totl"/);

// Unsupported interpreter messages (1j)
const ptrSim = runCInterpreter('int main() { int x = 5; int *p = &x; return *p; }');
assert.equal(ptrSim.supported, false);
assert.match(ptrSim.reason, /does not support pointers/i);

const structSim = runCInterpreter('struct Point { int x; int y; }; int main() { return 0; }');
assert.equal(structSim.supported, false);
assert.match(structSim.reason, /does not support structs/i);

// Share link round-trip test (6b)
const shareHash = await encodeShareHash({
  code: EXAMPLES[0].code,
  lang: 'c',
  optLevel: 'O2',
  activeTab: 'compare',
  activeStageId: 'assembly'
});
assert.ok(shareHash.startsWith('#share='));
const restored = await decodeShareHash(shareHash);
assert.equal(restored?.code, EXAMPLES[0].code);
assert.equal(restored?.optLevel, 'O2');
assert.equal(restored?.activeTab, 'compare');
assert.equal(restored?.activeStageId, 'assembly');

// Interpreter 5,000-step safety limit test (8a)
const heavyLoop = runCInterpreter('int main() { int s = 0; for (int i = 0; i < 6000; i++) s++; return s; }');
assert.equal(heavyLoop.supported, true);
assert.equal(heavyLoop.truncated, true);
assert.equal(heavyLoop.totalSteps, 5000);

console.log('PASS dotParser, analysis, passDescriptions, glossary & cInterpreter');
