import assert from 'node:assert/strict';
import { once } from 'node:events';
import { loadApiEnv } from './src/env.js';
import { startServer } from './src/index.js';

loadApiEnv();

const EXAMPLES = [
  {
    name: 'Loop sum',
    lang: 'c',
    code: `int main() {
    int sum = 0;
    for (int i = 1; i <= 10; i++) {
        sum += i;
    }
    return sum;
}`
  },
  {
    name: 'Recursive factorial',
    lang: 'c',
    code: `int factorial(int n) {
    if (n <= 1) return 1;
    return n * factorial(n - 1);
}

int main() {
    return factorial(6);
}`
  },
  {
    name: 'Bubble sort',
    lang: 'c',
    code: `void bubble_sort(int *arr, int n) {
    for (int i = 0; i < n - 1; i++) {
        for (int j = 0; j < n - i - 1; j++) {
            if (arr[j] > arr[j + 1]) {
                int tmp = arr[j];
                arr[j] = arr[j + 1];
                arr[j + 1] = tmp;
            }
        }
    }
}

int main() {
    int nums[5] = {5, 1, 4, 2, 8};
    bubble_sort(nums, 5);
    return nums[0];
}`
  },
  {
    name: 'Matrix multiply',
    lang: 'c',
    code: `void matmul(int a[4][4], int b[4][4], int c[4][4]) {
    for (int i = 0; i < 4; i++) {
        for (int j = 0; j < 4; j++) {
            int sum = 0;
            for (int k = 0; k < 4; k++) {
                sum += a[i][k] * b[k][j];
            }
            c[i][j] = sum;
        }
    }
}

int main() {
    int a[4][4] = {{1, 0, 0, 0}, {0, 1, 0, 0}, {0, 0, 1, 0}, {0, 0, 0, 1}};
    int b[4][4] = {{2, 0, 0, 0}, {0, 2, 0, 0}, {0, 0, 2, 0}, {0, 0, 0, 2}};
    int c[4][4] = {{0}};
    matmul(a, b, c);
    return c[0][0];
}`
  },
  {
    name: 'Inlining demo',
    lang: 'c',
    code: `static int square(int x) {
    return x * x;
}

int compute(int a, int b) {
    return square(a) + square(b);
}

int main() {
    return compute(3, 4);
}`
  },
  {
    name: 'Constant folding demo',
    lang: 'c',
    code: `#define SCALE 4

int main() {
    int a = 10 + 20 * 3;
    int b = a * SCALE - 80;
    return b / 2;
}`
  },
  {
    name: 'Dead code elimination',
    lang: 'c',
    code: `int main() { int keep = 42; int unused = 100 * 99; if (0) { keep = keep + unused; } return keep; }`
  },
  {
    name: 'Array sum',
    lang: 'c',
    code: `int main() { int nums[8] = {2,4,6,8,10,12,14,16}; int total = 0; for (int i = 0; i < 8; i++) total += nums[i]; return total; }`
  },
  {
    name: 'Switch statement',
    lang: 'c',
    code: `int reward(int r) { switch (r) { case 1: return 100; case 2: return 50; default: return 5; } }\nint main() { return reward(2); }`
  },
  {
    name: 'Struct geometry',
    lang: 'c',
    code: `struct Box { int w; int h; }; int main() { struct Box b = {6, 7}; return b.w * b.h; }`
  },
  {
    name: 'Simple pointer swap',
    lang: 'c',
    code: `void sw(int *a, int *b) { int t = *a; *a = *b; *b = t; } int main() { int x = 10, y = 25; sw(&x, &y); return x; }`
  },
  {
    name: 'String length loop',
    lang: 'c',
    code: `int len(const char *s) { int n = 0; while (s[n]) n++; return n; } int main() { return len("gcc"); }`
  },
  {
    name: 'Hello with a typo',
    lang: 'c',
    expectError: true,
    code: `#include <stdio.h>

int main() {
    printf("Hello, GCC Lens!\\n")
    return 0;
}`
  },
  {
    name: 'Break it: Unknown variable',
    lang: 'c',
    expectError: true,
    code: `int main() { int a = 1; return a + missing_var; }`
  }
];

const server = await startServer(0);
if (!server.listening) await once(server, 'listening');
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

try {
  const health = await (await fetch(`${baseUrl}/health`)).json();
  console.log('HEALTH:', JSON.stringify(health));
  assert.equal(health.ok, true);

  const loopSumStats = {};
  const bubbleStats = {};

  for (const ex of EXAMPLES) {
    for (const optLevel of ['O0', 'O1', 'O2', 'O3', 'Os']) {
      const res = await fetch(`${baseUrl}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: ex.code, lang: ex.lang, optLevel })
      });
      const data = await res.json();

      if (ex.expectError) {
        assert.equal(data.ok, false, `${ex.name} should fail compilation`);
        console.log(`[${ex.name} | ${optLevel}] ok:false errors:${data.errors.split('\n')[0]}`);
        continue;
      }

      assert.equal(data.ok, true, `${ex.name} (${optLevel}) failed: ${data.errors}`);
      assert.ok(!data.disassemblyNoBytes.includes("Can't get contents"), 'No objdump debug warnings');
      const populated = {
        preprocessed: Boolean(data.preprocessed?.trim()),
        gimple: Boolean(data.gimpleClean?.trim()),
        rtl: Boolean(data.rtlClean?.trim()),
        assembly: Boolean(data.assemblyClean?.trim()),
        asmLineGroups: Array.isArray(data.asmLineGroups) && data.asmLineGroups.length > 0,
        disassembly: Boolean(data.disassemblyNoBytes?.trim()),
        passes: data.passes?.length ?? 0,
        cfgFns: Object.keys(data.cfg || {}),
        asmInstructions: data.stats?.asmInstructions ?? 0,
        textBytes: data.stats?.textBytes ?? 0
      };
      console.log(`[${ex.name} | ${optLevel}]`, JSON.stringify(populated));
      assert.ok(populated.preprocessed && populated.gimple && populated.rtl && populated.assembly);
      assert.ok(populated.asmLineGroups && populated.disassembly);
      assert.ok(populated.passes > 0, `${ex.name} (${optLevel}) passes empty`);
      assert.ok(populated.cfgFns.length > 0, `${ex.name} (${optLevel}) cfg empty`);

      if (ex.name === 'Loop sum') {
        loopSumStats[optLevel] = {
          asmInstructions: populated.asmInstructions,
          textBytes: populated.textBytes
        };
      }
      if (ex.name === 'Bubble sort') {
        bubbleStats[optLevel] = {
          asmInstructions: populated.asmInstructions,
          textBytes: populated.textBytes
        };
      }
    }
  }

  assert.ok(
    loopSumStats.O0.asmInstructions > loopSumStats.O1.asmInstructions &&
      loopSumStats.O0.asmInstructions > loopSumStats.O3.asmInstructions &&
      loopSumStats.O0.textBytes > loopSumStats.O3.textBytes,
    `Expected Loop sum instructions and .text bytes to drop at O1/O3 vs O0, got ${JSON.stringify(loopSumStats)}`
  );
  assert.notEqual(
    bubbleStats.O1.asmInstructions,
    bubbleStats.O3.asmInstructions,
    `Expected Bubble sort O1 vs O3 to differ, got ${JSON.stringify(bubbleStats)}`
  );
  console.log('Loop sum 5-level stats:', JSON.stringify(loopSumStats));
  console.log('Bubble sort 5-level stats:', JSON.stringify(bubbleStats));

  console.log('ALL TEST-COMPILE CHECKS PASSED');
} finally {
  server.close();
}
