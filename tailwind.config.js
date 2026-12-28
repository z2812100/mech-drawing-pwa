/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          'system-ui',
          'sans-serif',
        ],
        mono: [
          '"SF Mono"',
          'ui-monospace',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
      colors: {
        draft: {
          paper: '#FFFFFF',
          cream: '#FAF8F2',
          ink: '#111827',
          slate: '#334155',
          muted: '#64748B',
          border: '#CBD5E1',
          surface: '#F8FAFC',
          accent: '#0F4C81',
        },
      },
    },
  },
  plugins: [],
};
