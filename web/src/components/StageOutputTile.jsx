import { useMemo, useState } from 'react';

export function StageOutputTile({
  stage,
  code,
  compileResult,
  loading,
  errorText
}) {
  const [copied, setCopied] = useState(false);

  const outputText = useMemo(() => {
    if (!stage) return '';
    if (stage.id === 'source') return code;
    if (!compileResult?.ok) return '';
    return compileResult[stage.apiField] || '';
  }, [stage, code, compileResult]);

  const lines = useMemo(() => {
    if (!outputText) return [];
    return outputText.split('\n');
  }, [outputText]);

  async function handleCopy() {
    if (!outputText) return;
    try {
      await navigator.clipboard.writeText(outputText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard not permitted
    }
  }

  return (
    <section
      aria-label={`${stage.title} output`}
      className="tile-cream flex flex-col overflow-hidden"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b hairline-cream px-5 py-4">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2.5">
            <span className="mono-label text-[#5E6A60]">({stage.num}) Stage</span>
            <h2 className="font-serif text-2xl tracking-tight text-[#111A14]">
              {stage.title}
            </h2>
          </div>
          <p className="mt-1 font-serif text-base text-[#5E6A60]">
            <span className="mono-label mr-2 text-[#111A14]/70">What is this?</span>
            {stage.explanation}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {lines.length > 0 && (
            <span className="tag-chip border hairline-cream text-[#5E6A60]">
              {lines.length} lines
            </span>
          )}
          <button
            type="button"
            onClick={handleCopy}
            disabled={!outputText}
            aria-label="Copy stage output"
            className="rounded-[10px] border hairline-cream px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-[#111A14] transition-colors hover:bg-[#EFEBDD] disabled:opacity-40"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {loading && (
        <div className="px-5 py-6">
          <p className="mono-label text-[#5E6A60]">Waking the compiler...</p>
          <div className="mt-3 h-[2px] w-full overflow-hidden bg-[#CFCABA]">
            <div className="h-full w-1/3 animate-pulse bg-[#C6F24E]" />
          </div>
        </div>
      )}

      {!loading && errorText && stage.id !== 'source' && (
        <div className="m-5 rounded-[10px] border border-[#CFCABA] border-l-4 border-l-[#F0552D] bg-[#EFEBDD] p-4">
          <p className="mono-label text-[#111A14]">GCC Compilation Error</p>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-[#111A14]">
            {errorText}
          </pre>
        </div>
      )}

      {!loading && !errorText && !outputText && stage.id !== 'source' && (
        <div className="px-5 py-12 text-center">
          <p className="font-serif text-xl text-[#111A14]">
            Ready to inspect GCC&apos;s pipeline.
          </p>
          <p className="mt-1.5 font-sans text-sm text-[#5E6A60]">
            Choose an example from the top bar or edit the code, then click Compile.
          </p>
        </div>
      )}

      {!loading && (stage.id === 'source' || (!errorText && outputText)) && (
        <div className="code-scroll max-h-[430px] overflow-auto bg-[#F6F3E8] px-2 py-3">
          <table className="w-full border-collapse font-mono text-[12.5px] leading-[1.6]">
            <tbody>
              {lines.map((line, idx) => (
                <tr key={idx} className="hover:bg-[#EFEBDD]/70">
                  <td className="w-12 select-none pr-4 text-right align-top text-[#5E6A60]/70">
                    {idx + 1}
                  </td>
                  <td className="whitespace-pre pr-4 text-[#111A14]">{line || ' '}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
