/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#0f1115',
        card: '#171b23',
        border: '#262c38',
        primary: '#5b8def',
        'primary-2': '#8a6cff',
        muted: '#8b95a8',
      },
    },
  },
  plugins: [],
}
