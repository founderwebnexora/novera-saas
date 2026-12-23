/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          '"Inter"',
          '"Noto Sans Devanagari"',
          '"Noto Sans Telugu"',
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
      },
      colors: {
        novera: {
          blue: '#4361EE',
          indigo: '#5E56E6',
          violet: '#7B4CE0',
          orchid: '#B254D2',
          soft: '#F4F3FF',
          tint: '#ECE9FE',
          border: '#E6E8F0',
          surface: '#F7F8FC',
        },
        wa: {
          canvas: '#F1F0EB',
          out: '#DCF8C6',
          outBorder: '#C7E8B0',
          ai: '#F3F0FF',
          aiBorder: '#D8CEFF',
          note: '#FFF9E6',
          noteBorder: '#F2D679',
          teal: '#00A884',
          green: '#16A34A',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(16, 24, 40, 0.04), 0 1px 3px rgba(16, 24, 40, 0.06)',
        elevated: '0 4px 16px rgba(16, 24, 40, 0.08), 0 1px 3px rgba(16, 24, 40, 0.05)',
        glow: '0 4px 20px rgba(94, 86, 230, 0.22)',
      },
    },
  },
  plugins: [],
};
