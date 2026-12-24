/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Cinzel', 'Georgia', 'serif'],
        body: ['"EB Garamond"', 'Georgia', 'serif'],
      },
      // softer corners everywhere
      borderRadius: { sm: '5px' },
      colors: {
        // the map's gold (its borders, routes and badges)
        amber: { 50: '#fdf6e3', 100: '#f8eac6', 200: '#f3dba2', 300: '#f6d27a', 400: '#efc264', 500: '#e2b04f', 600: '#b98a38', 700: '#8c6526', 800: '#6b4b1c', 900: '#4a3413', 950: '#2c1e0a' },
        // what the panels are written and drawn in: night blue in the game, pale mist where one reads (see styles.css)
        ink: 'rgb(var(--ink) / <alpha-value>)',
        parchment: { DEFAULT: 'rgb(var(--ground) / <alpha-value>)', light: 'rgb(var(--card) / <alpha-value>)' },
        good: 'rgb(var(--good) / <alpha-value>)',
        bad: 'rgb(var(--bad) / <alpha-value>)',
        brass: 'rgb(var(--brass) / <alpha-value>)',
        mark: 'rgb(var(--mark) / <alpha-value>)',
        lit: 'var(--lit)',
        // frames and bars: the deep sea of the map (they were dark wood once)
        wood: { DEFAULT: '#1d3241', light: '#2d4a5c', dark: '#101f2a' },
        sea: { DEFAULT: '#1d2f3c', deep: '#0f1c26' },
      },
    },
  },
  plugins: [],
};
