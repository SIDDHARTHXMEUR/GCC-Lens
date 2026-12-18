export const STAGES = [
  {
    id: 'source',
    num: '01',
    plain: 'Your recipe',
    tech: 'Source',
    sentence: 'Your original C or C++ code before {{GCC}} translates it.',
    apiField: null,
    cleanField: null
  },
  {
    id: 'preprocessed',
    num: '02',
    plain: 'Tidy & expand',
    tech: 'Preprocess',
    sentence: '{{Preprocess}} pastes in {{#include}} headers and swaps {{#define}} macros for real values.',
    apiField: 'preprocessed',
    cleanField: 'preprocessedClean'
  },
  {
    id: 'gimple',
    num: '03',
    plain: 'Tiny steps',
    tech: 'GIMPLE',
    sentence: '{{GIMPLE}} splits your code into one-operation steps so {{GCC}} can analyze it.',
    apiField: 'gimple',
    cleanField: 'gimpleClean'
  },
  {
    id: 'rtl',
    num: '04',
    plain: 'Storage slots',
    tech: 'RTL',
    sentence: '{{RTL}} maps each step to fast hardware {{registers}} inside your processor.',
    apiField: 'rtl',
    cleanField: 'rtlClean'
  },
  {
    id: 'assembly',
    num: '05',
    plain: 'CPU words',
    tech: 'Assembly',
    sentence: '{{Assembly}} writes out the exact text instructions your {{CPU}} executes.',
    apiField: 'assembly',
    cleanField: 'assemblyClean'
  },
  {
    id: 'disassembly',
    num: '06',
    plain: 'Machine bytes',
    tech: 'Object',
    sentence: 'The {{Object}} file packs your instructions into compact bytes the hardware runs.',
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
