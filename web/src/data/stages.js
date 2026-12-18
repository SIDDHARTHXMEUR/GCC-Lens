export const STAGES = [
  {
    id: 'source',
    num: '01',
    title: 'Source',
    inSimpleWords: 'The recipe you wrote.',
    explanation: 'Your original C or C++ code, written for humans to read and edit.',
    apiField: null,
    cleanField: null
  },
  {
    id: 'preprocessed',
    num: '02',
    title: 'Preprocess',
    inSimpleWords:
      'GCC first tidies the recipe: it copies in anything you asked to include and replaces nicknames (macros) with their real values.',
    explanation:
      'Lines beginning with # are resolved before actual compilation begins.',
    apiField: 'preprocessed',
    cleanField: 'preprocessed'
  },
  {
    id: 'gimple',
    num: '03',
    title: 'GIMPLE',
    inSimpleWords:
      'The recipe is rewritten as tiny single steps so GCC can think about it.',
    explanation:
      'GCC breaks nested expressions into flat, one-operation-per-line statements so optimization passes can inspect them.',
    apiField: 'gimple',
    cleanField: 'gimpleClean'
  },
  {
    id: 'rtl',
    num: '04',
    title: 'RTL',
    inSimpleWords:
      "The steps are rewritten for the actual kitchen: the processor's small storage boxes called registers.",
    explanation:
      'Register Transfer Language lowers GIMPLE closer to real CPU hardware and registers.',
    apiField: 'rtl',
    cleanField: 'rtlClean'
  },
  {
    id: 'assembly',
    num: '05',
    title: 'Assembly',
    inSimpleWords:
      'The exact instructions the processor understands, written as text.',
    explanation:
      'Human-readable CPU instructions generated for your processor architecture.',
    apiField: 'assembly',
    cleanField: 'assemblyClean'
  },
  {
    id: 'disassembly',
    num: '06',
    title: 'Object',
    inSimpleWords:
      'The same instructions as 1s and 0s the processor runs.',
    explanation:
      'The final compiled binary machine code inside the object file, shown disassembled back into instructions.',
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
