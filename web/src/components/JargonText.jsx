import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GLOSSARY_TERMS } from '../data/glossary';

const ALIAS_MAP = new Map();
const ALL_ALIASES = [];
for (const entry of GLOSSARY_TERMS) {
  if (entry.underline === false) continue;
  for (const alias of entry.aliases) {
    ALIAS_MAP.set(alias.toLowerCase(), entry);
    ALL_ALIASES.push(alias);
  }
}
ALL_ALIASES.sort((a, b) => b.length - a.length);
const JARGON_REGEX = ALL_ALIASES.length
  ? new RegExp(
      `\\b(${ALL_ALIASES.map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
      'gi'
    )
  : null;

function JargonWord({ word, entry }) {
  const [open, setOpen] = useState(false);

  return (
    <span
      className="relative inline-block"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-label={`${entry.term}: ${entry.definition}`}
        className="border-b border-dotted border-[#55635A]/55 font-inherit text-inherit transition-colors hover:border-[#111A14]"
      >
        {word}
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 z-40 mb-2 w-64 -translate-x-1/2 rounded-[10px] border border-[#CFCABA] bg-[#0F2B21] p-3 text-left font-sans text-xs leading-relaxed text-[#F1EDE0]"
        >
          <span className="mono-label block text-[#CDF25A]">{entry.term}</span>
          <span className="mt-1 block">{entry.definition}</span>
        </span>
      )}
    </span>
  );
}

export function JargonText({ text }) {
  const parts = useMemo(() => {
    if (!text) return [];
    if (!JARGON_REGEX) return [{ type: 'text', value: text }];
    const tokens = [];
    let lastIndex = 0;
    const seenTerms = new Set();
    let count = 0;
    JARGON_REGEX.lastIndex = 0;
    let match;
    while ((match = JARGON_REGEX.exec(text)) !== null) {
      if (match.index > lastIndex) {
        tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
      }
      const word = match[0];
      const entry = ALIAS_MAP.get(word.toLowerCase());
      if (entry && !seenTerms.has(entry.term) && count < 2) {
        seenTerms.add(entry.term);
        count += 1;
        tokens.push({ type: 'jargon', value: word, entry });
      } else {
        tokens.push({ type: 'text', value: word });
      }
      lastIndex = match.index + word.length;
    }
    if (lastIndex < text.length) {
      tokens.push({ type: 'text', value: text.slice(lastIndex) });
    }
    return tokens;
  }, [text]);

  return (
    <>
      {parts.map((part, idx) =>
        part.type === 'jargon' ? (
          <JargonWord key={idx} word={part.value} entry={part.entry} />
        ) : (
          <span key={idx}>{part.value}</span>
        )
      )}
    </>
  );
}

const TERM_TO_STAGE = {
  Macro: 'preprocessed',
  GIMPLE: 'gimple',
  RTL: 'rtl',
  Assembly: 'assembly',
  Binary: 'disassembly'
};

export function GlossaryModal({ open, onClose, onJumpToStage }) {
  const [query, setQuery] = useState('');

  const filteredTerms = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return GLOSSARY_TERMS;
    return GLOSSARY_TERMS.filter(
      (item) =>
        item.term.toLowerCase().includes(q) ||
        item.definition.toLowerCase().includes(q) ||
        item.aliases.some((a) => a.toLowerCase().includes(q))
    );
  }, [query]);

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Compiler glossary"
          className="fixed inset-0 z-50 flex justify-end"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="absolute inset-0 bg-[#0F2B21]/30"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#CFCABA] bg-[#F7F4EA]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b hairline-cream px-6 py-4">
              <div>
                <span className="mono-label text-[#55635A]">Glossary · Plain English</span>
                <h2 className="mt-0.5 font-serif text-2xl text-[#111A14]">
                  Words you will see here
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-[10px] border hairline-cream px-3 py-1.5 font-mono text-xs uppercase text-[#111A14] hover:bg-[#F1EDE0]"
              >
                Close
              </button>
            </div>

            <div className="border-b hairline-cream bg-[#F1EDE0]/55 px-6 py-3">
              <div className="flex items-center gap-2">
                <input
                  type="search"
                  autoFocus
                  aria-label="Search glossary terms"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search terms (e.g., GIMPLE, register, inline)..."
                  className="w-full rounded-[10px] border hairline-cream bg-[#F7F4EA] px-3.5 py-2 font-sans text-sm text-[#111A14] placeholder:text-[#55635A]/75 focus:border-[#0F2B21] focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="shrink-0 rounded-[10px] border hairline-cream bg-[#F7F4EA] px-3 py-2 font-mono text-xs text-[#55635A] hover:text-[#111A14]"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="code-scroll flex-1 divide-y hairline-cream overflow-y-auto px-6 py-2">
              {filteredTerms.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="font-serif text-xl text-[#111A14]">No matching terms</p>
                  <p className="mt-1 font-sans text-sm text-[#55635A]">
                    Try searching for &ldquo;loop&rdquo;, &ldquo;register&rdquo;, or &ldquo;GIMPLE&rdquo;.
                  </p>
                </div>
              ) : (
                filteredTerms.map((item) => {
                  const targetStage = TERM_TO_STAGE[item.term];
                  return (
                    <div key={item.term} className="py-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-serif text-xl text-[#111A14]">{item.term}</div>
                        {targetStage && onJumpToStage && (
                          <button
                            type="button"
                            onClick={() => {
                              onJumpToStage(targetStage);
                              onClose();
                            }}
                            className="rounded-[8px] border hairline-cream bg-[#F1EDE0] px-2.5 py-1 font-mono text-[11px] text-[#0F2B21] hover:bg-[#DDE3D0]"
                          >
                            Open stage -&gt;
                          </button>
                        )}
                      </div>
                      <p className="mt-1 font-sans text-sm leading-relaxed text-[#55635A]">
                        {item.definition}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

const SHORTCUTS = [
  { keys: 'Ctrl / Cmd + Enter', action: 'Compile your code immediately with GCC' },
  { keys: '1 – 6', action: 'Switch between stages (Source through Object)' },
  { keys: 'Space', action: 'Play or pause Watch It Run playback' },
  { keys: 'Left / Right', action: 'Step backward or forward in Passes & Watch It Run' },
  { keys: '?', action: 'Open or close this keyboard shortcuts guide' },
  { keys: 'Esc', action: 'Close open dialogs or the guided tour' }
];

export function ShortcutsModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2B21]/70 p-4"
      onClick={onClose}
    >
      <div
        className="tile-cream w-full max-w-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b hairline-cream px-6 py-4">
          <div>
            <span className="mono-label text-[#55635A]">Keyboard Navigation</span>
            <h2 className="mt-0.5 font-serif text-3xl text-[#111A14]">Shortcuts</h2>
          </div>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            className="rounded-[10px] border hairline-cream px-3.5 py-2 font-mono text-xs uppercase text-[#111A14] hover:bg-[#F1EDE0]"
          >
            Close
          </button>
        </div>

        <div className="divide-y hairline-cream px-6 py-2">
          {SHORTCUTS.map((item) => (
            <div key={item.keys} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <span className="rounded-[6px] border hairline-cream bg-[#F1EDE0] px-2.5 py-1 font-mono text-xs font-medium text-[#0F2B21]">
                {item.keys}
              </span>
              <span className="font-sans text-sm text-[#55635A]">{item.action}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
