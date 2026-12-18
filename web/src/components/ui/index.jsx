import { useState } from 'react';
import { motion } from 'framer-motion';
import { TOKENS } from '../../styles/tokens';

export function Tile({ surface = 'paper', padded = false, className = '', children, ...rest }) {
  const base = surface === 'ink' ? 'tile-ink' : 'tile-paper';
  const pad = padded ? 'p-6' : '';
  return (
    <div className={`${base} ${pad} ${className}`.trim()} {...rest}>
      {children}
    </div>
  );
}

export function Eyebrow({ onInk = false, className = '', children }) {
  return (
    <span
      className={`eyebrow ${onInk ? 'text-[#EFEBDD]/80' : 'text-[#4A5A50]'} ${className}`.trim()}
    >
      {children}
    </span>
  );
}

export function Button({
  variant = 'secondary',
  active = false,
  className = '',
  children,
  ...rest
}) {
  const base =
    'inline-flex h-9 items-center justify-center gap-2 rounded-[10px] px-3.5 font-sans text-small font-medium transition-colors disabled:opacity-45';
  const variants = {
    primary:
      'bg-[#0F2B21] text-[#EFEBDD] hover:bg-[#CDF25A] hover:text-[#111A14]',
    secondary: active
      ? 'border border-[#0F2B21] bg-[#0F2B21] text-[#EFEBDD]'
      : 'border hairline-cream bg-[#F7F4EA] text-[#111A14] hover:bg-[#E7ECDD]',
    link:
      'px-2 text-[#111A14] underline decoration-[#CFCABA] underline-offset-4 hover:decoration-[#0F2B21]'
  };
  return (
    <button
      type="button"
      className={`${base} ${variants[variant] || variants.secondary} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Chip({ onInk = false, accent = false, className = '', children }) {
  let colors = 'border hairline-cream bg-[#F1EDE0] text-[#4A5A50]';
  if (onInk) {
    colors = accent
      ? 'border border-[#CDF25A]/40 bg-[#0F2B21] text-[#CDF25A]'
      : 'border hairline-pine bg-[#0F2B21] text-[#EFEBDD]';
  } else if (accent) {
    colors = 'border border-[#0F2B21] bg-[#0F2B21] text-[#CDF25A]';
  }
  return <span className={`tag-chip ${colors} ${className}`.trim()}>{children}</span>;
}

export function Segmented({
  options,
  value,
  onChange,
  ariaLabel,
  layoutId = 'segmented-pill',
  onInk = false,
  className = ''
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex h-9 items-center gap-1 rounded-[10px] border p-0.5 ${
        onInk ? 'hairline-pine bg-[#0A1F17]' : 'hairline-cream bg-[#F1EDE0]'
      } ${className}`.trim()}
    >
      {options.map((opt) => {
        const selected = opt.id === value;
        return (
          <button
            key={String(opt.id)}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(opt.id)}
            className="relative h-7 rounded-[8px] px-2.5 font-mono text-label font-medium transition-colors"
          >
            {selected && (
              <motion.span
                layoutId={layoutId}
                transition={{ duration: TOKENS.motion.medium, ease: TOKENS.motion.ease }}
                className="pointer-events-none absolute inset-0 z-0 rounded-[8px] border-b-2 border-b-[#CDF25A] bg-[#0F2B21]"
              />
            )}
            <span
              className={`relative z-10 ${
                selected
                  ? 'text-[#EFEBDD]'
                  : onInk
                    ? 'text-[#EFEBDD]/80 hover:text-[#EFEBDD]'
                    : 'text-[#4A5A50] hover:text-[#111A14]'
              }`}
            >
              {opt.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Tabs({ tabs, activeId, onChange, ariaLabel, freshMap = {}, layoutId = 'tabs-underline' }) {
  return (
    <div className="border-b hairline-cream pt-2">
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex flex-wrap items-center gap-6 sm:gap-8"
      >
        {tabs.map((tab) => {
          const selected = activeId === tab.id;
          const hasFresh = Boolean(freshMap[tab.id]);
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={selected}
              onClick={() => onChange(tab.id)}
              className={`relative flex items-center gap-2 pb-3 font-sans text-small font-medium transition-colors ${
                selected ? 'text-[#111A14]' : 'text-[#55635A] hover:text-[#111A14]'
              }`}
            >
              <span>{tab.label}</span>
              {hasFresh && (
                <span
                  title="Fresh compiler data ready"
                  className="h-1.5 w-1.5 rounded-full bg-[#CDF25A] ring-1 ring-[#0F2B21]/40"
                />
              )}
              {selected && (
                <motion.span
                  layoutId={layoutId}
                  transition={{ duration: TOKENS.motion.medium, ease: TOKENS.motion.ease }}
                  className="absolute inset-x-0 bottom-[-1px] h-[2px] bg-[#0F2B21]"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Stat({ label, value, caption, surface = 'paper', className = '' }) {
  const onInk = surface === 'ink';
  return (
    <Tile surface={surface} padded className={className}>
      <Eyebrow onInk={onInk}>{label}</Eyebrow>
      <div
        className={`numeral-tabular my-2 font-serif text-h1 italic ${
          onInk ? 'text-[#CDF25A]' : 'text-[#111A14]'
        }`}
      >
        {value}
      </div>
      {caption && (
        <p className={`font-sans text-small ${onInk ? 'text-[#EFEBDD]/85' : 'text-[#55635A]'}`}>
          {caption}
        </p>
      )}
    </Tile>
  );
}

export function CodePanel({ title, subtitle, actions, surface = 'ink', children, footer, className = '' }) {
  const onInk = surface === 'ink';
  return (
    <Tile surface={surface} className={`flex flex-col overflow-hidden ${className}`.trim()}>
      <div
        className={`flex flex-wrap items-center justify-between gap-2.5 border-b px-5 py-3 ${
          onInk ? 'hairline-pine' : 'hairline-cream'
        }`}
      >
        <div className="flex flex-wrap items-baseline gap-2.5">
          {title && <Eyebrow onInk={onInk}>{title}</Eyebrow>}
          {subtitle && (
            <span className={`font-mono text-label ${onInk ? 'text-[#EFEBDD]/80' : 'text-[#4A5A50]'}`}>
              {subtitle}
            </span>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <div className="flex-1">{children}</div>
      {footer && (
        <div
          className={`border-t px-5 py-2.5 ${
            onInk ? 'hairline-pine bg-[#0A1F17]' : 'hairline-cream bg-[#F1EDE0]/65'
          }`}
        >
          {footer}
        </div>
      )}
    </Tile>
  );
}

export function Tooltip({ text, label = 'Info', triggerLabel = 'i' }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="flex h-5 w-5 items-center justify-center rounded-full border hairline-cream bg-[#F7F4EA] font-mono text-label text-[#4A5A50] hover:text-[#111A14]"
      >
        {triggerLabel}
      </button>
      {open && (
        <div
          role="tooltip"
          className="absolute right-0 top-full z-40 mt-2 w-56 rounded-[10px] border border-[#CFCABA] bg-[#0F2B21] p-3 font-sans text-label text-[#EFEBDD]"
        >
          {text}
        </div>
      )}
    </div>
  );
}
