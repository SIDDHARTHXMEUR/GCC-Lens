# GCC Lens

An interactive web observatory that opens the black box of the **GCC** compiler. Paste C or C++ code, pick an optimization level (`-O0` through `-Os`), and inspect every real transformation stage GCC runs — from preprocessing and GIMPLE passes to RTL, assembly, disassembled machine code, and interactive 2D/3D control-flow graphs.

---

## Why GCC Lens?

Most students and developers treat `gcc` as a black box: source code goes in, a binary comes out. Understanding *why* `-O3` eliminates a loop, inlines a helper function, or collapses constant math is much easier when you can see the compiler's intermediate steps side by side and inspect the control-flow graph visually.

GCC Lens runs **real `gcc`, `g++`, and `objdump`** on a backend server (no simulated compiler) and presents the output in a calm, plain-English interface built for learning.

---

## Features

- **Six Real Pipeline Stages**:
  - **(01) Source** — Monaco editor (`C` / `C++` toggle, line numbers, `Ctrl/Cmd+Enter` compile shortcut, inline GCC error line markers).
  - **(02) Preprocess** — Raw `gcc -E` output after `#define` macros and `#include` directives are expanded.
  - **(03) GIMPLE** — GCC's simplified three-address intermediate representation (`-fdump-tree-gimple`).
  - **(04) RTL** — Register Transfer Language lowering (`-fdump-rtl-expand`), closer to hardware registers.
  - **(05) Assembly** — Human-readable CPU instructions (`-S -g -fverbose-asm`).
  - **(06) Object** — Disassembled machine code from the compiled object file (`objdump -d -C`).
- **Optimization Controls & Live Stats**: Switch between `-O0`, `-O1`, `-O2`, `-O3`, and `-Os` (auto-recompiles after 400ms), with animated assembly instruction count, object file byte size, and deltas versus `-O0`.
- **2D & 3D Control-Flow Graph (`Graph` tab)**:
  - Parses GCC's DOT graph dumps (`-fdump-tree-optimized-graph`, with `-fdump-tree-cfg-graph` fallback) using `dagre` layout.
  - Renders basic blocks as flat-shaded architectural boxes sized by operation count in an orthographic Three.js scene (`@react-three/fiber` + `@react-three/drei`) with a 2D SVG fallback toggle.
  - **Layered Optimization View**: Stacks the `-O0` baseline graph above the active optimization level's graph, fading eliminated/merged blocks and reporting how many blocks GCC removed.
  - Includes a 60-block render cap per function so oversized CFGs never freeze the browser.
- **Side-by-Side Diff (`Compare` tab)**: Compare any compilation stage across any two optimization levels (`O0`–`Os`) using `react-diff-viewer-continued`.
- **Pass Scrubber (`Passes` tab)**: Scrub horizontally (drag or Left/Right arrow keys) through GCC's `-fdump-tree-all` passes, with plain-English explanations and highlighted lines changed since the previous pass.
- **Six Built-in Examples**: *Loop sum*, *Recursive factorial*, *Bubble sort*, *Matrix multiply*, *Inlining demo*, and *Constant folding demo*, each with a note on what to look for between `-O0` and `-O3`.

---

## How GCC's Stages Work (Plain English)

1. **Preprocess (`-E`)**: Resolves `#` directives before parsing — macros are substituted and header files are pasted in.
2. **GIMPLE (`-fdump-tree-gimple`)**: Breaks complex expressions into tiny, single-operation steps so optimization passes can analyze them easily.
3. **Tree Optimization Passes (`-fdump-tree-all`)**: Dozens of small passes simplify constants, inline small functions, remove dead code, and restructure loops.
4. **RTL (`-fdump-rtl-expand`)**: Translates simplified GIMPLE operations into Register Transfer Language shaped around target CPU registers.
5. **Assembly (`-S`)**: Emits human-readable CPU instructions and assembler directives.
6. **Object / Disassembly (`-c` + `objdump -d -C`)**: Assembles instructions into machine-code bytes in an `.o` object file and disassembles them back with offsets and opcodes.

---

## Architecture

```text
+-----------------------------------+        POST /api/compile         +--------------------------------------+
|  web/ (React + Vite + Tailwind)   |  ----------------------------->  |  api/ (Node.js + Express)            |
|                                   |    { code, lang, optLevel }      |                                      |
|  - Monaco Editor                  |                                  |  - Input validation & #include guard |
|  - Pipeline Stage Viewer          |  <-----------------------------  |  - SHA-256 LRU Cache (100 entries)   |
|  - 2D SVG & 3D Three.js CFG       |    JSON: stages, passes, cfg,    |  - Unique os.tmpdir() sandbox        |
|  - Compare Diff & Pass Scrubber   |          stats, errors           |  - Parallel gcc/g++ & objdump calls  |
+-----------------------------------+                                  +--------------------------------------+
```

### Tech Stack

- **Frontend (`web/`)**: React 18, Vite 6, Tailwind CSS, `@monaco-editor/react`, `framer-motion`, `three`, `@react-three/fiber`, `@react-three/drei`, `dagre`, `react-diff-viewer-continued`, and self-hosted `@fontsource` fonts (`Newsreader`, `Inter Tight`, `IBM Plex Mono`).
- **Backend (`api/`)**: Node.js (ESM), Express, `cors`, `express-rate-limit`, invoking native `gcc`, `g++`, and `objdump`.

---

## Local Setup

### Prerequisites

- **Node.js** 20+ and **npm**
- **GCC toolchain** (`gcc`, `g++`, `objdump` on `PATH`)
  - **Windows**: Install MSYS2 (`winget install MSYS2.MSYS2`), then in the **MSYS2 UCRT64** shell run `pacman -S --noconfirm mingw-w64-ucrt-x86_64-gcc` and add `C:\msys64\ucrt64\bin` to `PATH` (MinGW GCC 6.3+ also works).
  - **Linux (Debian/Ubuntu)**: `sudo apt-get update && sudo apt-get install -y gcc g++ binutils`

### Install & Run

```bash
# 1. Install dependencies for both packages
npm --prefix api install
npm --prefix web install

# 2. Start both API (http://localhost:8080) and Web (http://localhost:5173)
npm run dev
```

### Run Tests & Build

```bash
# Backend integration tests (runs real gcc/g++/objdump against all 6 examples)
npm run test:api

# Frontend DOT parser & pass description unit test
node web/test/dotParser.test.mjs

# Production frontend build
npm run build
```

---

## Safety Measures (`api/`)

- Executed inside a unique temporary directory (`os.tmpdir()`) per uncached compile, always deleted in a `finally` block.
- Spawns `gcc`, `g++`, and `objdump` via `child_process.spawn` with argument arrays (no shell interpolation).
- Enforces a **10-second timeout** (`SIGKILL` on expiration), **50 KB** source limit, and **45 req/min** per-IP rate limiting.
- Rejects `#include`, `#include_next`, and `#import` directives containing absolute paths or `..` segments.
- Strips temporary directory paths from compiler stderr and dump text before returning responses.
- Production `api/Dockerfile` runs under a non-root `appuser` on `node:20-bookworm-slim`.

---

## Deployment

See [DEPLOY.md](./DEPLOY.md) for step-by-step instructions for deploying `api/` on Render (via `render.yaml`) or Railway and `web/` on Vercel (via `web/vercel.json`).

---

## Limitations & Notes

- **Cold starts**: On free-tier container hosts (such as Render Free), the first request after idle sleep can take ~30–50 seconds while the container boots (`"Waking the compiler..."` indicator + automatic single retry are built in).
- **Single-file compilation**: GCC Lens compiles a single translation unit (`-c`) with standard headers only; multi-file linking and external third-party libraries are not supported.
- **Graph cap**: Functions exceeding 60 basic blocks display a guard message instead of rendering the CFG.
- **Visual verification note**: Local development environment did not have Chrome remote debugging enabled (`DevToolsActivePort`), so verification covered backend integration tests, DOT parser tests, and the Vite production bundle build.

Built with real GCC.
