export const STAGES = [
  {
    id: 'source',
    num: '01',
    title: 'Source',
    explanation: 'The code as written in C or C++ before the compiler touches it.',
    apiField: null
  },
  {
    id: 'preprocessed',
    num: '02',
    title: 'Preprocess',
    explanation: 'Lines beginning with # are resolved: macros are replaced and included headers are pasted directly into the file.',
    apiField: 'preprocessed'
  },
  {
    id: 'gimple',
    num: '03',
    title: 'GIMPLE',
    explanation: 'GCC rewrites your expressions into a simplified internal form where each line performs one tiny operation.',
    apiField: 'gimple'
  },
  {
    id: 'rtl',
    num: '04',
    title: 'RTL',
    explanation: 'Register Transfer Language lowers the simplified code closer to the hardware, speaking in abstract registers and machine instructions.',
    apiField: 'rtl'
  },
  {
    id: 'assembly',
    num: '05',
    title: 'Assembly',
    explanation: 'Human-readable CPU instructions generated for your processor architecture.',
    apiField: 'assembly'
  },
  {
    id: 'disassembly',
    num: '06',
    title: 'Object',
    explanation: 'The final compiled machine code bytes inside the object file, shown disassembled back into instructions.',
    apiField: 'disassembly'
  }
];

export const OPT_LEVELS = [
  { id: 'O0', label: 'O0', summary: 'No optimization — fastest compile, literal step-by-step code.' },
  { id: 'O1', label: 'O1', summary: 'Basic cleanup — trims obvious dead code and redundant loads.' },
  { id: 'O2', label: 'O2', summary: 'Standard production optimization — inlining, loop tweaks, register reuse.' },
  { id: 'O3', label: 'O3', summary: 'Maximum speed — aggressive inlining, loop unrolling, vectorization.' },
  { id: 'Os', label: 'Os', summary: 'Smallest size — optimizes like O2 while avoiding code-bloat transforms.' }
];
