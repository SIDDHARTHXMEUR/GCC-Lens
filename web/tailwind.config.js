/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F1EDE0',
        cream: '#F7F4EA',
        sage: '#DDE3D0',
        pine: '#0F2B21',
        lime: '#CDF25A',
        terracotta: '#C9573B',
        ink: '#111A14',
        muted: '#55635A',
        hairline: '#CFCABA'
      },
      fontFamily: {
        serif: ['Newsreader', 'Georgia', 'serif'],
        sans: ['"Inter Tight"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace']
      },
      borderRadius: {
        tile: '14px',
        btn: '10px'
      }
    }
  },
  plugins: []
};
