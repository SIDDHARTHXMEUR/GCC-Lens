const PASS_RULES = [
  [/^original$/, 'Initial parse', 'First structured view of your code right after GCC reads it.'],
  [/^gimple$/, 'Tiny single steps', 'Breaks nested math and statements into one tiny step per line.'],
  [/^omplower$|^ompexp$/, 'Parallel directives check', 'Handles OpenMP parallel hints if any exist; otherwise leaves code alone.'],
  [/^lower$/, 'Flatten blocks', 'Combines nested curly-brace scopes into one clean function list.'],
  [/^eh$/, 'Error path setup', 'Organizes cleanup paths if C++ exceptions can happen.'],
  [/^cfg$/, 'Build flow map', 'Splits the function into boxes and arrows showing every jump and loop.'],
  [/^ssa$/, 'Single-assignment names', 'Gives every variable update a unique version number so GCC can track values.'],
  [/^einline$|^inline/, 'Inlining', 'Copy a small function’s code in place of calling it.'],
  [/^ccp/, 'Constant propagation', 'Replace a variable with the number it always holds.'],
  [/^forwprop/, 'Forward propagation', 'Substitutes simple expressions forward into where they are used.'],
  [/^esra$|^sra/, 'Split small structs', 'Turns small structs or fixed arrays into simple separate variables.'],
  [/^fre/, 'Remove duplicate math', 'Deletes repeated calculations when the answer was already computed.'],
  [/^pre$/, 'Hoist repeated work', 'Moves repeated calculations out of loops or branches.'],
  [/^dce|^cddce/, 'Dead code elimination', 'Delete code that never affects the result.'],
  [/^dse/, 'Dead store elimination', 'Removes writes to variables that are overwritten before anyone reads them.'],
  [/^copyprop/, 'Copy cleanup', 'Replaces copied variables directly with the original variable.'],
  [/^vrp/, 'Value range tracking', 'Tracks min/max bounds of numbers to remove impossible if-checks.'],
  [/^dom/, 'Dominator cleanup', 'Removes checks that are guaranteed true or false from earlier checks.'],
  [/^phiopt/, 'Simplify if-else picks', 'Replaces small if-else value picks with a single conditional move.'],
  [/^tailr$|^tailc/, 'Tail recursion cleanup', 'Turns a recursive call at the end of a function into a fast loop.'],
  [/^cunroll|^unroll|^ivopts|^ch\d*|^loop/, 'Loop optimizations', 'Make or remove repetition (for example, unrolling or flattening loops).'],
  [/^vect|^slp|^veclower/, 'Vectorization', 'Do several calculations at once using wider CPU vector instructions.'],
  [/^reassoc/, 'Reorder arithmetic', 'Reorders + and * operations so constants can combine cleanly.'],
  [/^sink/, 'Move work later', 'Pushes calculations closer to where they are used so unused paths skip them.'],
  [/^switchconv/, 'Switch table', 'Turns a switch statement into a quick lookup table.'],
  [/^nrv$/, 'Return slot optimization', 'Constructs returned objects directly where the caller expects them.'],
  [/^optimized$/, 'Final GIMPLE', 'The finished, cleaned-up steps ready to translate toward CPU registers.']
];

export function describePassMeta(passName) {
  if (!passName) {
    return {
      plainTitle: 'Optimization pass',
      description: 'An internal GCC step that inspects or simplifies your code.'
    };
  }
  const lower = passName.toLowerCase();
  for (const [pattern, plainTitle, description] of PASS_RULES) {
    if (pattern.test(lower)) {
      return { plainTitle, description };
    }
  }
  return {
    plainTitle: `Pass: ${passName}`,
    description: `Internal GCC cleanup step (${passName}) before translating to hardware instructions.`
  };
}

export function describePass(passName) {
  return describePassMeta(passName).description;
}
