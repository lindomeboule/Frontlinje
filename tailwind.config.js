/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './world.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Cinzel', 'Georgia', 'serif'],
        body: ['"EB Garamond"', 'Georgia', 'serif'],
      },
      colors: {
        ink: '#2a1d12',
        parchment: { DEFAULT: '#eadcb8', light: '#f4ead2', dark: '#d7c39a' },
        wood: { DEFAULT: '#2b1d12', light: '#3d2a1a', dark: '#1a110a' },
        sea: { DEFAULT: '#1d2f3c', deep: '#0f1c26' },
      },
    },
  },
  plugins: [],
};
