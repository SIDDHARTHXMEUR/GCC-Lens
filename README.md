<div align="center">

# GCC Lens

### See What the Compiler Sees.

An interactive GCC compiler observatory that transforms the black box of compilation into an explorable visual experience.

GCC Lens is a web-based compiler visualization platform that lets developers and computer science students explore how real C and C++ programs are transformed by the GNU Compiler Collection (GCC). Write code, select an optimization level, compile it using real GCC toolchains, and explore the transformation through preprocessing, GIMPLE, RTL, assembly, machine-code disassembly, optimization passes, and control-flow graphs.

Instead of presenting compilation as a simple source-to-executable operation, GCC Lens exposes the intermediate stages and explains what the compiler is doing along the way.

<p align="center">
  <a href="https://gcclens.vercel.app">
    <img src="https://img.shields.io/badge/Live_Demo-GCC_Lens-111827?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Demo">
  </a>
  <a href="https://github.com/SIDDHARTHXMEUR/GCC-Lens">
    <img src="https://img.shields.io/badge/Source_Code-GitHub-181717?style=for-the-badge&logo=github" alt="GitHub">
  </a>
</p>

</div>

---

## Table of Contents

- [Overview](#overview)
- [The Problem](#the-problem)
- [What Makes GCC Lens Different](#what-makes-gcc-lens-different)
- [Core Features](#core-features)
- [Optimization Explorer](#optimization-explorer)
- [Interactive Visualizations](#interactive-visualizations)
- [Guided Learning](#guided-learning)
- [Understanding the GCC Pipeline](#understanding-the-gcc-pipeline)
- [System Architecture](#system-architecture)
- [Technology Stack](#technology-stack)
- [API Reference](#api-reference)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Configuration](#environment-configuration)
- [Deployment](#deployment)
- [Testing](#testing)
- [Security and Reliability](#security-and-reliability)
- [Current Limitations](#current-limitations)
- [Future Scope](#future-scope)
- [Contributing](#contributing)
- [Acknowledgements](#acknowledgements)
- [Author](#author)

---

## Overview

Compilers are among the most important pieces of software infrastructure, but their internal workings are often difficult to understand.

A programmer writes:

```c
int square(int x) { return x * x; }
int main() { int result = square(5); return result; }
```

The compiler does considerably more than translate these lines into machine instructions. It preprocesses the source, builds intermediate representations, performs optimizations, lowers operations into machine-oriented instructions, and eventually generates object code.

GCC Lens makes these transformations observable.

### The Central Idea

```text
Source Code -> Compiler Internals -> Machine Instructions
```

Users can:
- Write and compile C or C++ programs.
- Explore multiple internal GCC representations.
- Compare different compiler optimization levels.
- Understand generated assembly instructions.
- Inspect optimization passes.
- Visualize program control flow.
- Experiment with a simplified execution simulator.
- Learn compiler concepts through guided explanations.

GCC Lens uses actual GCC compiler output for its compiler analysis features rather than replacing compilation with simulated results.

---

## The Problem

Compiler Design is traditionally taught through individual theoretical concepts:
- Preprocessing
- Lexical analysis
- Intermediate representations
- Optimization
- Register-level transformations
- Code generation
- Control-flow analysis

Understanding these concepts individually is useful, but connecting them to what happens when a real compiler processes a program is considerably harder. For example:
- Why does a simple multiplication sometimes become a different instruction?
- Why does GCC eliminate a variable?
- How does a loop change under `-O2`?
- What is GIMPLE?
- Why does GCC introduce temporary variables?
- What happens between intermediate representation and assembly?
- How does the compiler identify branches and loops?

GCC Lens addresses this learning gap by connecting compiler theory with actual GCC-generated artifacts.

---

## What Makes GCC Lens Different

| Conventional Learning | GCC Lens |
| --- | --- |
| Explains compiler stages theoretically | Shows actual GCC-generated outputs |
| Assembly is difficult to interpret | Pairs assembly with explanations |
| Optimization levels are abstract concepts | Compares their actual generated results |
| CFGs are usually drawn manually | Generates interactive control-flow visualizations |
| Intermediate representations are difficult to inspect | Exposes GIMPLE and RTL |
| Optimization passes are hidden | Organizes compiler passes into an interactive stepper |
| Program execution is treated as a final result | Provides an interactive execution simulator |

The goal is not to implement another compiler. The goal is to make an existing industrial compiler easier to understand.

---

## Core Features

### Six-Stage GCC Exploration Pipeline

GCC Lens organizes the compilation experience into six stages.

#### 01 — Source
A Monaco-based code editor provides the starting point.
- C and C++ language selection.
- Built-in example programs.
- Syntax highlighting.
- Inline GCC error markers.
- Keyboard shortcut: `Ctrl/Cmd + Enter`.
- Line-hover synchronization with assembly and Flow Map views.

#### 02 — Preprocessing
Explore the output produced by GCC's preprocessor (`gcc -E source.c`).
- Displays preprocessed source.
- Cleans internal compiler line markers.
- Collapses standard-header output for readability.
- Allows access to raw compiler output.
- Understand how preprocessing directives and included headers affect the source before further compilation.

#### 03 — GIMPLE
Inspect GCC's GENERIC-to-GIMPLE lowering output (`gcc -fdump-tree-gimple`).

GIMPLE is a high-level intermediate representation used by GCC. It breaks complex expressions into simpler operations, making program transformations easier to inspect. GCC Lens displays cleaned GIMPLE output to help users understand how source-level statements are represented internally.

#### 04 — RTL
Explore GCC's Register Transfer Language representation (`gcc -fdump-rtl-expand`).

RTL represents operations at a lower, more machine-oriented level. It helps demonstrate how high-level operations are progressively transformed into instructions and register-oriented operations.

#### 05 — Assembly
Inspect the assembly generated by GCC (`gcc -S source.c`).

This stage provides more than a raw assembly listing. Its three-column explanation view connects:
- Original C/C++ source lines.
- Context-aware plain-English explanations.
- Generated assembly instructions and their meanings.

Additional features:
- Instruction explanations.
- Comparison of assembly against `-O0`.
- List view.
- Raw assembly output.
- Assembly download as `.s`.
- Source-to-assembly line synchronization.
- Explanations of comparisons, branches, shifts, `lea`, and common zeroing patterns.

The objective is to make assembly understandable even to users who are new to low-level programming.

#### 06 — Object and Disassembly
Inspect the generated object-code information (`objdump -d -r -C program.o`).
- Disassembly output.
- Demangled C++ symbols.
- Optional machine-byte display.
- `.text` section size.
- Instruction count.

The `.text` size is measured without debug information so that the reported size better represents the program's generated code.

---

## Optimization Explorer

Users can switch between five optimization levels:

| Level | Description |
| --- | --- |
| `-O0` | Minimal optimization; useful as a baseline |
| `-O1` | Basic optimization |
| `-O2` | More extensive optimization |
| `-O3` | Additional aggressive optimization |
| `-Os` | Optimization focused on reducing code size |

### Sticky Optimization Bar
Switch optimization levels without leaving the current compiler exploration. The interface displays:
- Current optimization level.
- Instruction count.
- `.text` section size.
- Differences relative to `-O0`.

### Speed Bars
Compare generated instruction counts across all five optimization levels using the backend's `/api/summary` endpoint. It helps answer questions such as:
- Which optimization level generates fewer instructions?
- How much does optimization change the generated code?
- Does optimizing for size produce a smaller `.text` section?
- How does GCC transform the same program under different settings?

> **Note:** Instruction count and `.text` size are useful code-generation measurements, not direct substitutes for real execution-time benchmarks.

---

## Interactive Visualizations

### 1. Watch It Run
GCC Lens includes a bounded C-subset interpreter that provides a visual explanation of program execution. Instead of only reading program output, users can inspect how values and control flow change while a supported program runs.

**Execution Controls**
- `Play`, `Pause`, `Back`, `Step`, `Next Change`, `End`, `Reset`
- Playback speed: `0.5x–4x`
- Interactive execution scrubber

**Memory & Structure Visualization**
- Animated variable memory boxes and value updates.
- Execution-state inspection.
- Two-dimensional call-stack visualization with function-frame depth.
- **Array Visualizer**: inspect comparisons, swaps, and element updates with live operation counters.
- **Matrix Visualization**: explore two-dimensional arrays with visual cell highlighting across nested loops.

### 2. Interactive Flow Map
The Flow Map provides a visual representation of program control flow using SVG-based rendering and the Dagre layout engine.

Nodes include `START`, `CHECK`, `LOOP BODY`, `STEP`, `RETURN`, and `END`:
- True and false branch indicators.
- Loop-back edges.
- Function-level control-flow graphs.
- Clickable graph steps and step inspector with cleaned GIMPLE output.
- Animated path indicator.
- Side-by-side `-O0` and optimized flow-map comparison.

A visualization cap is applied to functions with more than 40 basic blocks to keep the graph manageable.

### 3. What Changed?
The What Changed? interface includes three data-driven explanation cards:
- Instruction delta.
- Loop elimination and function inlining.
- Compile-time constant evaluation.

A side-by-side diff viewer allows users to compare different compiler stages and optimization levels.

### 4. Optimizer Step by Step
GCC Lens provides an interactive five-phase optimizer pass explorer:

| Phase | Purpose |
| --- | --- |
| Read Your Code | Understand the incoming representation |
| Break It Into Tiny Steps | Simplify complex operations |
| Clean Up and Simplify | Perform cleanup and simplification |
| Speed Tricks | Apply optimization transformations |
| Turn It Into CPU Instructions | Move toward machine-oriented instructions |

Features:
- Grouped GCC optimization passes.
- Changed-line indicators.
- Clickable change markers.
- Keyboard navigation using left and right arrow keys.
- `Show everything` filter.

---

## Guided Learning

- **60-Second Guided Tour**: Introduces users to the six compiler stages using their active program.
- **Interactive Quiz**: Three-question knowledge check after completing the guided tour.
- **Compiler Glossary**: Searchable glossary and contextual tooltips for compiler concepts.
- **7 Built-in Examples**: *Loop Sum*, *Recursive Factorial*, *Bubble Sort*, *Matrix Multiplication*, *Function Inlining Demo*, *Constant Folding Demo*, and *Hello with a Typo*.

---

## Understanding the GCC Pipeline

```text
C / C++ SOURCE
      |
      v
PREPROCESSING
      |
      v
GCC FRONTEND
      |
      v
GENERIC / GIMPLE
      |
      v
TREE OPTIMIZATION
      |
      v
RTL
      |
      v
RTL OPTIMIZATION
      |
      v
ASSEMBLY GENERATION
      |
      v
OBJECT GENERATION
      |
      v
DISASSEMBLY
```

The exact internal sequence depends on the compiler version, target architecture, language, and optimization settings. GCC Lens exposes selected compiler artifacts and passes to make this process easier to study.

---

## System Architecture

GCC Lens follows a separated frontend/backend architecture. The frontend handles editing, visualizations, and presentation; the backend invokes real compiler tools via Node.js child-process execution and processes their output.

```text
                USER
                 |
                 v
      +---------------------+
      |    GCC LENS WEB     |
      | React + Vite        |
      | Monaco + Visuals    |
      +---------------------+
                 |
            HTTP / JSON
                 |
                 v
      +---------------------+
      |     EXPRESS API     |
      | Validation + Cache  |
      | Rate Limit + Sandbx |
      +---------------------+
                 |
                 v
      +---------------------+
      |    GCC TOOLCHAIN    |
      | gcc / g++ / objdump |
      +---------------------+
                 |
                 v
      +---------------------+
      |   COMPILER OUTPUT   |
      | Preprocessor / IR   |
      | Assembly / Obj / CFG|
      +---------------------+
                 |
           JSON RESPONSE
                 |
                 v
      +---------------------+
      |    GCC LENS WEB     |
      | Tables / Diff / CFG |
      | Live Player / Guide |
      +---------------------+
```

---

## Technology Stack

### Frontend (`web/`)
| Technology | Purpose |
| --- | --- |
| React 18 | Component-based user interface |
| Vite | Frontend development and build tooling |
| Tailwind CSS | Styling and layout |
| Monaco Editor | Source-code editing |
| Framer Motion | Interface animations |
| Dagre | Control-flow graph layout |
| SVG | Interactive graph rendering |
| `react-diff-viewer-continued` | Side-by-side output comparison |
| `@fontsource` | Self-hosted typography (`Newsreader`, `Inter Tight`, `IBM Plex Mono`) |

### Backend (`api/`) & Compiler Toolchain
| Technology | Purpose |
| --- | --- |
| Node.js 20 | Backend runtime |
| Express | HTTP API framework |
| `cors` | Cross-origin request handling |
| `express-rate-limit` | Request rate limiting |
| `child_process.spawn` | Compiler process execution |
| GCC / G++ | C and C++ compilation |
| `objdump` / GNU Binutils | Object-code inspection and disassembly |

### Infrastructure
| Platform / Tool | Purpose |
| --- | --- |
| GitHub | Source-code repository |
| Railway | Dockerized backend hosting |
| Vercel | Static frontend hosting |

---

## API Reference

Production API: `https://gcc-lens-api-production-82c9bc47.up.railway.app`

### 1. Health Check
`GET /health`

```json
{
  "ok": true,
  "gccVersion": "...",
  "gccMajor": 12,
  "gccBanner": "..."
}
```

### 2. Compile Endpoint
`POST /api/compile`

```json
{
  "code": "#include <stdio.h>\nint main(){return 0;}",
  "lang": "c",
  "optLevel": "O2"
}
```

- Supported `lang`: `c`, `cpp`
- Supported `optLevel`: `O0`, `O1`, `O2`, `O3`, `Os`
- Returns preprocessed source, GIMPLE, optimized GIMPLE, RTL, assembly, `asmLineGroups`, disassembly, sorted optimization passes, per-function CFG DOT graphs, compilation stats, and sanitized errors when applicable.

### 3. Optimization Summary Endpoint
`POST /api/summary`

```json
{
  "code": "int main(){return 0;}",
  "lang": "c"
}
```

Generates assembly instruction counts across all five optimization levels (`O0`–`Os`) to power Speed Bars.

---

## Project Structure

```text
GCC-Lens/
├── api/
│   ├── src/
│   │   ├── index.js
│   │   └── ...
│   ├── test/
│   ├── Dockerfile
│   ├── .dockerignore
│   ├── railway.json
│   ├── package.json
│   └── package-lock.json
├── web/
│   ├── src/
│   │   ├── components/
│   │   ├── lib/
│   │   └── ...
│   ├── test/
│   ├── public/
│   ├── index.html
│   ├── vite.config.js
│   ├── vercel.json
│   ├── package.json
│   └── package-lock.json
├── docs/
├── scripts/
├── package.json
├── package-lock.json
├── DEPLOY.md
└── README.md
```

---

## Getting Started

### Prerequisites
- Node.js 20 or newer and `npm`
- GCC 11 or newer (`12+` recommended), `g++`, and GNU Binutils (`objdump`)
- Git

Verify tools:

```bash
node --version
npm --version
gcc --version
g++ --version
objdump --version
```

### 1. Clone and Install

```bash
git clone https://github.com/SIDDHARTHXMEUR/GCC-Lens.git
cd GCC-Lens
npm --prefix api install
npm --prefix web install
```

### 2. Configure the Compiler Path

On Linux, GCC is typically available on the system `PATH`. On Windows, **MSYS2 UCRT64** is recommended:

```powershell
winget install --id MSYS2.MSYS2 -e
```

In the MSYS2 UCRT64 terminal:

```bash
pacman -Syu --noconfirm
pacman -S --noconfirm --needed \
  mingw-w64-ucrt-x86_64-gcc \
  mingw-w64-ucrt-x86_64-binutils
```

Add `C:\msys64\ucrt64\bin` to your Windows `PATH` and set `GCC_BIN_DIR=C:\msys64\ucrt64\bin` in `api/.env` (see `api/.env.example`).

### 3. Start the Application

```bash
npm run dev
```

| Service | URL |
| --- | --- |
| Frontend | http://localhost:5173 |
| Backend | http://localhost:8080 |

---

## Environment Configuration

### Backend (`api/`)
| Variable | Description |
| --- | --- |
| `PORT` | Port assigned by the hosting platform (default `8080`) |
| `NODE_ENV` | Runtime environment (`production` in cloud) |
| `ALLOWED_ORIGIN` | Permitted frontend origin (e.g. `https://gcclens.vercel.app`) |
| `GCC_BIN_DIR` | Optional compiler-toolchain directory (local Windows MSYS2) |

### Frontend (`web/`)
```env
VITE_API_URL=https://gcc-lens-api-production-82c9bc47.up.railway.app
```

> **Important:** Vite embeds frontend environment variables during the build. If `VITE_API_URL` changes, rebuild and redeploy the frontend.

---

## Deployment

| Component | Platform | Root Directory | URL |
| --- | --- | --- | --- |
| Frontend | Vercel | `web` | https://gcclens.vercel.app |
| Backend | Railway | `api` | https://gcc-lens-api-production-82c9bc47.up.railway.app |

For exact click-by-click setup instructions, see [DEPLOY.md](DEPLOY.md).

---

## Testing

```bash
# Backend compilation, optimization, /api/summary, and security tests
npm run test:api

# Frontend Flow Map & analysis tests
node web/test/dotParser.test.mjs
node web/test/e2e-analysis.test.mjs

# Production frontend build
npm run build
```

---

## Security and Reliability

- **Process Execution**: Launches compilers with `child_process.spawn` using argument arrays (no shell interpolation) and a 10-second `SIGKILL` timeout.
- **Input Validation**: Caps source code at 50 KB, blocks absolute and `..` traversal `#include` paths, and sanitizes temporary filesystem paths from returned compiler errors.
- **Resource & Request Management**: 240 req/min per-IP rate limiting, unique `os.tmpdir()` directories cleaned in a `finally` block, in-flight request deduplication, and a 100-entry SHA-256 LRU cache.
- **Container Hardening**: Debian-based Node.js 20 image (`api/Dockerfile`), non-root `appuser`, and `.dockerignore`.

> **Security Considerations:** These protections reduce common risks but do not make the compiler a fully isolated sandbox. Public execution of arbitrary C/C++ source code still relies on infrastructure-level container limits, isolation, and monitoring.

---

## Current Limitations

- **Watch It Run C Subset**: Supports `int` variables, arithmetic/logical expressions, `if/else`, `for`/`while` loops, functions, recursion, and fixed 1D/2D `int` arrays (up to 5,000 steps). Features outside this subset (such as pointers or `printf`) show an explanatory notice while all GCC compiler tabs continue working.
- **Single-File Compilation**: Compiles single-file translation units (`-c`) with standard headers rather than multi-file build systems.
- **Flow Map Cap**: Functions exceeding 40 basic blocks display a summary notice instead of drawing the SVG graph.
- **Platform Differences**: Generated assembly and IR vary by GCC version, target architecture, OS, and optimization level.

---

## Future Scope

- Stronger isolation for untrusted compiler workloads
- Compiler version and target architecture selection
- More detailed source-to-IR mapping and expanded execution simulator language support
- Multi-file project compilation and exportable compiler analysis reports
- Benchmarking with repeatable execution measurements

---

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/your-feature-name`)
3. Commit your changes (`git commit -m "Add: your feature description"`)
4. Push to the branch (`git push origin feature/your-feature-name`)
5. Open a Pull Request

---

## Acknowledgements

Built around the [GNU Compiler Collection](https://gcc.gnu.org/) and [GNU Binutils](https://www.gnu.org/software/binutils/), using [React](https://react.dev/), [Vite](https://vite.dev/), [Tailwind CSS](https://tailwindcss.com/), [Monaco Editor](https://microsoft.github.io/monaco-editor/), [Dagre](https://github.com/dagrejs/dagre), [Framer Motion](https://motion.dev/), [Node.js](https://nodejs.org/), [Express](https://expressjs.com/), [Railway](https://railway.com/), and [Vercel](https://vercel.com/).

---

## Author

**Siddharth Meur**  
Computer Science & Engineering (Artificial Intelligence)  
GitHub: [@SIDDHARTHXMEUR](https://github.com/SIDDHARTHXMEUR)  
Repository: [GCC-Lens](https://github.com/SIDDHARTHXMEUR/GCC-Lens)  
Live Application: [GCC Lens](https://gcclens.vercel.app)

<p align="center">
  <b>GCC Lens — Don't just compile code. Understand what the compiler does to it.</b>
</p>
