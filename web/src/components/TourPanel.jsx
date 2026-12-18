import { useMemo } from 'react';
import { STAGES } from '../data/stages';
import { JargonText } from './JargonText';

function buildTourStory(stageId, code, compileResult) {
  const lines = (code || '').split('\n').filter((l) => l.trim().length > 0);
  const firstCodeLine = lines.find((l) => !l.trim().startsWith('#'))?.trim() || lines[0] || '';
  const hasLoop = /\b(for|while)\b/.test(code || '');
  const hasMacro = /^\s*#\s*define\b/m.test(code || '');
  const hasInclude = /^\s*#\s*include\b/m.test(code || '');
  const instrCount = compileResult?.ok ? compileResult.stats?.asmInstructions : null;

  switch (stageId) {
    case 'source':
      return `You wrote ${lines.length} non-empty lines of code starting with "${firstCodeLine}". Computers cannot read C or C++ directly, so GCC has to translate this recipe step by step.`;
    case 'preprocessed':
      if (hasMacro || hasInclude) {
        return 'First, GCC cleans up every # line in your code—pasting in any header files and replacing #define nicknames with their real numbers.';
      }
      return 'First, GCC checks for # lines (like #include or #define). Your code has none right now, so it passes through ready for the next step.';
    case 'gimple':
      return hasLoop
        ? 'Next, GCC rewrites your loops and expressions into tiny, single-operation lines (GIMPLE) so it can spot patterns and shortcuts.'
        : 'Next, GCC breaks your expressions into tiny one-step statements (GIMPLE) so it can inspect every calculation clearly.';
    case 'rtl':
      return 'Now GCC leaves abstract variables behind and plans the steps around the CPU’s tiny internal storage boxes called registers.';
    case 'assembly':
      return instrCount
        ? `Here are the ${instrCount} real CPU instructions written in human-readable text—each line on the left maps to instructions on the right.`
        : 'Here are the exact CPU instructions written in readable text, ready to turn into machine numbers.';
    case 'disassembly':
      return 'Finally, GCC encodes those instructions into raw 1s and 0s (shown as hex bytes) inside an object file. That is how your code becomes a program.';
    default:
      return '';
  }
}

export function TourPanel({
  tourStep,
  onStartTour,
  onNext,
  onBack,
  onClose,
  showWelcome,
  onDismissWelcome,
  code,
  compileResult
}) {
  const activeStage = useMemo(
    () => (tourStep >= 0 ? STAGES[tourStep] || STAGES[0] : null),
    [tourStep]
  );

  if (tourStep >= 0 && activeStage) {
    const isLast = tourStep === STAGES.length - 1;
    const story = buildTourStory(activeStage.id, code, compileResult);

    return (
      <section
        aria-label="Guided 60-second compiler tour"
        className="tile-pine px-6 py-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <span className="mono-label text-[#CDF25A]">
              (60-Second Tour) Step {tourStep + 1} of {STAGES.length} — {activeStage.title}
            </span>
            <p className="mt-2 font-serif text-2xl leading-snug text-[#F1EDE0]">
              {story}
            </p>
            <p className="mt-2 font-sans text-base text-[#F1EDE0]/75">
              In simple words: {activeStage.inSimpleWords}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              disabled={tourStep === 0}
              className="rounded-[10px] border hairline-pine px-3.5 py-2 font-mono text-xs text-[#F1EDE0] hover:bg-[#194032] disabled:opacity-35"
            >
              Back
            </button>
            {!isLast ? (
              <button
                type="button"
                onClick={onNext}
                className="rounded-[10px] bg-[#CDF25A] px-4 py-2 font-mono text-xs font-medium text-[#111A14] hover:bg-[#F1EDE0]"
              >
                Next -&gt;
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="rounded-[10px] bg-[#CDF25A] px-4 py-2 font-mono text-xs font-medium text-[#111A14] hover:bg-[#F1EDE0]"
              >
                Finish tour
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-[10px] border hairline-pine px-3 py-2 font-mono text-xs text-[#F1EDE0]/80 hover:bg-[#194032]"
            >
              Close
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!showWelcome) return null;

  return (
    <section
      aria-label="Welcome tour prompt"
      className="tile-sage flex flex-wrap items-center justify-between gap-4 px-6 py-4"
    >
      <div>
        <span className="mono-label text-[#55635A]">(Welcome)</span>
        <p className="mt-0.5 font-sans text-base text-[#111A14]">
          <strong className="font-medium">New to compilers? Start with the tour.</strong>{' '}
          <JargonText text="See how your code turns into CPU instructions in under 60 seconds." />
        </p>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onStartTour}
          className="rounded-[10px] bg-[#0F2B21] px-4 py-2 font-sans text-sm font-medium text-[#F1EDE0] transition-colors hover:bg-[#CDF25A] hover:text-[#111A14]"
        >
          Take the 60-second tour
        </button>
        <button
          type="button"
          onClick={onDismissWelcome}
          className="rounded-[10px] border hairline-sage px-3 py-2 font-mono text-xs text-[#55635A] hover:bg-[#F7F4EA] hover:text-[#111A14]"
        >
          Dismiss
        </button>
      </div>
    </section>
  );
}
