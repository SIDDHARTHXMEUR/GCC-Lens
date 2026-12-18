export const TOKENS = {
  fonts: {
    serif: '"Newsreader Variable", "Newsreader Fallback", Georgia, serif',
    sans: '"Inter Tight Variable", "Inter Tight Fallback", system-ui, sans-serif',
    mono: '"IBM Plex Mono", "IBM Plex Mono Fallback", ui-monospace, monospace'
  },
  fontSize: {
    display: 64,
    h1: 44,
    h2: 30,
    h3: 22,
    body: 16,
    small: 14,
    code: 13.5,
    label: 12
  },
  colors: {
    canvas: '#F1EDE0',
    paper: '#F7F4EA',
    inkSurface: '#0F2B21',
    lime: '#CDF25A',
    terracotta: '#C9573B',
    textPrimary: '#111A14',
    textSecondary: '#55635A',
    textTech: '#4A5A50',
    textOnInk: '#EFEBDD',
    hairline: '#CFCABA'
  },
  lineIdentity: [
    { id: 'moss', hex: '#6B8F5E', tint: 'rgba(107, 143, 94, 0.12)' },
    { id: 'ochre', hex: '#B8893B', tint: 'rgba(184, 137, 59, 0.12)' },
    { id: 'clay', hex: '#B8644A', tint: 'rgba(184, 100, 74, 0.12)' },
    { id: 'stone', hex: '#8A8F7A', tint: 'rgba(138, 143, 122, 0.12)' },
    { id: 'olive', hex: '#8F9B3F', tint: 'rgba(143, 155, 63, 0.12)' },
    { id: 'umber', hex: '#7A5C45', tint: 'rgba(122, 92, 69, 0.12)' }
  ],
  motion: {
    ease: [0.2, 0.8, 0.2, 1] as const,
    fast: 0.16,
    medium: 0.24,
    slow: 0.36
  }
} as const;

export function getLineIdentity(lineNumber: number) {
  const n = Math.max(1, Number(lineNumber) || 1);
  return TOKENS.lineIdentity[(n - 1) % TOKENS.lineIdentity.length];
}
