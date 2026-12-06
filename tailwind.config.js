/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    borderRadius: { none: '0px', sm: '2px', DEFAULT: '2px', md: '4px' },
    extend: {
      colors: {
        alabaster: '#F7F9F0',
        hair: '#D6DEC7',
        forest: { DEFAULT: '#4A6A32', 50: '#F1F6EA', 100: '#E2EDD5' },
        steel: { DEFAULT: '#3E4D36', light: '#6B7A5F' },
        rust: { DEFAULT: '#B91C1C', 50: '#FBEFEE' },
        moss: { DEFAULT: '#7A9A4E', 50: '#F4F8EC' },
        ink: '#1E2A17',
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      keyframes: {
        scan: { '0%': { top: '8%' }, '100%': { top: '92%' } },
        blink: { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.2' } },
      },
      animation: {
        scan: 'scan 1.4s ease-in-out infinite alternate',
        blink: 'blink 1.2s steps(2) infinite',
      },
    },
  },
  plugins: [],
};
