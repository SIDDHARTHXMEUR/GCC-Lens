# GCC Lens

An interactive web observatory that opens the black box of the **GCC** compiler for students and beginners who have never heard of a compiler. Paste C or C++ code, pick an optimization level (`-O0` through `-Os`), and watch how GCC transforms your code into a running program using **real `gcc`, `g++`, and `objdump` output** paired with animated 2D visual explainers.

---

## Why GCC Lens?

Most beginners treat `gcc` as magic: source code goes in, a program comes out. GCC Lens shows *what is happening and why it matters* in plain English — from live step-by-step execution (`Watch it run`) and the 6-station `Factory` conveyor to `Speed Bars`, a 3-column Assembly translator, flat 2D `Flow map` roadmaps, and `What changed?` story cards.

---

## Features

- **Unified Plain-English Experience**:
  - Plain-English `"Stage XX · Plain English"` boxes paired with a bold `(Stage)` editorial numeral motif, selective **dotted-underline tooltips** (`register`, `GIMPLE`, `RTL`, `basic block`, `inline`, `macro`), and a header **Glossary** dialog covering 14 compiler terms.
  - Clean compiler output by default (no directive noise or raw machine hex), with quiet inline toggles (`Show raw output`, `Show machine bytes`, `Show line-by-line diff`, `Show everything`) whenever you want the full compiler internals.
  - Rule-based optimization insight chips (such as `Solved at compile time (55)`, `Loop eliminated`, `Recursion turned into loop`, and `Helper function inlined`) computed directly from `-O0` vs active GCC CFG/assembly data, plus a one-click `Reset example` button when editing.
- **60-Second Guided Tour + 3-Question Quiz**:
  - Warm, plain-English walkthrough tailored to your active code across all 6 stages, followed by a 3-question check with instant feedback.
- **6-Stage Pipeline Strip (`Factory` conveyor)**:
  - Unified hairline 6-station strip (`Your code` -> `Macros & headers` -> `Simplified steps` -> `Hardware registers` -> `CPU instructions` -> `Machine bytes`) with live `In -> Out` transformation summary.
- **Watch It Run (`Watch it run` tab)**:
  - Safe bounded C-subset interpreter (`5,000`-step limit) running right in the browser with Play, Pause, Step, Back, `Next change`, `End`, Reset, `0.5x`–`4x` speed presets, interactive scrub slider, clickable source lines, playable example inputs (`N = 5/10/20`, `Shuffle array`), animated scalar boxes with change deltas, highlighted 2D matrix cells, and an **Array Visualizer** (bar heights with dark-green comparisons and lime swaps).
  - **Real Three.js 3D Execution Structures (`three`)**: renders an architectural **3D Call Stack Tower** for recursive/multi-function calls and **3D Array / Matrix Heightmap Prisms** for sorting arrays and matrices (`OrbitControls` + automatic fallback).
  - **Instruction Count Panel**: compares the instructions GCC wrote at `-O0` vs the active optimization level, with a clear note that GCC sometimes writes more instructions (such as loop unrolling) to make a program run faster.
- **Instructions by Level (`Speed Bars`)**:
  - Lazily compiles and caches all five optimization levels (`-O0`, `-O1`, `-O2`, `-O3`, `-Os`) inside one hairline 5-level strip.
- **Six Real Pipeline Stages**:
  - **(01) Source** — Tree-shaken locally bundled Monaco editor (`C` / `C++` toggle, `Ctrl/Cmd+Enter` compile, `1–6` stage shortcuts, `?` shortcuts modal, inline error markers, bidirectional line hover sync with Assembly and Flow map).
  - **(02) Preprocess** — Cleaned `gcc -E` output hiding internal `# <line>` compiler markers and collapsing standard headers (with `Show raw output` toggle).
  - **(03) GIMPLE** — Cleaned three-address steps (`-fdump-tree-gimple`).
  - **(04) RTL** — Cleaned Register Transfer Language (`-fdump-rtl-expand`).
  - **(05) Assembly** — **Three-column translation** pairing each C line, a context-aware plain-English summary, paired `cmp + jump` branch notes, and its CPU instructions + plain meanings, plus an inline **`Compare -O0`** ghost overlay toggle and a **`Save .s`** download button.
  - **(06) Object** — Summary card showing `.text` program size (excluding debug info) and instruction count, plus clean `objdump -d -r -C` disassembly (with `Show machine bytes` toggle and `__main (runtime setup)` annotation).
- **Flow Map (`Flow map` tab)**:
  - Flat 2D SVG flowchart laid out with `dagre` (`START`, `CHECK`, `LOOP BODY`, `STEP`, `RETURN`, `END`), plus an interactive **`2D Flat / 3D Model`** Three.js architectural view featuring extruded basic-block prisms, 3D curved loop tubes & cone arrowheads, `-O0` vs `-{opt}` dual stacked planes connected by vertical alignment rods, `Iso / Top / Layers` camera presets, `OrbitControls`, raycast block picking, and live animated 3D spheres (`Play dot` / `Step dot`). Clicking any box inspects its steps and highlights matching source lines in the Editor (capped at 40 boxes).
- **What Changed? (`What changed?` tab)**:
  - 3 interactive big-number story cards (instructions before -> after, loop removal or function inlining detection, and `"Solved in advance?"` — strictly verified against zero loops, immediate constant `%eax` return in `main`, and the Watch-it-run result, saying `"Not sure for this program"` whenever helper loops remain or it cannot be proven) plus an optional **`Predict first?`** interactive check.
- **Optimizer Step by Step (`Optimizer step by step` tab)**:
  - Groups GCC's GIMPLE passes into 5 friendly phases (`1 Read your code`, `2 Break it into tiny steps`, `3 Clean up and simplify`, `4 Speed tricks (loops, inlining)`, `5 Turn it into CPU instructions`), cleans SSA/function dump noise by default (`Show everything` toggle available), computes accurate `+added / -removed` line diffs across every pass, and marks passes that changed code with clickable lime timeline ticks.
- **Seven Built-in Examples**: *Loop sum*, *Recursive factorial*, *Bubble sort*, *Matrix multiply*, *Inlining demo*, *Constant folding demo*, and *Hello with a typo*.

---

## Architecture

```text
+-----------------------------------+        POST /api/compile         +--------------------------------------+
|  web/ (React + Vite + Tailwind)   |  ----------------------------->  |  api/ (Node.js + Express)            |
|                                   |    { code, lang, optLevel }      |                                      |
|  - Watch It Run C Interpreter     |                                  |  - GCC_BIN_DIR toolchain resolution  |
|  - Factory, Speed Bars, 3-Col Asm |  <-----------------------------  |  - .text size without -g debug info  |
|  - Flat 2D Flow Map (dagre SVG)   |    JSON: clean & raw stages,     |  - SHA-256 LRU Cache (100 entries)   |
|  - Story Cards & 5-Phase Stepper  |          asmLineGroups, passes,  |  - Unique os.tmpdir() sandbox        |
+-----------------------------------+          cfg, stats, errors      +--------------------------------------+
```

---

## Local Setup

### Prerequisites

- **Node.js** 20+ and **npm**
- **Modern GCC (version 11 or higher; 12+ recommended)** with `gcc`, `g++`, and `objdump`:
  - **Windows (recommended: MSYS2 UCRT64)**:
    1. Install MSYS2 (`winget install --id MSYS2.MSYS2 -e`)
    2. In MSYS2 bash: `pacman -Syu --noconfirm` then `pacman -S --noconfirm --needed mingw-w64-ucrt-x86_64-gcc mingw-w64-ucrt-x86_64-binutils`
    3. Prepend `C:\msys64\ucrt64\bin` to your `PATH` and set `GCC_BIN_DIR=C:\msys64\ucrt64\bin` in `api/.env`.
  - **Linux (Debian/Ubuntu)**: `sudo apt-get update && sudo apt-get install -y gcc g++ binutils`

### Install, Run, and Test

```bash
npm --prefix api install
npm --prefix web install

# Start both API (http://localhost:8080) and Web (http://localhost:5173)
npm run dev

# Backend tests across all 7 examples and all 5 opt levels (O0, O1, O2, O3, Os)
npm run test:api

# Frontend Flow map, passes, glossary, and C interpreter unit tests
node web/test/dotParser.test.mjs

# Production frontend bundle
npm run build
```

---

## Safety Measures (`api/`)

- Unique `os.tmpdir()` directory per uncached compile, deleted in `finally`.
- `child_process.spawn` with argument arrays only (no shell interpolation).
- 10-second `SIGKILL` timeout, 50 KB source cap, 60 req/min IP rate limit, blocked absolute/`..` `#include` paths, sanitized error paths, and non-root `appuser` in `api/Dockerfile`.

---

## Limitations

- **Watch it run C subset**: Supports `int` variables, arithmetic/logic, `if/else`, `for`/`while`, functions, recursion, and 1D/2D fixed `int` arrays (up to 5,000 steps). Programs using unsupported features (such as `printf` or pointers) show a friendly message while all GCC tabs continue working.
- **Single-file translation units**: Compiles a single C/C++ file (`-c`) with standard headers only.
- **Flow map cap**: Functions with more than 40 basic blocks display a message instead of drawing the flowchart.

Built with real GCC.
