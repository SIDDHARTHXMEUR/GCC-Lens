const PASS_RULES = [
  [/^original$/, 'Initial AST/GENERIC representation right after parsing C or C++.'],
  [/^gimple$/, 'Lowers nested expressions into flat three-address GIMPLE statements.'],
  [/^omplower$|^ompexp$/, 'Expands OpenMP directives if present; otherwise passes code through unchanged.'],
  [/^lower$/, 'Flattens lexical scopes and variable declarations into a single function body.'],
  [/^eh$/, 'Structures exception handling regions and cleanup paths.'],
  [/^cfg$/, 'Builds the Control Flow Graph: splits code into basic blocks linked by jumps.'],
  [/^ssa$/, 'Converts variables to Static Single Assignment (every variable assigned once).'],
  [/^einline$|^inline/, 'Inlining: replaces small function calls with the callee body directly.'],
  [/^ccp/, 'Constant Propagation: replaces variables known to hold constants with their values.'],
  [/^forwprop/, 'Forward Propagation: substitutes simple expressions forward into their uses.'],
  [/^esra$|^sra/, 'Scalar Replacement of Aggregates: splits small structs or arrays into scalar variables.'],
  [/^fre/, 'Full Redundancy Elimination: removes duplicate computations of the same value.'],
  [/^pre$/, 'Partial Redundancy Elimination: hoists repeated calculations out of conditional branches or loops.'],
  [/^dce|^cddce/, 'Dead Code Elimination: deletes statements whose results are never used.'],
  [/^dse/, 'Dead Store Elimination: removes writes to memory that are overwritten before being read.'],
  [/^copyprop/, 'Copy Propagation: replaces copied variables directly with the original variable.'],
  [/^vrp/, 'Value Range Propagation: tracks min/max bounds of integers to eliminate impossible branches.'],
  [/^dom/, 'Dominator optimization: simplifies redundant checks using control-flow dominance.'],
  [/^phiopt/, 'PHI Optimization: simplifies simple if-else assignments into branchless moves.'],
  [/^tailr$|^tailc/, 'Tail Recursion / Tail Call: converts recursive calls at the end of a function into jumps or loops.'],
  [/^cunroll|^unroll|^ivopts|^ch\d*|^loop/, 'Loop Optimization: unrolls small loops, adjusts headers, or simplifies loop counters.'],
  [/^vect|^slp|^veclower/, 'Vectorization: packs scalar operations into SIMD instructions to process multiple values at once.'],
  [/^reassoc/, 'Reassociation: reorders arithmetic operations to expose constants and parallelism.'],
  [/^sink/, 'Code Sinking: moves computations closer to where they are actually used, skipping unused branches.'],
  [/^switchconv/, 'Switch Conversion: turns simple switch statements into fast lookup tables.'],
  [/^nrv$/, 'Named Return Value Optimization: constructs returned structs directly in the caller slot.'],
  [/^optimized$/, 'Final GIMPLE output after all tree optimizations finish, ready to lower to RTL.']
];

export function describePass(passName) {
  if (!passName) return 'Internal GCC tree optimization pass.';
  const lower = passName.toLowerCase();
  for (const [pattern, description] of PASS_RULES) {
    if (pattern.test(lower)) return description;
  }
  return `GCC internal tree pass (${passName}) — analyzes or refines GIMPLE IR before RTL lowering.`;
}
