# GCC Lens

An interactive web observatory that opens the black box of the **GCC** compiler. Paste C or C++ code, choose an optimization level (`-O0` through `-Os`), and watch how real `gcc`, `g++`, and `objdump` transform your program stage by stage — pairing plain-English explanations with real compiler internals and interactive 2D visualizations.

---

## Why GCC Lens?

Students and developers often treat `gcc` as magic: source code goes in, and a binary comes out. GCC Lens makes every intermediate representation, optimization pass, and control-flow transformation visible and understandable without oversimplifying the underlying compiler output.

---

## Key Features

### 1. Six Real GCC Pipeline Stages
- **(01) Source** — Locally bundled Monaco editor with a co-located **Example** picker, **C / C++** language switch, `Ctrl/Cmd+Enter` compile shortcut, inline GCC error markers, and bidirectional line-hover synchronization with Assembly and Flow Map.
- **(02) Preprocess** — Cleaned `gcc -E` output hiding internal `# <line>` compiler markers and collapsing standard headers (with a `Show raw output` toggle).
- **(03) GIMPLE** — Cleaned `-fdump-tree-gimple` three-address intermediate representation.
- **(04) RTL** — Cleaned `-fdump-rtl-expand` register-level intermediate representation.
- **(05) Assembly** — **3-Column Guide** pairing each C source line, a context-aware plain-English summary, and the emitted `gcc -S` instructions with plain-English meanings (including `cmp + jump` branch pairs, bit-shifts, `lea`, and zeroing idioms). Includes an inline **`Compare -O0`** diff overlay, `List` view, `Show raw output`, and **`Save .s`** download.
- **(06) Object** — Summary card reporting `.text` machine-code size (measured without `-g` debug info so sizes reflect actual program code) and instruction count, plus clean `objdump -d -r -C` disassembly with an optional `Show machine bytes` toggle.

### 2. Interactive Visual Explainers
- **Watch it run**: Bounded C-subset interpreter (`5,000`-step safety limit) running in the browser with `Play`, `Pause`, `Back`, `Step`, `Next change`, `End`, `Reset`, `0.5x–4x` speed controls, interactive scrub slider, animated variable memory boxes, **2D Live Call Stack** (showing frame depth and function inlining), **Array Visualizer** (comparisons & swaps counters), and 2D matrix cell highlights.
- **Flow map**: Flat 2D SVG control-flow graph laid out with `dagre` (`START`, `CHECK`, `LOOP BODY`, `STEP`, `RETURN`, `END`) featuring `true` / `false` / `loop back` edge pills, `-O0` vs optimized side-by-side comparison, clickable step inspector with cleaned GIMPLE, and an animated road traveler dot (capped at 40 basic blocks per function).
- **What changed?**: Three data-verified story cards (instruction delta, loop elimination / function inlining, and `"Solved in advance?"` compile-time constant evaluation) above a side-by-side diff viewer (`react-diff-viewer-continued`) for any stage and optimization level pair.
- **Optimizer step by step**: 5-phase pass stepper grouping `-fdump-tree-all` passes (`Read your code`, `Break it into tiny steps`, `Clean up and simplify`, `Speed tricks`, `Turn it into CPU instructions`), marking changed lines with `+` indicators, clickable change ticks, keyboard `ArrowLeft`/`ArrowRight` navigation, and a `Show everything` filter.

### 3. Speed Comparison & Guided Learning
- **Sticky Optimization Bar**: Instant switching between `-O0`, `-O1`, `-O2`, `-O3`, and `-Os` with live instruction and `.text` byte counters plus `-O0` deltas.
- **Instructions by Level (`Speed Bars`)**: Parallel instruction-count comparison across all five optimization levels powered by `POST /api/summary`.
- **60-Second Guided Tour + Quiz**: Interactive walkthrough tailored to the active code across all 6 stages, followed by a 3-question check.
- **Glossary & 7 Built-in Examples**: Dotted-underline tooltips for compiler terms, a searchable Glossary dialog, keyboard shortcuts (`?`, `1–6` stages), and 7 examples (*Loop sum*, *Recursive factorial*, *Bubble sort*, *Matrix multiply*, *Inlining demo*, *Constant folding demo*, and *Hello with a typo*).

---

## Tech Stack

- **Frontend (`/web`)**: React 18, Vite, Tailwind CSS, `@monaco-editor/react` + `monaco-editor`, `framer-motion`, `dagre`, `react-diff-viewer-continued`, and self-hosted `@fontsource` fonts (`Newsreader`, `Inter Tight`, `IBM Plex Mono`).
- **Backend (`/api`)**: Node.js, Express, `cors`, `express-rate-limit`, spawning real `gcc`, `g++`, and `objdump`.

---

## Architecture

```text
+-----------------------------------+    POST /api/compile & /summary  +--------------------------------------+
|  web/ (React + Vite + Tailwind)   |  ----------------------------->  |  api/ (Node.js + Express)            |
|                                   |    { code, lang, optLevel }      |                                      |
|  - Monaco Editor + 6 Stages       |                                  |  - GCC_BIN_DIR toolchain resolution  |
|  - Watch It Run + 2D Call Stack   |  <-----------------------------  |  - .text size without -g debug info  |
|  - Dagre SVG Flow Map + Stepper   |    JSON: clean & raw stages,     |  - Coalesced in-flight + LRU Cache   |
|  - Story Cards & Diff Viewer      |          asmLineGroups, passes,  |  - Unique os.tmpdir() sandbox        |
+-----------------------------------+          cfg, stats, errors      +--------------------------------------+
```

### API Endpoints
- `GET /health` — Returns `{ ok: true, gccVersion, gccMajor, gccBanner }`.
- `POST /api/compile` — Accepts `{ code, lang: "c" | "cpp", optLevel: "O0" | "O1" | "O2" | "O3" | "Os" }` and returns preprocessed, GIMPLE, optimized GIMPLE, RTL, assembly (`asmLineGroups`), disassembly, sorted passes, per-function CFG DOT graphs, and stats.
- `POST /api/summary` — Accepts `{ code, lang: "c" | "cpp" }` and returns assembly instruction counts across all five optimization levels in parallel.

---

## Local Setup

### Prerequisites

- **Node.js** 20+ and **npm**
- **Modern GCC (version 11 or higher; 12+ recommended)** with `gcc`, `g++`, and `objdump`:
  - **Windows (MSYS2 UCRT64 recommended)**:
    1. Install MSYS2: `winget install --id MSYS2.MSYS2 -e`
    2. In MSYS2 UCRT64 bash:
       ```bash
       pacman -Syu --noconfirm
       pacman -S --noconfirm --needed mingw-w64-ucrt-x86_64-gcc mingw-w64-ucrt-x86_64-binutils
       ```
    3. Prepend `C:\msys64\ucrt64\bin` to your `PATH` and set `GCC_BIN_DIR=C:\msys64\ucrt64\bin` in `api/.env` (see `api/.env.example`).
  - **Linux (Debian / Ubuntu)**:
    ```bash
    sudo apt-get update && sudo apt-get install -y gcc g++ binutils
    ```

### Install, Run, and Test

```bash
npm --prefix api install
npm --prefix web install

# Start both API (http://localhost:8080) and Web (http://localhost:5173)
npm run dev

# Backend tests across all examples, opt levels, /api/summary, and security checks
npm run test:api

# Frontend Flow Map, analysis, pass descriptions, glossary, and C interpreter tests
node web/test/dotParser.test.mjs
node web/test/e2e-analysis.test.mjs

# Production frontend build
npm run build
```

See [DEPLOY.md](DEPLOY.md) for container and Vercel deployment steps (`api/Dockerfile`, `render.yaml`, `web/vercel.json`).

---

## Safety Measures (`api/`)

- Unique `os.tmpdir()` directory per uncached compilation, always removed in a `finally` block.
- `child_process.spawn` with argument arrays only (no shell interpolation).
- 10-second `SIGKILL` execution timeout, 50 KB source size limit, and 240 req/min per-IP rate limit.
- In-flight request deduplication and 100-entry SHA-256 LRU cache for `/api/compile` and `/api/summary`.
- Pre-compile validation blocking absolute or `..` traversal `#include` paths, with temporary directory paths sanitized out of returned compiler errors.
- Non-root `appuser` execution in `api/Dockerfile`.

---

## Limitations

- **Watch it run C subset**: Supports `int` variables, arithmetic/logic, `if/else`, `for`/`while`, functions, recursion, and 1D/2D fixed `int` arrays (up to 5,000 steps). Programs using unsupported features (such as pointers or `printf`) show a friendly notice while all GCC compiler tabs continue working.
- **Single-file translation units**: Compiles a single C/C++ source file (`-c`) with standard headers only.
- **Flow map cap**: Functions with more than 40 basic blocks display a summary notice instead of drawing the SVG flowchart.

Built with real GCC.
