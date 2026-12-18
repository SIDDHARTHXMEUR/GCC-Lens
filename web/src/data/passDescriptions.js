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
  [/^original$/, 1, 'Read your code · original', 'Initial structured tree right after GCC parses your file.'],
  [/^gimple$/, 2, 'Tiny single steps · GIMPLE', 'GIMPLE breaks nested expressions into one-operation steps.'],
  [/^lower$/, 2, 'Flatten scopes · lower', 'Combines nested curly-brace blocks into a linear sequence.'],
  [/^cfg$/, 2, 'Build flow map · CFG', 'Splits the function into basic blocks connected by conditional jumps.'],
  [/^ssa$/, 2, 'Give each value its own name · SSA', 'SSA assigns every variable update a distinct version number so GCC tracks values safely.'],
  [/^einline$|^inline/, 4, 'Inline small helpers · inline', 'Copies a small helper function directly into the caller to remove call overhead.'],
  [/^ccp/, 3, 'Replace constants · CCP', 'Substitutes variables whose exact numeric values are known at compile time.'],
  [/^forwprop/, 3, 'Forward values · forwprop', 'Pushes simple computed expressions forward into where they are used.'],
  [/^esra$|^sra/, 3, 'Split structs · SRA', 'Replaces small structs with individual scalar variables in registers.'],
  [/^fre/, 3, 'Remove duplicate math · FRE', 'Eliminates repeated calculations when the result is already available.'],
  [/^pre$/, 4, 'Hoist repeated work · PRE', 'Moves invariant calculations out of loops so they run once instead of every iteration.'],
  [/^dce|^cddce/, 3, 'Remove dead code · DCE', 'Deletes assignments and branches whose results never affect output.'],
  [/^dse/, 3, 'Drop unused stores · DSE', 'Removes memory writes that are overwritten before anything reads them.'],
  [/^copyprop/, 3, 'Simplify copies · copyprop', 'Replaces redundant variable copies with the original variable.'],
  [/^evrp$|^vrp/, 3, 'Track value bounds · VRP', 'Tracks possible numeric ranges to eliminate impossible branches.'],
  [/^dom/, 3, 'Prune known checks · DOM', 'Removes conditions already guaranteed true or false by earlier branches.'],
  [/^phiopt/, 3, 'Simplify picks · phiopt', 'Converts short if-else picks into direct conditional moves.'],
  [/^tailr|^tailc/, 4, 'Turn recursion into loop · tailr', 'Replaces a final recursive call with a jump so no stack frames build up.'],
  [/^cunroll|^unroll|^ivopts|^ivcanon|^ch\d*|^loop|^unswitch|^lsplit|^lversion|^unrolljam|^ldist|^linterchange|^pcom|^lim/, 4, 'Optimize loops · loop', 'Simplifies, unrolls, or folds repeating loops for higher throughput.'],
  [/^vect|^slp|^ifcvt/, 4, 'Pack math · vect', 'Vectorizes loop operations to run several arithmetic steps in one CPU instruction.'],
  [/^ethread|^thread/, 4, 'Shortcut jumps · thread', 'Threads consecutive checks together so the CPU skips redundant jumps.'],
  [/^reassoc/, 3, 'Reorder arithmetic · reassoc', 'Reassociates additions and multiplications so constants combine.'],
  [/^sink/, 3, 'Push work later · sink', 'Moves computations down into the branch where they are actually needed.'],
  [/^switchconv|^iftoswitch/, 3, 'Convert switch · switchconv', 'Lowers multi-way checks into fast arithmetic or lookup tables.'],
  [/^ifcombine|^mergephi|^store-merging|^sccp/, 3, 'Merge checks · combine', 'Combines adjacent comparisons or stores into fewer instructions.'],
  [/^optimized$/, 5, 'Final steps · optimized', 'Final cleaned GIMPLE handed off to RTL and assembly generation.']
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
