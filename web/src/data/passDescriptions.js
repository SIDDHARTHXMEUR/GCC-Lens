export const FRIENDLY_PHASES = [
  {
    id: 1,
    title: '1 Read your code',
    summary: 'GCC reads your C or C++ lines and checks the structure.'
  },
  {
    id: 2,
    title: '2 Break it into tiny steps',
    summary: 'Long lines are split into one tiny operation per step, with a flow map of boxes and arrows.'
  },
  {
    id: 3,
    title: '3 Clean up and simplify',
    summary: 'GCC plugs in known constants, deletes dead code, and drops duplicate calculations.'
  },
  {
    id: 4,
    title: '4 Speed tricks (loops, inlining)',
    summary: 'Small functions are copied inline and loops are simplified or unrolled.'
  },
  {
    id: 5,
    title: '5 Turn it into CPU instructions',
    summary: 'Final cleaned steps ready to translate into processor registers and assembly.'
  }
];

const INTERNAL_PASS_PATTERNS = [
  /^omplower$/,
  /^ompexp$/,
  /^eh$/,
  /^fixup_cfg/,
  /^walloca/,
  /^waccess/,
  /^nothrow$/,
  /^local-fnsummary/,
  /^early_optimizations$/,
  /^early_objsz$/,
  /^objsz/,
  /^profile_estimate$/,
  /^local-pure-const/,
  /^modref/,
  /^fnsplit$/,
  /^release_ssa$/,
  /^adjust_alignment$/,
  /^rebuild_frequencies/,
  /^e?alias$/,
  /^retslot$/,
  /^stdarg$/,
  /^cplxlower/,
  /^bitintlower/,
  /^fix_loops$/,
  /^loopinit$/,
  /^loopdone$/,
  /^veclower/,
  /^wrestrict$/,
  /^nrv$/,
  /^isel$/,
  /^earlydebug$/,
  /^debug$/,
  /^statistics$/,
  /^crited/,
  /^uncprop/,
  /^laddress$/,
  /^crc$/,
  /^backprop$/,
  /^phiprop/,
  /^sccopy/,
  /^pow$/,
  /^bswap$/,
  /^split-paths$/,
  /^strlen/,
  /^switchlower/,
  /^sincos$/,
  /^widening_mul$/,
  /^slsr$/
];

const PASS_RULES = [
  [/^original$/, 1, 'Read your code', 'First structured view of your code right after GCC reads it.'],
  [/^gimple$/, 2, 'Tiny single steps', 'Breaks nested math and statements into one tiny step per line.'],
  [/^lower$/, 2, 'Flatten blocks', 'Combines nested curly-brace scopes into one clean list.'],
  [/^cfg$/, 2, 'Build flow map', 'Splits the function into boxes and arrows showing every jump and loop.'],
  [/^ssa$/, 2, 'Version each variable', 'Gives every variable update a unique number so GCC can track values safely.'],
  [/^einline$|^inline/, 4, 'Inlining', 'Copy a small function’s code in place of calling it.'],
  [/^ccp/, 3, 'Constant propagation', 'Replace a variable with the number it always holds.'],
  [/^forwprop/, 3, 'Forward propagation', 'Substitutes simple expressions forward into where they are used.'],
  [/^esra$|^sra/, 3, 'Split small structs', 'Turns small structs or arrays into simple separate variables.'],
  [/^fre/, 3, 'Remove duplicate math', 'Deletes repeated calculations when the answer was already computed.'],
  [/^pre$/, 4, 'Hoist repeated work', 'Moves repeated calculations out of loops so they run once.'],
  [/^dce|^cddce/, 3, 'Dead code elimination', 'Delete code that never affects the result.'],
  [/^dse/, 3, 'Dead store elimination', 'Removes writes to variables that are overwritten before anyone reads them.'],
  [/^copyprop/, 3, 'Copy cleanup', 'Replaces copied variables directly with the original variable.'],
  [/^evrp$|^vrp/, 3, 'Value range tracking', 'Tracks min/max bounds of numbers to remove impossible if-checks.'],
  [/^dom/, 3, 'Dominator cleanup', 'Removes checks already guaranteed true or false by earlier checks.'],
  [/^phiopt/, 3, 'Simplify if-else picks', 'Replaces small if-else value picks with a single direct choice.'],
  [/^tailr|^tailc/, 4, 'Tail recursion cleanup', 'Turns a recursive call at the end of a function into a fast loop.'],
  [/^cunroll|^unroll|^ivopts|^ivcanon|^ch\d*|^loop|^unswitch|^lsplit|^lversion|^unrolljam|^ldist|^linterchange|^pcom|^lim/, 4, 'Loop optimizations', 'Make or remove repetition (unrolling, simplifying, or folding loops).'],
  [/^vect|^slp|^ifcvt/, 4, 'Vectorization', 'Do several calculations at once using wider CPU instructions.'],
  [/^ethread|^thread/, 4, 'Shortcut jumps', 'Threads two consecutive if-checks together so the CPU skips extra jumps.'],
  [/^reassoc/, 3, 'Reorder arithmetic', 'Reorders + and * operations so constants combine cleanly.'],
  [/^sink/, 3, 'Move work later', 'Pushes calculations closer to where they are used so unused paths skip them.'],
  [/^switchconv|^iftoswitch/, 3, 'Switch table', 'Turns branching checks into a quick lookup table.'],
  [/^ifcombine|^mergephi|^store-merging|^sccp/, 3, 'Combine simple checks', 'Merges adjacent checks or writes into fewer steps.'],
  [/^optimized$/, 5, 'Ready for CPU translation', 'The finished, simplified steps ready to turn into assembly instructions.']
];

export function isInternalPass(passName) {
  if (!passName) return true;
  const lower = passName.toLowerCase();
  return INTERNAL_PASS_PATTERNS.some((re) => re.test(lower));
}

export function describePassMeta(passName) {
  if (!passName) {
    return {
      phaseId: 3,
      plainTitle: 'Optimization pass',
      description: 'An internal GCC step that inspects or simplifies your code.'
    };
  }
  const lower = passName.toLowerCase();
  for (const [pattern, phaseId, plainTitle, description] of PASS_RULES) {
    if (pattern.test(lower)) {
      return { phaseId, plainTitle, description };
    }
  }
  return {
    phaseId: 3,
    plainTitle: `Pass: ${passName}`,
    description: `Internal GCC cleanup step (${passName}) before translating to hardware instructions.`
  };
}

export function describePass(passName) {
  return describePassMeta(passName).description;
}
