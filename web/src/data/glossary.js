export const GLOSSARY_TERMS = [
  {
    term: 'Compiler',
    aliases: ['compiler', 'compilers', 'gcc'],
    underline: false,
    definition: 'A translator program (like GCC) that converts human-written code into instructions your processor can run.'
  },
  {
    term: 'CPU',
    aliases: ['cpu', 'processor'],
    underline: false,
    definition: 'The main chip inside your computer that follows instructions step by step.'
  },
  {
    term: 'Instruction',
    aliases: ['instruction', 'instructions'],
    underline: false,
    definition: 'One tiny, single action the CPU can perform, like adding two numbers or copying a value.'
  },
  {
    term: 'Register',
    aliases: ['register', 'registers'],
    underline: true,
    definition: 'A tiny, high-speed storage slot built right inside the CPU to hold values while operating on them.'
  },
  {
    term: 'GIMPLE',
    aliases: ['gimple'],
    underline: true,
    definition: 'GCC’s simplified internal representation where every line performs a single simple operation.'
  },
  {
    term: 'RTL',
    aliases: ['rtl'],
    underline: true,
    definition: 'Register Transfer Language — an intermediate form close to actual processor registers.'
  },
  {
    term: 'Basic block',
    aliases: ['basic block', 'basic blocks'],
    underline: true,
    definition: 'A straight run of steps with no jumps in the middle — one box on the Flow map.'
  },
  {
    term: 'Loop',
    aliases: ['loop', 'loops'],
    underline: true,
    definition: 'A section of code that repeats until a condition stops holding.'
  },
  {
    term: 'Constant',
    aliases: ['constant', 'constants'],
    underline: true,
    definition: 'A fixed number known ahead of time, allowing GCC to compute the answer during compiling.'
  },
  {
    term: 'Inline',
    aliases: ['inline', 'inlining', 'inlined'],
    underline: true,
    definition: 'Copying a small helper function directly into the spot where it is called to avoid jump overhead.'
  },
  {
    term: 'Stack',
    aliases: ['stack', 'call stack'],
    underline: true,
    definition: 'A temporary scratchpad area in memory where each function keeps its local variables while running.'
  },
  {
    term: 'Branch',
    aliases: ['branch', 'branches', 'decision'],
    underline: true,
    definition: 'A fork in the road (from an if-check or loop test) where the program can jump two ways.'
  },
  {
    term: 'Dead code',
    aliases: ['dead code', 'unused code'],
    underline: true,
    definition: 'Lines whose result is never used or can never run — GCC safely deletes them.'
  },
  {
    term: 'Unrolling',
    aliases: ['unrolling', 'unrolled', 'unroll'],
    underline: true,
    definition: 'Repeating a loop body multiple times in a row so the CPU spends less time checking the loop counter.'
  },
  {
    term: 'Macro',
    aliases: ['macro', 'macros'],
    underline: true,
    definition: 'A #define nickname in C/C++ that gets replaced with its real value before compilation begins.'
  },
  {
    term: 'Optimization',
    aliases: ['optimization', 'optimizations', 'optimize', 'optimizes'],
    underline: false,
    definition: 'Compiler shortcuts that make your program faster or smaller without changing its answer.'
  },
  {
    term: 'Assembly',
    aliases: ['assembly'],
    underline: false,
    definition: 'Human-readable text names for the CPU’s machine instructions (such as mov, add, and ret).'
  },
  {
    term: 'Binary',
    aliases: ['binary', 'machine code'],
    underline: false,
    definition: 'The raw 1s and 0s (shown as hex bytes when disassembled) executed by the CPU.'
  }
];

const INSTRUCTION_MEANINGS = [
  [/^movabs\w*\b/, 'copy a 64-bit value'],
  [/^mov\w*\b/, 'copy a value'],
  [/^cmov\w*\b/, 'copy a value if a condition is true'],
  [/^lea\w*\b/, 'calculate an address or do quick arithmetic'],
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
  [/^(?:v?pxor|xor)\w*\b/, 'combine bits'],
  [/^s[ah][lr]\w*\b/, 'shift the bits: a fast way to multiply or divide by 2, 4, 8'],
  [/^and\w*\b|^or\w*\b/, 'combine or mask bits'],
  [/^cdq$|^cqo$|^cltd$/, 'prepare a number’s sign for division'],
  [/^nop\b/, 'do nothing (alignment spacer)']
];

export function describeInstruction(line) {
  const trimmed = (line || '').trim();
  if (!trimmed || trimmed.endsWith(':')) return '';
  const lower = trimmed.toLowerCase();
  const opcode = lower.split(/\s+/)[0];

  // Specific trick 1: movabs with two small numbers packed into one 64-bit immediate
  if (/^movabs/.test(opcode)) {
    const immMatch = lower.match(/\$(-?\d+)\s*,/);
    if (immMatch) {
      const val = BigInt(immMatch[1]);
      if (val > 0xffffffffn || val < -0x80000000n) {
        return 'GCC packs two small numbers into one big number so it can store both in one go.';
      }
    }
    return 'copy a 64-bit value';
  }

  // Specific trick 2: xor / pxor of a register with itself -> set it to zero
  if (/^(?:v?pxor|xor)/.test(opcode)) {
    const operands = lower.slice(opcode.length).trim().split(/\s*,\s*/);
    if (operands.length >= 2 && operands[0] === operands[operands.length - 1]) {
      return 'set it to zero';
    }
  }

  for (const [pattern, meaning] of INSTRUCTION_MEANINGS) {
    if (pattern.test(opcode)) return meaning;
  }
  return '';
}

const JUMP_PHRASES = {
  jle: 'less than or equal',
  jl: 'less than',
  jge: 'greater than or equal',
  jg: 'greater than',
  je: 'equal',
  jz: 'equal',
  jne: 'not equal',
  jnz: 'not equal',
  jmp: 'always'
};

/**
 * Combines consecutive cmp + conditional jump instructions into one clear sentence.
 */
export function describeInstructionPair(prevLine, currLine) {
  const prev = (prevLine || '').trim();
  const curr = (currLine || '').trim();
  const cmpMatch = prev.match(/^cmp[bwlq]?\s+\$(-?\d+)\s*,\s*(.+)$/i);
  const jmpMatch = curr.match(/^(j[a-z]+)\s+([.\w$]+)/i);
  if (!cmpMatch || !jmpMatch) return '';
  const op = jmpMatch[1].toLowerCase();
  const target = jmpMatch[2];
  const cond = JUMP_PHRASES[op];
  if (!cond) return '';
  if (op === 'jmp') return `jump directly to ${target}`;
  return `jump to ${target} if value is ${cond} (${cmpMatch[1]})`;
}

export function describeSourceLine(lineText, sourceLineNumber, instructions = []) {
  if (sourceLineNumber === 0) {
    return 'Prepare memory space on the stack before the function starts.';
  }
  const t = (lineText || '').trim();
  if (!t) return 'Blank line.';
  if (t === '{') return 'Begin this block of instructions.';
  if (t === '}') return 'Finish this block or function.';

  const forMatch = t.match(/^for\s*\(([^;]*);\s*([^;]+);\s*([^)]+)\)/);
  if (forMatch) {
    const initPart = forMatch[1].trim();
    const condRaw = forMatch[2].trim();
    const updatePart = forMatch[3].trim();
    const condText = condRaw
      .replace(/<=/g, 'is at most')
      .replace(/>=/g, 'is at least')
      .replace(/</g, 'is less than')
      .replace(/>/g, 'is greater than');

    if (Array.isArray(instructions) && instructions.length > 0) {
      const hasCheckOrJump = instructions.some((ins) =>
        /^(cmp|test)[bwlq]?\b|^j(?!mp\b)\w+/i.test(ins.trim())
      );
      const hasAddSub = instructions.some((ins) =>
        /^(add|sub|inc|dec)[bwlq]?\b/i.test(ins.trim())
      );
      if (!hasCheckOrJump && initPart) {
        return `Set up loop start (${initPart}) and jump to first check.`;
      }
      if (hasAddSub && hasCheckOrJump && updatePart) {
        return `Advance (${updatePart}) and check if ${condText}.`;
      }
      if (hasCheckOrJump) {
        return `Check if ${condText} to decide whether to repeat.`;
      }
    }
    return `Repeat while ${condText}.`;
  }

  const whileMatch = t.match(/^while\s*\(([^)]+)\)/);
  if (whileMatch) {
    return `Keep repeating while ${whileMatch[1].trim()} is true.`;
  }

  const ifMatch = t.match(/^if\s*\(([^)]+)\)/);
  if (ifMatch) {
    return `Check if ${ifMatch[1].trim()} is true.`;
  }

  const addAssign = t.match(/^([A-Za-z_]\w*)\s*\+=\s*(.+?);$/);
  if (addAssign) {
    return `Add ${addAssign[2].trim()} to ${addAssign[1]}.`;
  }

  const declInit = t.match(/^(?:int\s+)?([A-Za-z_]\w*)\s*=\s*(.+?);$/);
  if (declInit) {
    return `Set ${declInit[1]} to ${declInit[2].trim()}.`;
  }

  const retMatch = t.match(/^return\s+(.+?);$/);
  if (retMatch) {
    return `Send back ${retMatch[1].trim()} as the answer.`;
  }
  if (/^return\s*;/.test(t)) return 'Finish this function and go back.';

  const fnMatch = t.match(/^(?:static\s+)?(?:int|void)\s+([A-Za-z_]\w*)\s*\(/);
  if (fnMatch) {
    return `Start the "${fnMatch[1]}" function.`;
  }

  const callMatch = t.match(/^([A-Za-z_]\w*)\s*\((.*)\);$/);
  if (callMatch) {
    return `Run ${callMatch[1]}(${callMatch[2].trim()}).`;
  }

  return 'Carry out this C statement.';
}
