/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#EFEBDD',
        cream: '#F6F3E8',
        forest: '#14301F',
        lime: '#C6F24E',
        marker: '#F0552D',
        ink: '#111A14',
        muted: '#5E6A60',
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
