/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        morning: {
          50: '#FFFDF7',
          100: '#FDF6E9',
          200: '#F9E7C8',
          500: '#E88A3E',
          600: '#D16C22',
        },
        campus: {
          brick: '#B84A39',
          pine: '#2D6A4F',
          asphalt: '#333C4A',
        },
      },
      fontFamily: {
        sans: [
          'PingFang SC',
          'Hiragino Sans GB',
          'Microsoft YaHei',
          'Noto Sans SC',
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};
