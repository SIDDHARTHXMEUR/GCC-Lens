# GCC Lens

An interactive web observatory that opens the black box of the **GCC** compiler for students and developers who know nothing about compilers. Paste C or C++ code, pick an optimization level (`-O0` through `-Os`), and see every real step GCC takes to turn your code into a running program — explained in plain English with everyday analogies and flat, clearly labeled visuals.

---

## Why GCC Lens?

Most beginners treat `gcc` as magic: source code goes in, a program comes out. Understanding *how* a compiler turns a loop or helper function into CPU instructions — and *why* `-O3` makes programs shorter or faster — becomes clear when you can see each stage, line-by-line mappings, and side-by-side flowcharts built from **real `gcc`, `g++`, and `objdump` output**.

---

## Features

- **Beginner-First Explanations**:
  - **"In simple words"** sage cards on every stage using an everyday recipe/kitchen analogy.
  - **Dotted-underline jargon tooltips** (`compiler`, `CPU`, `register`, `instruction`, `optimization`, `loop`, `inline`, `assembly`, `binary`, `macro`) plus a header **Glossary** dialog.
  - **Beginner / Detailed** toggle (Beginner by default) and **Take the 60-second tour** guided walkthrough tailored to your active code.
- **Six Real Pipeline Stages**:
  - **(01) Source** — Monaco editor (`C` / `C++` toggle, `Ctrl/Cmd+Enter` compile, inline GCC error line markers).
  - **(02) Preprocess** — `gcc -E` output after `#include` and `#define` macros are resolved.
  - **(03) GIMPLE** — GCC's simplified single-step internal form (`-fdump-tree-gimple`), trimmed of compiler noise by default with a **Show raw output** toggle.
  - **(04) RTL** — Register Transfer Language (`-fdump-rtl-expand`), trimmed of verbose `(note ...)` blocks by default.
  - **(05) Assembly** — **Code-to-Assembly line mapping** pairing each source line on the left with its matching CPU instructions on the right and plain-English instruction meanings (`mov`, `add`, `cmp`, `jmp`/`jle`, `call`, `ret`, etc.), plus a plain list and raw output toggle.
  - **(06) Object** — Disassembled machine code from the compiled `.o` file (`objdump -d -C`).
- **Flow Map (`Flow map` tab)**:
  - Flat 2D SVG flowchart laid out top-to-bottom with `dagre`, using plain labels (`START`, `CHECK`, `LOOP BODY`, `STEP`, `END`) and a summary of loop and decision counts.
  - Shows `-O0` and the active optimization level side by side with a step-count comparison, plus click-to-inspect details (capped at 40 boxes for readability).
- **What Changed? (`What changed?` tab)**:
  - Rule-based plain-English summary at the top (instruction percent change, byte size change, loop removal, inlining, compile-time constant folding) above a soft-tinted side-by-side diff (defaults to Assembly at `-O0` vs `-O3`).
- **The Optimizer Step by Step (`Optimizer step by step` tab)**:
  - Horizontal stepper across GCC's `-fdump-tree-all` passes with plain names, one-line explanations, changed-line highlights, and a **Show only passes that changed something** filter.
- **Seven Built-in Examples**: *Loop sum*, *Recursive factorial*, *Bubble sort*, *Matrix multiply*, *Inlining demo*, *Constant folding demo*, and *Hello with a typo* (demonstrates friendly error reporting).

---

## Architecture

```text
+-----------------------------------+        POST /api/compile         +--------------------------------------+
|  web/ (React + Vite + Tailwind)   |  ----------------------------->  |  api/ (Node.js + Express)            |
|                                   |    { code, lang, optLevel }      |                                      |
|  - Monaco Editor & 60s Tour       |                                  |  - GCC_BIN_DIR toolchain resolution  |
|  - Code <-> Assembly Line Mapping |  <-----------------------------  |  - SHA-256 LRU Cache (100 entries)   |
|  - Flat 2D SVG Flow Map (dagre)   |    JSON: clean & raw stages,     |  - Unique os.tmpdir() sandbox        |
|  - What Changed? & Pass Stepper   |          asmLineGroups, passes,  |  - Parallel gcc/g++ & objdump calls  |
+-----------------------------------+          cfg, stats, errors      +--------------------------------------+
```

### Tech Stack

- **Frontend (`web/`)**: React 18, Vite 6, Tailwind CSS, `@monaco-editor/react`, `framer-motion`, `dagre`, `react-diff-viewer-continued`, and self-hosted `@fontsource` fonts (`Newsreader`, `Inter Tight`, `IBM Plex Mono`).
- **Backend (`api/`)**: Node.js (ESM), Express, `cors`, `express-rate-limit`, invoking native `gcc`, `g++`, and `objdump`.

---

## Local Setup

### Prerequisites

- **Node.js** 20+ and **npm**
- **Modern GCC (version 11 or higher; 12+ recommended)** with `gcc`, `g++`, and `objdump`:
  - **Windows (recommended: MSYS2 UCRT64)**:
    1. Install MSYS2 (`winget install --id MSYS2.MSYS2 -e`)
    2. In MSYS2 bash: `pacman -Syu --noconfirm` then `pacman -S --noconfirm --needed mingw-w64-ucrt-x86_64-gcc mingw-w64-ucrt-x86_64-binutils`
    3. Put `C:\msys64\ucrt64\bin` at the front of your `PATH` and/or set `GCC_BIN_DIR=C:\msys64\ucrt64\bin` in `api/.env`.
  - **Linux (Debian/Ubuntu)**: `sudo apt-get update && sudo apt-get install -y gcc g++ binutils`

### Configuration (`api/.env`)

Copy `api/.env.example` to `api/.env`:

```env
PORT=8080
ALLOWED_ORIGIN=http://localhost:5173
GCC_BIN_DIR=C:\msys64\ucrt64\bin
```

`GCC_BIN_DIR` is optional on Linux if `gcc`, `g++`, and `objdump` are already on `PATH`. When set, the API always invokes the compiler binaries and passes `GCC_BIN_DIR` in child `PATH` so Windows terminals with an older `PATH` still pick up the modern toolchain. `GET /health` reports `gccVersion` and `gccMajor`, and the UI displays the active GCC version in the footer (warning if `< 11`).

### Install & Run

```bash
npm --prefix api install
npm --prefix web install
npm run dev
```

Open **http://localhost:5173** in your browser (API runs on **http://localhost:8080**).

### Run Tests & Build

```bash
# Runs api/test-compile.js (all 7 examples at O0/O3) + api/test/compile.test.js
npm run test:api

# Frontend DOT Flow map, pass description, and instruction glossary unit tests
node web/test/dotParser.test.mjs

# Production frontend bundle
npm run build
```

---

## Safety Measures (`api/`)

- Compiles inside a unique `os.tmpdir()` directory per uncached request, always removed in a `finally` block.
- Spawns `gcc`, `g++`, and `objdump` using `child_process.spawn` argument arrays (no shell interpolation).
- Enforces a **10-second timeout** (`SIGKILL`), **50 KB** source limit, and **60 req/min** per-IP rate limiting.
- Rejects `#include`, `#include_next`, and `#import` directives containing absolute paths or `..` segments.
- Strips temporary directory paths from compiler stderr and dump outputs.
- Production `api/Dockerfile` runs as non-root `appuser` on `node:20-bookworm-slim`.

---

## Deployment

See [DEPLOY.md](./DEPLOY.md) for instructions on deploying `api/` (Render/Railway Docker) and `web/` (Vercel).

---

## Limitations

- **Single-file translation units**: Compiles a single C/C++ file (`-c`) with standard headers only; multi-file linking and external libraries are not supported.
- **Flow map cap**: Functions with more than 40 basic blocks display a message instead of drawing the flowchart so labels remain readable.
- **Cold starts on free hosting**: Render/Railway free tiers may sleep when idle (`"Waking the compiler..."` indicator + single auto-retry built in).

Built with real GCC.
