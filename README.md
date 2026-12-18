# GCC Lens

An interactive web observatory that opens the black box of the **GCC** compiler. Paste C or C++ code, pick an optimization level (`-O0` through `-Os`), and watch how real `gcc`, `g++`, and `objdump` transform your program one stage at a time — pairing plain English with real compiler internals in **Two-Voice** typography.

![GCC Lens desktop workbench](docs/screenshots/desktop-home.png)

---

## Design & Language Approach

GCC Lens uses a single unified **Two-Voice** editorial interface built around two tactile surfaces (**Paper** `#F7F4EA` on `#F1EDE0` and **Ink** `#0F2B21`, with `#CDF25A` lime highlights reserved strictly for active focus):

- **Plain English + Technical Mono**: Every stage, insight headline, instruction note, and diagram pairs plain words (`Newsreader` & `Inter Tight`) with exact compiler vocabulary (`IBM Plex Mono` — `GIMPLE`, `RTL`, `-O3`, register names).
- **Line Identity & Cross-Stage Linking**: Source lines are tagged with muted earth tones across the editor gutter, the 3-column Assembly guide, Flow Map nodes, and `Watch it run`. Clicking a line highlights its matching compiler output across stages.
- See [docs/DESIGN.md](docs/DESIGN.md) for the typography scale, color tokens, shared component primitives, and motion curves.

---

## Verified Features

- **Sticky Optimization Bar (`-O0` to `-Os`)**:
  - Compares instruction counts and `−delta` against `-O0` across all five levels in one slim sticky bar using parallel `POST /api/summary` calls, plus program `.text` byte size (compiled without `-g` debug info so sizes reflect actual code) and a `Compile` trigger.
- **Data-Driven Insight Headline & 14 Examples**:
  - Generates a live summary from actual CFG loop counts, instruction deltas, helper inlining, and compile-time constant folding.
  - Includes 14 built-in examples: *Loop sum*, *Recursive factorial*, *Bubble sort*, *Matrix multiply*, *Inlining demo*, *Constant folding demo*, *Dead code elimination*, *Array sum (vectorization)*, *Switch statement*, *Struct geometry*, *Simple pointer swap*, *String length loop*, *Break it: Missing semicolon*, and *Break it: Unknown variable*.
- **Six Real GCC Pipeline Stages**:
  - **(01) Your recipe · Source**: Lazy-loaded locally bundled Monaco editor (with plain `<textarea>` fallback if Monaco fails), `C / C++` language switch, `Ctrl/Cmd+Enter` compile, inline error markers, and friendly error explanations (`How to fix` hints + expandable raw GCC stderr).
  - **(02) Tidy & expand · Preprocess**: Cleaned `gcc -E` output with `Guide | Raw` view switch.
  - **(03) Tiny steps · GIMPLE**: Cleaned `-fdump-tree-gimple` three-address IR with numbered label preservation (`label_1`, `label_2`, …) and hover explanations.
  - **(04) Storage slots · RTL**: Cleaned `-fdump-rtl-expand` register-level IR.
  - **(05) CPU words · Assembly**: 3-Column Guide (`Code` + `"This part repeats"` loop tags, plain-English translation, and `gcc -S` instructions with hover/non-obvious instruction notes), an interactive **Before / after slider** comparing `-O0` vs optimized assembly, plus `List` and `Raw` views, `react-window` virtualization for long dumps, `More` actions (`Save .s`, `Save image` 1600px PNG poster export, `Copy share link`, `Copy GCC command`), and a copyable `gcc` command chip.
  - **(06) Machine bytes · Object**: Summary card showing `.text` program size and instruction count, plus clean `objdump -d -C` disassembly with an optional `Show machine bytes` toggle.
- **Four Explore Tabs**:
  - **Watch it run**: Safe bounded C-subset interpreter (`5,000`-step limit) with `Play`, `Back`, `Step`, `Next change`, `End`, `Reset`, `0.5x–4x` speeds, animated variable boxes, an animated **Array Visualizer** (comparisons & swaps counters), and a live call stack.
  - **Flow map**: Flat 2D SVG control-flow graph laid out with `dagre` (`START`, `CHECK`, `LOOP BODY`, `STEP`, `RETURN`, `END`, `yes`/`no` branches, `loop back` edges), `Before | After | Both` scale-matched comparison, clickable step inspector with sanitized GIMPLE code, and an animated road dot (capped at 40 blocks per function).
  - **What changed**: Three summary cards (instructions delta, loop elimination, and data-verified `"Solved in advance?"` check) above an expandable side-by-side diff (`-O0` through `-Os` on any stage).
  - **Passes**: 5-phase pass stepper grouping `-fdump-tree-all` passes, highlighting changed lines with `Show all internal passes` filtering and `react-window` virtualization.
- **Spotlight Tour, Glossary, Share Links & Accessibility**:
  - 5-step Spotlight Tour with `Esc` close followed by a 3-question quiz, searchable Glossary (`19+` terms with dotted-underline tooltips), URL-hash share links, keyboard shortcuts overlay (`?`, `1–6` stages, `[`/`]` opt levels), `Skip to main content` link, global/per-tab error boundaries, and `prefers-reduced-motion` support.

| Watch it run | Flow map | What changed | Passes |
| --- | --- | --- | --- |
| ![Watch it run](docs/screenshots/desktop-watch-run.png) | ![Flow map](docs/screenshots/desktop-flow-map.png) | ![What changed](docs/screenshots/desktop-what-changed.png) | ![Passes](docs/screenshots/desktop-passes.png) |

---

## Architecture

```text
+-----------------------------------+    POST /api/compile & /summary  +--------------------------------------+
|  web/ (React + Vite + Tailwind)   |  ----------------------------->  |  api/ (Node.js + Express)            |
|                                   |    { code, lang, optLevel }      |                                      |
|  - Lazy Monaco + Flow Map + Tabs  |                                  |  - GCC_BIN_DIR toolchain resolution  |
|  - 3-Column Asm + 1600px Poster   |  <-----------------------------  |  - .text size without -g debug info  |
|  - Dagre SVG Flow Map + Stepper   |    JSON: clean & raw stages,     |  - Coalesced in-flight + LRU Cache   |
|  - Bounded C Subset Interpreter   |          asmLineGroups, passes,  |  - Unique os.tmpdir() sandbox        |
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

# Backend tests across all examples, opt levels, sanitizer, and security validation
npm run test:api

# Frontend Flow map, analysis, typography token audit, and E2E GCC verification tests
npm run test:web

# ESLint + TypeScript check + Playwright smoke tests (desktop 1280px, tablet 768px, mobile 390px)
npm run lint
npm run typecheck
npm run test:smoke

# Production frontend build
npm run build
```

See [DEPLOY.md](DEPLOY.md) for container and Vercel deployment steps (`api/Dockerfile`, `render.yaml`, `web/vercel.json`).

---

## Safety Measures (`api/`)

- Unique `os.tmpdir()` directory per uncached compile, deleted in `finally`.
- `child_process.spawn` with argument arrays only (no shell interpolation).
- 10-second timeout killing the process tree, 50 KB source cap, per-IP rate limit with in-flight request deduplication & bounded concurrency, and 200 KB per-stage output cap.
- Pre-compile validation blocking null bytes, `#embed` / `#include_next` / `__has_embed`, absolute or Windows-drive `#include` paths, `..` traversal segments, and inline-asm `.incbin` / `.include` / `.file` directives; error paths sanitized to `main.c` / `main.cpp`.
- Non-root user setup in `api/Dockerfile` and non-code request logging (size, language, level, duration, status).

---

## Limitations

- **Watch it run C subset**: Supports `int` variables, arithmetic/logic, `if/else`, `for`/`while`, functions, recursion, and 1D/2D fixed `int` arrays (up to 5,000 steps). Programs using unsupported constructs (such as pointers or `switch` statements) display a specific explanation message while all GCC pipeline tabs continue working.
- **Single-file translation units**: Compiles a single C/C++ file (`-c`) with standard headers only.
- **Flow map cap**: Functions exceeding 40 basic blocks display a summary message instead of drawing the SVG flowchart.

Built with real GCC.
