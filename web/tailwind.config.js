/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    fontSize: {
      display: ['var(--text-display)', { lineHeight: 'var(--leading-display)', letterSpacing: '-0.02em' }],
      h1: ['var(--text-h1)', { lineHeight: 'var(--leading-h1)', letterSpacing: '-0.02em' }],
      h2: ['var(--text-h2)', { lineHeight: 'var(--leading-h2)', letterSpacing: '-0.015em' }],
      h3: ['var(--text-h3)', { lineHeight: 'var(--leading-h3)', letterSpacing: '-0.01em' }],
      body: ['var(--text-body)', { lineHeight: 'var(--leading-body)' }],
      small: ['var(--text-small)', { lineHeight: 'var(--leading-small)' }],
      code: ['var(--text-code)', { lineHeight: 'var(--leading-code)' }],
      label: ['var(--text-label)', { lineHeight: 'var(--leading-label)', letterSpacing: '0.08em' }]
    },
    extend: {
      colors: {
        canvas: '#F1EDE0',
        cream: '#F7F4EA',
        paper: '#F7F4EA',
        sage: '#DDE3D0',
        pine: '#0F2B21',
        lime: '#CDF25A',
        terracotta: '#C9573B',
        ink: '#111A14',
        muted: '#55635A',
        tech: '#4A5A50',
        hairline: '#CFCABA'
      },
      fontFamily: {
        serif: ['"Newsreader Variable"', '"Newsreader Fallback"', 'Georgia', 'serif'],
        sans: ['"Inter Tight Variable"', '"Inter Tight Fallback"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', '"IBM Plex Mono Fallback"', 'ui-monospace', 'monospace']
      },
      spacing: {
        1: '4px',
        2: '8px',
        3: '12px',
        4: '16px',
        6: '24px',
        8: '32px',
        12: '48px'
      },
      borderRadius: {
        tile: '16px',
        btn: '10px'
      }
    }
  },
  plugins: []
};
