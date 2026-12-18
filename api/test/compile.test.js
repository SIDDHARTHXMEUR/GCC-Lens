import assert from 'node:assert/strict';
import { once } from 'node:events';
import os from 'node:os';
import { startServer } from '../src/index.js';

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
    int a[4][4] = {{1}};
    int b[4][4] = {{2}};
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
  }
];

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  assert.equal(res.status, 200);
  return res.json();
}

const server = await startServer(0);
if (!server.listening) await once(server, 'listening');
const addr = server.address();
const baseUrl = `http://127.0.0.1:${addr.port}`;

try {
  // 1. Health check
  const healthRes = await fetch(`${baseUrl}/health`);
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.ok, true);
  assert.ok(healthJson.gccMajor >= 12, `Expected GCC >= 12, got ${healthJson.gccVersion}`);
  console.log('PASS /health', healthJson.gccVersion);

  // 2. All 6 examples at O0 and O3
  for (const ex of EXAMPLES) {
    for (const optLevel of ['O0', 'O3']) {
      const data = await postJson(`${baseUrl}/api/compile`, {
        code: ex.code,
        lang: ex.lang,
        optLevel
      });
      assert.equal(data.ok, true, `${ex.name} (${optLevel}) failed: ${data.errors}`);
      assert.ok(data.preprocessed.length > 0, `${ex.name} preprocessed empty`);
      assert.ok(data.gimple.length > 0, `${ex.name} gimple empty`);
      assert.ok(data.optimized.length > 0, `${ex.name} optimized empty`);
      assert.ok(data.rtl.length > 0, `${ex.name} rtl empty`);
      assert.ok(data.assembly.length > 0, `${ex.name} assembly empty`);
      assert.ok(data.disassembly.length > 0, `${ex.name} disassembly empty`);
      assert.ok(Array.isArray(data.passes) && data.passes.length > 5, `${ex.name} passes empty`);
      assert.ok(Object.keys(data.cfg).length > 0, `${ex.name} cfg empty`);
      assert.ok(data.stats.asmInstructions > 0, `${ex.name} asmInstructions 0`);
      assert.ok(data.stats.objectBytes > 0, `${ex.name} objectBytes 0`);

      for (const field of ['preprocessed', 'gimple', 'optimized', 'rtl', 'assembly', 'disassembly']) {
        assert.ok(!data[field].includes('\r'), `${ex.name} ${field} contains \\r`);
      }

      // Check sorted passes
      for (let i = 1; i < data.passes.length; i += 1) {
        assert.ok(
          data.passes[i].index >= data.passes[i - 1].index,
          `${ex.name} passes not sorted`
        );
      }

      console.log(
        `PASS ${ex.name} [${optLevel}] -> passes:${data.passes.length} fns:${Object.keys(data.cfg).join(',')} asm:${data.stats.asmInstructions} bytes:${data.stats.objectBytes}`
      );
    }
  }

  // 3. C++ test
  const cppRes = await postJson(`${baseUrl}/api/compile`, {
    code: `int add(int a, int b) { return a + b; }\nint main() { return add(20, 22); }`,
    lang: 'cpp',
    optLevel: 'O2'
  });
  assert.equal(cppRes.ok, true);
  assert.ok(Object.keys(cppRes.cfg).length >= 1);
  console.log('PASS C++ compile');

  // 4. Syntax error returns ok: false cleanly without server paths
  const errRes = await postJson(`${baseUrl}/api/compile`, {
    code: 'int main() { return unknown_var; }',
    lang: 'c',
    optLevel: 'O0'
  });
  assert.equal(errRes.ok, false);
  assert.ok(errRes.errors.length > 0);
  assert.ok(!errRes.errors.includes(os.tmpdir()));
  console.log('PASS syntax error handling');

  // 5. Unsafe #include rejected
  const unsafeAbs = await postJson(`${baseUrl}/api/compile`, {
    code: '#include "/etc/passwd"\nint main() { return 0; }',
    lang: 'c',
    optLevel: 'O0'
  });
  assert.equal(unsafeAbs.ok, false);
  assert.match(unsafeAbs.errors, /Blocked unsafe #include/);

  const unsafeDotDot = await postJson(`${baseUrl}/api/compile`, {
    code: '#include "../secret.h"\nint main() { return 0; }',
    lang: 'c',
    optLevel: 'O0'
  });
  assert.equal(unsafeDotDot.ok, false);
  assert.match(unsafeDotDot.errors, /Blocked unsafe #include/);

  // 5b. Step 7a security checks: Windows drive, #embed, #include_next, __has_embed, asm .incbin/.include/.file, null bytes, obfuscated line continuations
  const securityVectors = [
    ['Windows drive path', '#include "C:\\Windows\\win.ini"\nint main(){return 0;}', /Blocked unsafe #include/],
    ['#embed', '#embed "/etc/passwd"\nint main(){return 0;}', /#embed/],
    ['#include_next', '#include_next <stdio.h>\nint main(){return 0;}', /#include_next/],
    ['__has_embed', 'int main(){ return __has_embed("x"); }', /__has_embed/],
    ['line continuation obfuscation', '#inclu\\\nde <../secret.h>\nint main(){return 0;}', /Blocked unsafe #include/],
    ['comment obfuscation', '#/* trick */include "/etc/shadow"\nint main(){return 0;}', /Blocked unsafe #include/],
    ['asm .incbin', 'int main(){ asm(".incbin \\"/etc/passwd\\""); return 0; }', /Blocked unsafe assembly directive/],
    ['asm .include', 'int main(){ __asm__(".include \\"x\\""); return 0; }', /Blocked unsafe assembly directive/],
    ['asm \\\\.file', 'int main(){ asm("\\\\.file \\"/etc/passwd\\""); return 0; }', /Blocked unsafe assembly directive/],
    ['null byte', 'int main(){\0return 0;}', /null bytes/]
  ];
  for (const [label, badCode, pattern] of securityVectors) {
    const res = await postJson(`${baseUrl}/api/compile`, { code: badCode, lang: 'c', optLevel: 'O0' });
    assert.equal(res.ok, false, `${label} should be rejected`);
    assert.match(res.errors, pattern, `${label} mismatch: ${res.errors}`);
  }
  console.log('PASS all Step 7a security validation rules');

  // 6. Lightweight summary endpoint matches full compile instruction counts
  const sumRes = await postJson(`${baseUrl}/api/summary`, {
    code: EXAMPLES[0].code,
    lang: 'c'
  });
  assert.equal(sumRes.ok, true);
  assert.deepEqual(Object.keys(sumRes.counts).sort(), ['O0', 'O1', 'O2', 'O3', 'Os'].sort());
  const loopO0 = await postJson(`${baseUrl}/api/compile`, {
    code: EXAMPLES[0].code,
    lang: 'c',
    optLevel: 'O0'
  });
  const loopO3 = await postJson(`${baseUrl}/api/compile`, {
    code: EXAMPLES[0].code,
    lang: 'c',
    optLevel: 'O3'
  });
  assert.equal(sumRes.counts.O0, loopO0.stats.asmInstructions);
  assert.equal(sumRes.counts.O3, loopO3.stats.asmInstructions);
  console.log('PASS /api/summary counts match /api/compile', sumRes.counts);

  // 7. Concurrent identical requests coalesce cleanly
  const freshSnippet = 'int main() { volatile int x = 7; return x + 5; }';
  const [c1, c2] = await Promise.all([
    postJson(`${baseUrl}/api/compile`, { code: freshSnippet, lang: 'c', optLevel: 'O1' }),
    postJson(`${baseUrl}/api/compile`, { code: freshSnippet, lang: 'c', optLevel: 'O1' })
  ]);
  assert.equal(c1.ok, true);
  assert.equal(c2.ok, true);
  assert.equal(c1.stats.asmInstructions, c2.stats.asmInstructions);
  console.log('PASS concurrent compile coalescing');

  console.log('ALL API TESTS PASSED');
} finally {
  server.close();
}
