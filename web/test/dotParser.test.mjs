import assert from 'node:assert/strict';
import { parseDotCfg } from '../src/lib/dotParser.js';
import { describePass, describePassMeta } from '../src/data/passDescriptions.js';
import { describeInstruction } from '../src/data/glossary.js';
import { runCInterpreter } from '../src/lib/cInterpreter.js';
import { EXAMPLES } from '../src/data/examples.js';

const SAMPLE_DOT = `digraph "main" {
overlap=false;
subgraph "cluster_main" {
\tstyle="dashed";
\tcolor="black";
\tlabel="main ()";
\tsubgraph cluster_0_1 {
\tstyle="filled";
\tcolor="darkgreen";
\tfillcolor="grey88";
\tlabel="loop 1";
\tfn_0_basic_block_4 [shape=record,style=filled,fillcolor=lightgrey,label="{ FREQ:0 |\\<bb\\ 4\\>:\\l\\
|#\\ s_1\\ =\\ PHI\\ \\<s_3(2),\\ s_5(3)\\>\\l\\
|if\\ (i_2\\ \\<=\\ 9)\\l\\
\\ \\ goto\\ \\<bb\\ 3\\>;\\l\\
else\\l\\
\\ \\ goto\\ \\<bb\\ 5\\>;\\l\\
}"];
\tfn_0_basic_block_3 [shape=record,style=filled,fillcolor=lightgrey,label="{ FREQ:0 |\\<bb\\ 3\\>:\\l\\
|s_5\\ =\\ s_1\\ +\\ i_2;\\l\\
|i_6\\ =\\ i_2\\ +\\ 1;\\l\\
}"];
\t}
\tfn_0_basic_block_0 [shape=Mdiamond,style=filled,fillcolor=white,label="ENTRY"];
\tfn_0_basic_block_1 [shape=Mdiamond,style=filled,fillcolor=white,label="EXIT"];
\tfn_0_basic_block_2 [shape=record,style=filled,fillcolor=lightgrey,label="{ FREQ:0 |\\<bb\\ 2\\>:\\l\\
|s_3\\ =\\ 0;\\l\\
|i_4\\ =\\ 0;\\l\\
goto\\ \\<bb\\ 4\\>;\\l\\
}"];
\tfn_0_basic_block_5 [shape=record,style=filled,fillcolor=lightgrey,label="{ FREQ:0 |\\<bb\\ 5\\>:\\l\\
|return\\ s_1;\\l\\
}"];
\tfn_0_basic_block_0:s -> fn_0_basic_block_2:n [style="solid,bold",color=blue,weight=100,constraint=true, label="[0%]"];
\tfn_0_basic_block_2:s -> fn_0_basic_block_4:n [style="solid,bold",color=blue,weight=100,constraint=true, label="[0%]"];
\tfn_0_basic_block_3:s -> fn_0_basic_block_4:n [style="dotted,bold",color=blue,weight=10,constraint=false, label="[0%]"];
\tfn_0_basic_block_4:s -> fn_0_basic_block_3:n [style="solid,bold",color=black,weight=10,constraint=true, label="[0%]"];
\tfn_0_basic_block_4:s -> fn_0_basic_block_5:n [style="solid,bold",color=black,weight=10,constraint=true, label="[0%]"];
\tfn_0_basic_block_5:s -> fn_0_basic_block_1:n [style="solid,bold",color=black,weight=10,constraint=true, label="[0%]"];
\tfn_0_basic_block_0:s -> fn_0_basic_block_1:n [style="invis",constraint=true];
}
}`;

const parsed = parseDotCfg(SAMPLE_DOT);
assert.equal(parsed.tooLarge, false);
assert.equal(parsed.nodes.length, 6);
assert.equal(parsed.edges.length, 6); // invis edge skipped

const bb3 = parsed.nodes.find((n) => n.shortLabel === 'BB 3');
assert.ok(bb3, 'BB 3 parsed');
assert.equal(bb3.lines[0], 's_5 = s_1 + i_2;');
assert.equal(bb3.instructionCount, 2);

const backEdge = parsed.edges.find(
  (e) => e.source === 'fn_0_basic_block_3' && e.target === 'fn_0_basic_block_4'
);
assert.ok(backEdge?.isBackEdge, 'Back-edge detected');
assert.equal(parsed.loopCount, 1);
assert.equal(parsed.decisionCount, 1);

const bb4 = parsed.nodes.find((n) => n.shortLabel === 'BB 4');
assert.equal(bb4?.plainTitle, 'CHECK');
assert.equal(bb3.plainTitle, 'LOOP BODY');

assert.match(describePass('einline'), /Copy a small function/);
assert.equal(describePassMeta('ccp1').plainTitle, 'Constant propagation');
assert.match(describePass('unknown_custom_pass'), /Internal GCC cleanup step/);
assert.equal(describeInstruction('movl $55, %eax'), 'copy a value');
assert.equal(describeInstruction('ret'), 'finish and go back');

// Verify C-subset interpreter on all 7 examples
const expectedReturns = {
  'loop-sum': 55,
  'recursive-factorial': 720,
  'bubble-sort': 1,
  'matrix-multiply': 2,
  'inlining-demo': 25,
  'constant-folding': 100
};
for (const ex of EXAMPLES) {
  const sim = runCInterpreter(ex.code);
  if (ex.id === 'hello-typo') {
    assert.equal(sim.supported, false);
  } else {
    assert.equal(sim.supported, true, `${ex.id} interpreter failed: ${sim.reason}`);
    assert.equal(sim.returnValue, expectedReturns[ex.id], `${ex.id} return mismatch`);
    assert.ok(sim.steps.length > 0, `${ex.id} steps empty`);
  }
}

console.log('PASS dotParser, passDescriptions, glossary & cInterpreter');
