export const STAGES = [
  {
    id: 'source',
    num: '01',
    title: 'Source',
    inSimpleWords: 'Your original C or C++ code, before the compiler touches it.',
    explanation: 'Written for humans to read, edit, and organize.',
    apiField: null,
    cleanField: null
  },
  {
    id: 'preprocessed',
    num: '02',
    title: 'Preprocess',
    inSimpleWords:
      'Lines starting with # are resolved: headers are copied in and macro names are replaced.',
    explanation:
      'Runs before compilation begins to expand includes and directives.',
    apiField: 'preprocessed',
    cleanField: 'preprocessedClean'
  },
  {
    id: 'gimple',
    num: '03',
    title: 'GIMPLE',
    inSimpleWords:
      'Complex expressions are broken into single, one-step operations so GCC can analyze them.',
    explanation:
      'GCC turns nested expressions into flat three-address statements.',
    apiField: 'gimple',
    cleanField: 'gimpleClean'
  },
  {
    id: 'rtl',
    num: '04',
    title: 'RTL',
    inSimpleWords:
      'Each step is rewritten in terms of hardware registers inside the processor.',
    explanation:
      'Register Transfer Language bridges high-level logic and target CPU instructions.',
    apiField: 'rtl',
    cleanField: 'rtlClean'
  },
  {
    id: 'assembly',
    num: '05',
    title: 'Assembly',
    inSimpleWords:
      'Human-readable CPU instructions written as text.',
    explanation:
      'The exact sequence of machine instructions generated for your architecture.',
    apiField: 'assembly',
    cleanField: 'assemblyClean'
  },
  {
    id: 'disassembly',
    num: '06',
    title: 'Object',
    inSimpleWords:
      'Final compiled machine bytes stored in an object file.',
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
