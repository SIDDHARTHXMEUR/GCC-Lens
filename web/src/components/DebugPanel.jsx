export function DebugPanel({ health, lastRequest, recentTimings }) {
  return (
    <aside
      aria-label="Compiler debug panel"
      className="tile-pine px-6 py-4 font-mono text-label text-[#F1EDE0]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b hairline-pine pb-2.5">
        <span className="text-[#CDF25A]">DEBUG PANEL (?debug=1)</span>
        <span>
          GCC: {health?.gccVersion || 'unknown'} ({health?.gccBanner || 'n/a'})
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-[10px] border hairline-pine bg-[#0A1F17] p-3">
          <div className="text-[#EFEBDD]/80">LAST REQUEST</div>
          {lastRequest ? (
            <div className="mt-1 space-y-0.5">
              <div>
                lang={lastRequest.lang} · opt=-{lastRequest.optLevel} · status={lastRequest.ok ? 'ok' : 'err'}
              </div>
              <div>
                serverMs={lastRequest.serverDurationMs ?? '-'}ms · roundTrip={lastRequest.clientDurationMs}ms
              </div>
              <div className="text-[#CDF25A]">
                cache={lastRequest.cached ? 'HIT' : 'MISS'}
              </div>
            </div>
          ) : (
            <div className="mt-1 text-[#EFEBDD]/80">No requests recorded yet</div>
          )}
        </div>

        <div className="rounded-[10px] border hairline-pine bg-[#0A1F17] p-3 md:col-span-2">
          <div className="text-[#EFEBDD]/80">RECENT TIMINGS (LAST 5)</div>
          <div className="mt-1 flex flex-wrap gap-2">
            {recentTimings.length === 0 ? (
              <span className="text-[#EFEBDD]/80">None yet</span>
            ) : (
              recentTimings.map((t, idx) => (
                <span
                  key={`${t.at}-${idx}`}
                  className="rounded border hairline-pine px-2 py-0.5 text-label"
                >
                  -{t.optLevel} ({t.lang}): {t.clientDurationMs}ms {t.cached ? '[cached]' : '[fresh]'}
                </span>
              ))
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
