/**
 * Single source of truth for all GCC Lens UI strings.
 * Voice guide: short sentences, active voice, plain word first,
 * technical terms in {{mono}} delimiters rendered with IBM Plex Mono.
 * Real glyphs only: “→” arrows, “·” separators, “−” minus in prose, “\u00A0” nbsp for units.
 */

export const COPY = {
  brand: {
    name: 'GCC Lens',
    tagline: 'See what the compiler actually sees'
  },
  header: {
    tour: 'Tour',
    share: 'Share',
    shareCopied: 'Copied link',
    glossary: 'Glossary',
    shortcutsAria: 'Keyboard shortcuts',
    examplesButton: 'Examples'
  },
  actions: {
    compile: 'Compile',
    compiling: 'Compiling…',
    copy: 'Copy',
    copied: 'Copied',
    more: 'More',
    saveAsm: 'Save .S',
    saveTxt: 'Save .txt',
    saveImage: 'Save image',
    savingImage: 'Saving…',
    copyShareLink: 'Copy share link',
    copyGccCommand: 'Copy GCC command',
    copiedCommand: 'Copied command',
    showAll: 'Show all',
    showFirstLines: 'Show first 60\u00A0lines',
    guideView: 'Guide',
    rawView: 'Raw',
    bytesShow: 'Show bytes',
    bytesHide: 'Hide bytes',
    beforeAfterSlider: 'Before / after slider',
    hideSlider: 'Hide slider',
    close: 'Close',
    reset: 'Reset',
    tryAgain: 'Try again'
  },
  optBar: {
    moreInstructionsNote: 'More instructions can mean faster code.',
    sizeTooltip: 'Debug info is excluded so size reflects only machine instructions.',
    updating: 'Updating…',
    placeholder: '—'
  },
  status: {
    slowWaking: 'Waking the compiler…',
    compiling: 'Compiling with real GCC…',
    emptyPrompt: 'Pick an example or press Compile to inspect this stage.',
    oldGccPrefix: 'Old GCC detected',
    oldGccSuffix: 'GCC\u00A012 or higher is recommended for complete output.'
  },
  workbench: {
    editorEyebrow: 'Editor',
    languageLabel: 'Language',
    fallbackEditorNote: 'Using plain editor fallback.',
    jumpToSourceHint: 'Click a line to highlight it across stages.',
    noStageMapping: 'This stage has no line-by-line mapping back to source lines.'
  },
  tabs: {
    watch: 'Watch it run',
    graph: 'Flow map',
    compare: 'What changed',
    passes: 'Passes'
  },
  graph: {
    eyebrow: 'Flow map',
    legendBox: 'Box = one uninterrupted sequence',
    legendBranch: 'Solid arrow = yes / no choice',
    legendLoop: 'Dashed arrow = go back and repeat',
    playDot: 'Play path',
    pauseDot: 'Pause',
    stepDot: 'Step path',
    viewModes: [
      { id: 'before', label: 'Before' },
      { id: 'after', label: 'After' },
      { id: 'both', label: 'Both' }
    ],
    inspectorEyebrow: 'Inspector',
    inspectorPrompt: 'Click any box to see the steps inside it.',
    unavailableTitle: 'Flow map unavailable for this snippet.',
    unavailableBody: 'GCC did not emit control-flow data here. Pick another example.',
    errorTitle: 'Fix the syntax error first to see the Flow map.',
    tooLargeTitle: 'Too many boxes to draw clearly',
    tooLargeBody: 'Switch to {{−O2}} or {{−O3}} to let GCC simplify this function.'
  },
  compare: {
    eyebrow: 'What changed',
    showDiff: 'Show line-by-line diff',
    hideDiff: 'Hide diff',
    removedLegend: 'removed (−O0)',
    addedLegend: 'added'
  },
  passes: {
    eyebrow: 'Passes',
    onlyChanged: 'Changed only',
    emptyTitle: 'No optimization passes recorded yet.',
    emptyBody: 'Press Compile above or switch to {{−O2}} or {{−O3}}.'
  },
  watch: {
    eyebrow: 'Execution',
    variablesLabel: 'Variables',
    arraysLabel: 'Arrays',
    waitingVar: 'Waiting for the first variable…',
    runningPrefix: 'Running step',
    finishedPrefix: 'main() finished and returned',
    comparisons: 'Comparisons',
    swaps: 'Swaps'
  },
  footer: {
    builtWith: 'Built with real GCC.',
    repoLabel: 'GitHub',
    repoUrl: 'https://github.com/SIDDHARTHXMEUR/GCC-Lens'
  },
  errors: {
    tabBoundary: 'This tab hit a problem. Try another or reload.',
    compileErrorEyebrow: 'Compile error',
    howToFix: 'How to fix',
    showGccRaw: 'Show GCC message',
    hideGccRaw: 'Hide GCC message'
  },
  insight: {
    beforeFirst: 'See what the compiler actually sees.',
    customProgram: 'Custom code',
    examplesPrompt: 'Choose an example program'
  }
} as const;

export function formatBytes(bytes: number): string {
  return `${bytes}\u00A0B`;
}

export function formatInstructions(count: number): string {
  return `${count}\u00A0instructions`;
}
