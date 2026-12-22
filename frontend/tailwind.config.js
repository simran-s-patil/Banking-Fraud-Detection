/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        sentinel: {
          canvas:        '#F4F7FA',
          surface:       '#FFFFFF',
          well:          '#F8FAFC',
          navRoot:       '#0B1D30',
          navSurface:    '#102A43',
          navElevated:   '#1B3A57',
          navMuted:      '#829AB1',
          primary:       '#1769AA',
          primaryHover:  '#125386',
          primaryActive: '#0D3E64',
          primaryTint:   '#EBF4FA',
          textPrimary:   '#102A43',
          textSecondary: '#486581',
          textMuted:     '#829AB1',
          borderDefault: '#E2E8F0',
          borderStrong:  '#CBD5E1',
          borderSubtle:  '#EDF2F7',
        },
        risk: {
          critical:       '#D32F2F',
          criticalBg:     '#FEECEB',
          criticalBorder: '#FCA5A5',
          warning:        '#ED6C02',
          warningBg:      '#FFF4E5',
          warningBorder:  '#FCD34D',
          info:           '#0288D1',
          infoBg:         '#E1F5FE',
          infoBorder:     '#BAE6FD',
          clear:          '#2E7D32',
          clearBg:        '#EDF7ED',
          clearBorder:    '#86EFAC',
        },
        navy: {
          950: '#050a14',
          900: '#0B1D30',
          800: '#102A43',
          700: '#1B3A57',
          600: '#243049',
          500: '#334E68',
        },
        brand: {
          emerald: '#2E7D32',
          red:     '#D32F2F',
          amber:   '#ED6C02',
          sky:     '#1769AA',
          violet:  '#6D28D9',
        },
      },
      boxShadow: {
        popover: '0 1px 3px rgba(16, 42, 69, 0.06), 0 4px 12px rgba(16, 42, 69, 0.04)',
        modal:   '0 8px 24px rgba(11, 29, 48, 0.16), 0 20px 48px rgba(11, 29, 48, 0.12)',
      },
      animation: {
        'fade-in': 'fadeIn 0.2s ease-out',
        'slide-in': 'slideIn 0.2s ease-out',
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
      keyframes: {
        fadeIn: {
          '0%':   { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideIn: {
          '0%':   { opacity: '0', transform: 'translateY(-4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
}
