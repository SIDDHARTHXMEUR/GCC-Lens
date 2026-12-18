export const GLOSSARY_TERMS = [
  {
    term: 'Compiler',
    aliases: ['compiler', 'compilers', 'gcc'],
    definition: 'A translator program (like GCC) that converts human-written code into instructions your processor can run.'
  },
  {
    term: 'CPU',
    aliases: ['cpu', 'processor'],
    definition: 'The main chip inside your computer that follows instructions step by step.'
  },
  {
    term: 'Instruction',
    aliases: ['instruction', 'instructions'],
    definition: 'One tiny, single action the CPU can perform, like adding two numbers or copying a value.'
  },
  {
    term: 'Register',
    aliases: ['register', 'registers'],
    definition: 'A tiny, super-fast storage box built right inside the CPU to hold numbers while working on them.'
  },
  {
    term: 'Optimization',
    aliases: ['optimization', 'optimizations', 'optimize', 'optimizes'],
    definition: 'Clever shortcuts the compiler takes to make your program run faster or take up less space without changing its answer.'
  },
  {
    term: 'Loop',
    aliases: ['loop', 'loops'],
    definition: 'A section of code that repeats until a condition is met, like counting from 1 to 10.'
  },
  {
    term: 'Inline',
    aliases: ['inline', 'inlining', 'inlined'],
    definition: 'Copying a small helper function directly into the spot where it is used so the CPU avoids jumping back and forth.'
  },
  {
    term: 'Assembly',
    aliases: ['assembly'],
    definition: 'Human-readable text names for the CPU’s raw machine instructions (such as mov, add, and ret).'
  },
  {
    term: 'Binary',
    aliases: ['binary', 'machine code'],
    definition: 'The final 1s and 0s (shown as hex numbers when disassembled) that the CPU actually executes.'
  },
  {
    term: 'Macro',
    aliases: ['macro', 'macros'],
    definition: 'A #define nickname in C/C++ that gets replaced with its real value before the compiler reads your code.'
  }
];

const INSTRUCTION_MEANINGS = [
  [/^mov\w*\b/, 'copy a value'],
  [/^cmov\w*\b/, 'copy a value if a condition is true'],
  [/^lea\w*\b/, 'calculate a memory address (or fast arithmetic)'],
  [/^add\w*\b/, 'add two numbers'],
  [/^sub\w*\b/, 'subtract two numbers'],
  [/^i?mul\w*\b/, 'multiply two numbers'],
  [/^i?div\w*\b/, 'divide two numbers'],
  [/^inc\w*\b/, 'add 1 to a value'],
  [/^dec\w*\b/, 'subtract 1 from a value'],
  [/^cmp\w*\b/, 'compare two values'],
  [/^test\w*\b/, 'check a value (often against zero)'],
  [/^j(?:mp|le|l|ge|g|e|ne|z|nz|a|ae|b|be|s|ns)\b/, 'jump somewhere else; this is how loops and ifs work'],
  [/^call\w*\b/, 'run a function'],
  [/^ret\w*\b/, 'finish and go back'],
  [/^leave\b/, 'clean up the function stack frame before returning'],
  [/^push\w*\b/, 'save a value onto the stack'],
  [/^pop\w*\b/, 'take a saved value back off the stack'],
  [/^xor\w*\b/, 'clear to zero or combine bits'],
  [/^and\w*\b|^or\w*\b|^sh[lr]\w*\b|^sa[lr]\w*\b/, 'adjust bits or multiply/divide by a power of 2'],
  [/^cdq$|^cqo$|^cltd$/, 'prepare a number’s sign for division'],
  [/^nop\b/, 'do nothing (alignment spacer)']
];

export function describeInstruction(line) {
  const trimmed = (line || '').trim().toLowerCase();
  if (!trimmed || trimmed.endsWith(':')) return '';
  const opcode = trimmed.split(/\s+/)[0];
  for (const [pattern, meaning] of INSTRUCTION_MEANINGS) {
    if (pattern.test(opcode)) return meaning;
  }
  return '';
}
