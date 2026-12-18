export const STAGES = [
  {
    id: 'source',
    num: '01',
    title: 'Source',
    friendlyTitle: 'Your Code',
    inSimpleWords: 'The recipe you wrote in C or C++, before GCC changes anything.',
    whyMatters: 'This is the human-friendly starting point — easy for you to read, too ambiguous for hardware.',
    analogyTag: 'Analogy · Recipe',
    analogyText: 'Like handwritten kitchen notes before a chef prepares them.',
    explanation: 'Written for humans to read, edit, and organize.',
    apiField: null,
    cleanField: null
  },
  {
    id: 'preprocessed',
    num: '02',
    title: 'Preprocess',
    friendlyTitle: 'Tidy Up & Expand',
    inSimpleWords:
      'GCC tidies the recipe first: it pastes in included headers and replaces #define nicknames with their real values.',
    whyMatters: 'So the compiler has one complete, self-contained file with zero shortcuts or missing constants.',
    analogyTag: 'Analogy · Recipe Prep',
    analogyText: 'Expanding shorthand abbreviations on a recipe card into full measurements.',
    explanation:
      'Runs before compilation begins to resolve #include and #define lines.',
    apiField: 'preprocessed',
    cleanField: 'preprocessedClean'
  },
  {
    id: 'gimple',
    num: '03',
    title: 'GIMPLE',
    friendlyTitle: 'One Tiny Step at a Time',
    inSimpleWords:
      'Your code is rewritten as tiny, single-action steps so GCC can check math and spot shortcuts easily.',
    whyMatters: 'Simple one-step lines make it safe for GCC to delete dead code and solve constant math early.',
    analogyTag: 'Analogy · Factory Station',
    analogyText: 'Splitting a big assembly task into small, repeatable conveyor steps.',
    explanation:
      'GCC turns nested expressions into simple one-tiny-step-at-a-time statements.',
    apiField: 'gimple',
    cleanField: 'gimpleClean'
  },
  {
    id: 'rtl',
    num: '04',
    title: 'RTL',
    friendlyTitle: 'Processor Storage Slots',
    inSimpleWords:
      'The tiny steps are rewritten closer to real hardware, choosing fast storage boxes inside the processor called registers.',
    whyMatters: 'Your variables must move from abstract names into real hardware slots before machine instructions exist.',
    analogyTag: 'Analogy · Kitchen Counters',
    analogyText: 'Placing ingredients into exact bowls within arm’s reach on the stove.',
    explanation:
      'Bridges high-level logic and target CPU registers.',
    apiField: 'rtl',
    cleanField: 'rtlClean'
  },
  {
    id: 'assembly',
    num: '05',
    title: 'Assembly',
    friendlyTitle: 'CPU Words',
    inSimpleWords:
      'The exact step-by-step instructions the processor understands, written out as readable text commands.',
    whyMatters: 'This lets you see every jump, addition, comparison, or shortcut GCC generated for speed.',
    analogyTag: 'Analogy · Translator',
    analogyText: 'Turning cooking steps into the exact spoken commands the kitchen crew obeys.',
    explanation:
      'The exact sequence of machine instructions generated for your processor.',
    apiField: 'assembly',
    cleanField: 'assemblyClean'
  },
  {
    id: 'disassembly',
    num: '06',
    title: 'Object',
    friendlyTitle: 'Machine Bytes',
    inSimpleWords:
      'The final instructions packed into 1s and 0s (shown as compact bytes) that the computer actually runs.',
    whyMatters: 'Computers only execute binary numbers — this shows the compact result ready to become a runnable app.',
    analogyTag: 'Analogy · Finished Shortcut',
    analogyText: 'Laminating the final instruction sheet so the CPU can execute it immediately.',
    explanation:
      'Binary machine code produced by the assembler, shown disassembled.',
    apiField: 'disassembly',
    cleanField: 'disassemblyClean'
  }
];

export const OPT_LEVELS = [
  { id: 'O0', label: 'O0', summary: 'No optimization — literal step-by-step code, easiest to trace.' },
  { id: 'O1', label: 'O1', summary: 'Basic cleanup — trims unused steps and redundant memory reads.' },
  { id: 'O2', label: 'O2', summary: 'Standard optimization — inlining, loop cleanup, register reuse.' },
  { id: 'O3', label: 'O3', summary: 'Maximum speed — aggressive inlining, loop unrolling, vector math.' },
  { id: 'Os', label: 'Os', summary: 'Smallest size — keeps binary compact without code-bloat tricks.' }
];
