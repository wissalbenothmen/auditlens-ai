/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  '#EFF6FF',
          100: '#DBEAFE',
          500: '#3B82F6',
          600: '#2563EB',
          700: '#1D4ED8',
          900: '#1E3A8A',
        },
        ai: {
          50:  '#F5F3FF',
          100: '#EDE9FE',
          500: '#8B5CF6',
          600: '#7C3AED',
          700: '#6D28D9',
        },
      },
      keyframes: {
        'slide-in': {
          '0%':   { transform: 'translateY(-6px)', opacity: '0' },
          '100%': { transform: 'translateY(0)',    opacity: '1' },
        },
        'sparkle-pulse': {
          '0%,100%': { transform: 'scale(1)',   opacity: '1' },
          '50%':     { transform: 'scale(1.1)', opacity: '0.8' },
        },
        'count-up': {
          '0%':   { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'slide-in':      'slide-in 200ms ease-out',
        'sparkle-pulse': 'sparkle-pulse 1.8s ease-in-out infinite',
        'count-up':      'count-up 400ms ease-out',
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
};
