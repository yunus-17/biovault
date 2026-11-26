/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        biovault: {
          violet: '#51375B',
          obsidian: '#060409',
          magenta: '#5A3598',
          pastel: '#AE9ABB',
          moss: '#768340',
          pearl: '#F5F2F8',
        },
        status: {
          success: '#4CAF50',
          warning: '#F4A261',
          error: '#EF5373',
          information: '#4A90E2',
          active: '#17BEBB',
        },
      },
      fontFamily: {
        sans: ['Manrope', 'sans-serif'],
        serif: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        display: ['"Cormorant Garamond"', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
};
