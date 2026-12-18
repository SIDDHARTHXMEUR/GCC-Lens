import { useEffect, useMemo, useState } from 'react';
import { STAGES } from '../data/stages';

const SPOTLIGHT_STEPS = [
  {
    target: 'editor',
    stageId: 'source',
    title: 'Your recipe · Source',
    analogy: 'Like handwritten recipe notes before the chef starts prep.',
    buildText: (code, lang) => {
      const n = (code || '').split('\n').filter((l) => l.trim().length > 0).length;
      return `This is your ${lang === 'cpp' ? 'C++' : 'C'} code (${n} lines). Click any line to trace its exact color badge across compiler stages.`;
    }
  },
  {
    target: 'pipeline',
    stageId: 'gimple',
    title: 'Six compiler stations',
    analogy: 'Like breaking one complex dish into simple numbered prep cards.',
    buildText: () =>
      'GCC moves your code from Preprocess macros through GIMPLE tiny steps and RTL registers to machine instructions.'
  },
  {
    target: 'output',
    stageId: 'assembly',
    title: 'What the CPU actually executes',
    analogy: 'The exact spoken commands on the kitchen line.',
    buildText: (_code, _lang, compileResult) => {
      const cnt = compileResult?.ok ? compileResult.stats?.asmInstructions : null;
      return cnt
        ? `Every C line aligns cleanly beside the ${cnt} real CPU instructions GCC emitted. Hover any instruction for a plain tooltip.`
        : 'Each C line lines up beside the exact CPU instructions GCC built from it.';
    }
  },
  {
    target: 'optbar',
    stageId: 'assembly',
    title: 'How hard should GCC optimize?',
    analogy: 'Instead of repeating the math 10 times, pre-cook the answer once.',
    buildText: () =>
      'Switch between -O0 and -O3 right here in the sticky bar to compare instruction counts and watch loops vanish.'
  },
  {
    target: 'explore',
    stageId: 'disassembly',
    title: 'Run live, map jumps, scrub passes',
    analogy: 'A replay camera plus a road map for your compiled program.',
    buildText: () =>
      'Use Watch it run, Flow map, What changed?, and Passes below to watch variables update and see every shortcut GCC took.'
  }
];

const QUIZ_QUESTIONS = [
  {
    prompt: 'What does a compiler like GCC do?',
    options: [
      'Translate your code into instructions the CPU understands',
      'Run your code on the internet',
      'Automatically delete logic bugs from your homework'
    ],
    correctIdx: 0,
    explanation: 'GCC translates human-friendly C or C++ code step by step into CPU instructions.'
  },
  {
    prompt: 'Why does GCC rewrite code into tiny single steps (GIMPLE) first?',
    options: [
      'To make the file bigger on purpose',
      'So it can spot shortcuts, constants, and unused work easily',
      'Because C does not allow loops'
    ],
    correctIdx: 1,
    explanation: 'Breaking code into tiny steps makes it easy for optimization passes to simplify math and loops.'
  },
  {
    prompt: 'What happens when you pick -O3 instead of -O0?',
    options: [
      'GCC turns off error checking',
      'GCC takes clever shortcuts (like solving loops ahead of time) so the CPU does less work',
      'The code runs in reverse order'
    ],
    correctIdx: 1,
    explanation: 'Higher optimization levels spend a moment finding shortcuts so the finished program runs faster.'
  }
];

export function TourPanel({
  tourStep,
  quizActive,
  onNext,
  onBack,
  onFinishTour,
  onClose,
  code,
  lang,
  compileResult
}) {
  const [answers, setAnswers] = useState({});
  const [spotRect, setSpotRect] = useState(null);

  const stepObj = useMemo(
    () => (tourStep >= 0 ? SPOTLIGHT_STEPS[Math.min(tourStep, SPOTLIGHT_STEPS.length - 1)] : null),
    [tourStep]
  );

  useEffect(() => {
    if (!stepObj) {
      setSpotRect(null);
      return undefined;
    }

    function measure() {
      const el = document.querySelector(`[data-tour-target="${stepObj.target}"]`);
      if (!el) {
        setSpotRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      setSpotRect({
        top: Math.max(8, r.top - 6),
        left: Math.max(8, r.left - 6),
        width: Math.min(window.innerWidth - 16, r.width + 12),
        height: r.height + 12,
        bottom: r.bottom + 6
      });
    }

    const el = document.querySelector(`[data-tour-target="${stepObj.target}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    const timer = setTimeout(measure, 180);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure);
    };
  }, [stepObj]);

  if (quizActive) {
    const answeredCount = Object.keys(answers).length;
    const score = QUIZ_QUESTIONS.filter((q, idx) => answers[idx] === q.correctIdx).length;
    const allAnswered = answeredCount === QUIZ_QUESTIONS.length;

    return (
      <section aria-label="Tour comprehension check" className="tile-paper space-y-4 px-6 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="mono-label text-[#55635A]">(Quick Check) 3 Questions</span>
            <h2 className="mt-1 font-serif text-h2 text-[#111A14]">
              {allAnswered
                ? `You finished! (${score} / ${QUIZ_QUESTIONS.length} right)`
                : 'See what stuck from the 60-second tour'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setAnswers({});
              onClose();
            }}
            className="h-9 rounded-[10px] border hairline-cream bg-[#F7F4EA] px-3.5 font-mono text-label text-[#111A14] hover:bg-[#E7ECDD]"
          >
            Close
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {QUIZ_QUESTIONS.map((q, qIdx) => {
            const picked = answers[qIdx];
            const isAnswered = picked !== undefined;
            const isCorrect = picked === q.correctIdx;

            return (
              <div key={qIdx} className="tile-paper flex flex-col justify-between p-4">
                <div>
                  <div className="mono-label text-[#55635A]">Question {qIdx + 1}</div>
                  <p className="mt-1 font-sans text-body font-medium text-[#111A14]">
                    {q.prompt}
                  </p>
                  <div className="mt-3 space-y-2">
                    {q.options.map((opt, oIdx) => {
                      const chosen = picked === oIdx;
                      const rightChoice = oIdx === q.correctIdx;
                      let cls = 'border-[#CFCABA] bg-[#F1EDE0]/60 text-[#111A14] hover:bg-[#DDE3D0]';
                      if (isAnswered && chosen && rightChoice) {
                        cls = 'border-[#0F2B21] bg-[#CDF25A] text-[#111A14]';
                      } else if (isAnswered && chosen && !rightChoice) {
                        cls = 'border-[#C9573B] bg-[#F3DFD9] text-[#111A14]';
                      } else if (isAnswered && rightChoice) {
                        cls = 'border-[#0F2B21] bg-[#DDE3D0] text-[#111A14]';
                      }
                      return (
                        <button
                          key={oIdx}
                          type="button"
                          onClick={() => setAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                          className={`w-full rounded-[8px] border px-3 py-2 text-left font-sans text-small transition-colors ${cls}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {isAnswered && (
                  <p className="mt-3 border-t hairline-cream pt-2 font-sans text-label leading-relaxed text-[#55635A]">
                    <strong className="text-[#111A14]">
                      {isCorrect ? 'Spot on!' : 'Not quite:'}
                    </strong>{' '}
                    {q.explanation}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {allAnswered && (
          <div className="tile-ink flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <p className="font-serif text-h3 text-[#EFEBDD]">
              You scored {score} out of {QUIZ_QUESTIONS.length}! Try Watch it run below to see variables change live.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAnswers({})}
                className="h-9 rounded-[10px] border hairline-pine px-4 font-mono text-label font-medium text-[#EFEBDD] hover:bg-[#194032]"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={() => {
                  setAnswers({});
                  onClose();
                }}
                className="h-9 rounded-[10px] bg-[#CDF25A] px-4 font-mono text-label font-medium text-[#111A14] hover:bg-[#EFEBDD]"
              >
                Back to exploring
              </button>
            </div>
          </div>
        )}
      </section>
    );
  }

  if (tourStep >= 0 && stepObj) {
    const isLast = tourStep === SPOTLIGHT_STEPS.length - 1;
    const cardBelow = !spotRect || spotRect.bottom + 240 < window.innerHeight;
    const cardTop = spotRect
      ? cardBelow
        ? Math.min(window.innerHeight - 230, spotRect.bottom + 12)
        : Math.max(16, spotRect.top - 220)
      : 96;

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Guided 60-second spotlight tour"
        className="fixed inset-0 z-50"
      >
        {/* Soft cream veil (no heavy dark backdrop or blur) */}
        <div
          aria-hidden="true"
          onClick={onClose}
          className="absolute inset-0 bg-[#F1EDE0]/82"
        />

        {/* Highlight frame around the active real UI section */}
        {spotRect && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed rounded-[16px] border-2 border-[#0F2B21] ring-4 ring-[#CDF25A]/75 transition-all duration-200"
            style={{
              top: `${spotRect.top}px`,
              left: `${spotRect.left}px`,
              width: `${spotRect.width}px`,
              height: `${spotRect.height}px`
            }}
          />
        )}

        {/* Spotlight instruction card */}
        <div
          className="tile-ink fixed left-1/2 z-50 w-[min(94vw,680px)] -translate-x-1/2 px-6 py-5"
          style={{ top: `${Math.max(16, cardTop)}px` }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="mono-label text-[#CDF25A]">
              Spotlight · Step {tourStep + 1} of {SPOTLIGHT_STEPS.length} · {STAGES.find((s) => s.id === stepObj.stageId)?.plain || ''}
            </span>
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {SPOTLIGHT_STEPS.map((st, idx) => (
                <span
                  key={st.target}
                  className={`h-2 rounded-full transition-all ${
                    idx === tourStep
                      ? 'w-5 bg-[#CDF25A]'
                      : idx < tourStep
                        ? 'w-2 bg-[#EFEBDD]/80'
                        : 'w-2 bg-[#EFEBDD]/30'
                  }`}
                />
              ))}
            </div>
          </div>

          <h2 className="mt-1.5 font-serif text-h2 text-[#EFEBDD]">{stepObj.title}</h2>
          <p className="mt-1.5 font-sans text-body text-[#EFEBDD]/90">
            {stepObj.buildText(code, lang, compileResult)}
          </p>
          <p className="mt-2 font-mono text-label text-[#CDF25A]">
            {stepObj.analogy}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t hairline-pine pt-3">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-[10px] border hairline-pine px-3 font-mono text-label text-[#EFEBDD]/80 hover:bg-[#194032]"
            >
              Esc · Close
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onBack}
                disabled={tourStep === 0}
                className="h-9 rounded-[10px] border hairline-pine px-3.5 font-mono text-label text-[#EFEBDD] hover:bg-[#194032] disabled:opacity-35"
              >
                Back
              </button>
              {!isLast ? (
                <button
                  type="button"
                  onClick={onNext}
                  className="h-9 rounded-[10px] bg-[#CDF25A] px-4 font-mono text-label font-medium text-[#111A14] hover:bg-[#EFEBDD]"
                >
                  Next →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAnswers({});
                    onFinishTour();
                  }}
                  className="h-9 rounded-[10px] bg-[#CDF25A] px-4 font-mono text-label font-medium text-[#111A14] hover:bg-[#EFEBDD]"
                >
                  Take quick check →
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
