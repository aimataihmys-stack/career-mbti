import { defineTheme } from '@astryxdesign/core/theme';
import { defaultThemeSlug, themes } from '../astryx-themes';
import type { FieldKey } from '../types/career';

export type FieldColorVariant =
  | 'blue'
  | 'pink'
  | 'yellow'
  | 'green'
  | 'orange'
  | 'cyan'
  | 'red'
  | 'teal';

export const FIELD_COLOR_VARIANT: Record<FieldKey, FieldColorVariant> = {
  tech: 'blue',
  art: 'pink',
  idea: 'yellow',
  nature: 'green',
  heart: 'orange',
  explore: 'cyan',
  action: 'red',
  media: 'teal',
};

export const FIELD_SHORT_LABEL: Record<FieldKey, string> = {
  tech: '디지털',
  art: '비주얼',
  idea: '기획',
  nature: '자연과학',
  heart: '상담·나눔',
  explore: '탐구·추리',
  action: '액션·현장',
  media: '미디어',
};

const KRDS_FONT_STACK =
  "'Pretendard GOV', 'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif";

export const krdsStudentTheme = defineTheme({
  name: 'krds-student-portal',
  extends: themes[defaultThemeSlug],
  tokens: {
    '--font-family-body': KRDS_FONT_STACK,
    '--font-family-heading': KRDS_FONT_STACK,
    '--font-size-2xs': '0.75rem',
    '--font-size-xs': '0.75rem',
    '--font-size-sm': '0.875rem',
    '--font-size-base': '0.9375rem',
    '--font-size-lg': '1.125rem',
    '--font-size-xl': '1.375rem',
    '--font-size-2xl': '1.625rem',
    '--font-size-3xl': '1.875rem',
    '--text-heading-1-weight': '700',
    '--text-heading-2-weight': '700',
    '--text-heading-3-weight': '700',
    '--text-heading-4-weight': '700',
    '--text-body-leading': '1.55',
    '--text-supporting-leading': '1.5',

    // KRDS light surfaces & crisp borders
    '--color-background-body': ['#F8FAFC', '#11161D'],
    '--color-background-surface': ['#FFFFFF', '#181E26'],
    '--color-background-card': ['#FFFFFF', '#181E26'],
    '--color-background-muted': ['#EEF2F7', '#1E2733'],
    '--color-border': ['#D8E5FD', '#334155'],
    '--color-border-emphasized': ['#8A949E', '#94A3B8'],
    '--color-track': ['#E6E8EA', '#334155'],

    // KRDS high-contrast text (primary >= 16:1, secondary >= 7.5:1)
    '--color-text-primary': ['#131416', '#FFFFFF'],
    '--color-text-secondary': ['#464C53', '#D6DEEA'],
    '--color-icon-primary': ['#1E2124', '#FFFFFF'],
    '--color-icon-secondary': ['#464C53', '#D6DEEA'],

    // KRDS primary blue accent (#0B50D0, 7.1:1 with white text)
    '--color-accent': ['#0B50D0', '#4C87F6'],
    '--color-accent-muted': ['#E7F4FE', '#11223A'],
    '--color-on-accent': ['#FFFFFF', '#000000'],
    '--color-text-accent': ['#0B50D0', '#86AFF9'],
    '--color-icon-accent': ['#0B50D0', '#86AFF9'],

    // KRDS semantic status colors (all >= 4.5:1)
    '--color-info': ['#0B50D0', '#4C87F6'],
    '--color-info-muted': ['#ECF2FE', '#15253E'],
    '--color-on-info': ['#FFFFFF', '#000000'],
    '--color-on-info-muted': ['#063A74', '#B1CEFB'],
    '--color-success': ['#1A6F2D', '#228738'],
    '--color-success-muted': ['#EAF6EC', '#112918'],
    '--color-on-success': ['#FFFFFF', '#000000'],
    '--color-on-success-muted': ['#145523', '#7BE08D'],
    '--color-warning': ['#8A5C00', '#C78500'],
    '--color-warning-muted': ['#FFF3DB', '#2D2108'],
    '--color-on-warning': ['#FFFFFF', '#000000'],
    '--color-on-warning-muted': ['#664300', '#FFDF4D'],
    '--color-error': ['#BD2C0F', '#DE3412'],
    '--color-error-muted': ['#FDEFEC', '#311410'],
    '--color-on-error': ['#FFFFFF', '#000000'],
    '--color-on-error-muted': ['#8F1F09', '#FF9D8A'],

    // Student lively 8-field color surfaces (clean opaque tints, >= 7:1 text contrast)
    '--color-background-blue': ['#E7F4FE', '#12263F'],
    '--color-border-blue': ['#256EF4', '#4C87F6'],
    '--color-icon-blue': ['#0B50D0', '#86AFF9'],
    '--color-text-blue': ['#063A74', '#B1CEFB'],

    '--color-background-pink': ['#FCEBF4', '#381529'],
    '--color-border-pink': ['#D13885', '#F07BB6'],
    '--color-icon-pink': ['#B4236C', '#F8A4CE'],
    '--color-text-pink': ['#701142', '#FBC8E1'],

    '--color-background-yellow': ['#FFF6DA', '#332609'],
    '--color-border-yellow': ['#C78500', '#EAB308'],
    '--color-icon-yellow': ['#996500', '#FACC15'],
    '--color-text-yellow': ['#664300', '#FDE68A'],

    '--color-background-green': ['#EAF6EC', '#122B19'],
    '--color-border-green': ['#228738', '#4ADE80'],
    '--color-icon-green': ['#1A6F2D', '#4ADE80'],
    '--color-text-green': ['#145523', '#BBF7D0'],

    '--color-background-orange': ['#FFF0E5', '#361B0A'],
    '--color-border-orange': ['#D96114', '#FB923C'],
    '--color-icon-orange': ['#B3470A', '#FB923C'],
    '--color-text-orange': ['#6E2C04', '#FED7AA'],

    '--color-background-cyan': ['#E5F6FA', '#0D2A33'],
    '--color-border-cyan': ['#0A86A8', '#38BDF8'],
    '--color-icon-cyan': ['#086C88', '#38BDF8'],
    '--color-text-cyan': ['#05475B', '#BAE6FD'],

    '--color-background-red': ['#FDECEB', '#361412'],
    '--color-border-red': ['#D1362A', '#F87171'],
    '--color-icon-red': ['#B3261E', '#F87171'],
    '--color-text-red': ['#7A1610', '#FECACA'],

    '--color-background-teal': ['#E6F7F5', '#0D2C29'],
    '--color-border-teal': ['#0E8A7D', '#2DD4BF'],
    '--color-icon-teal': ['#0B6E63', '#2DD4BF'],
    '--color-text-teal': ['#074A43', '#99F6E4'],

    // KRDS 44px+ accessible touch target heights
    '--size-element-sm': '44px',
    '--size-element-md': '48px',
    '--size-element-lg': '52px',

    // KRDS restrained corners & shallow card elevation
    '--radius-inner': '0.5rem',
    '--radius-element': '0.5rem',
    '--radius-container': '1rem',
    '--shadow-low': '0 2px 8px rgb(6 58 116 / 6%)',

    // KRDS clear 3px navy keyboard focus ring
    '--focus-outline-width': '3px',
    '--focus-outline-style': 'solid',
    '--focus-outline-color': ['#083891', '#FFDF4D'],
    '--focus-outline-offset': '2px',
  },
  components: {
    'progress-bar-track': {
      base: {
        backgroundColor: '#DCE8FB',
      },
    },
    'overlay-scrim': {
      base: {
        backgroundColor: 'rgba(19, 20, 22, 0.82)',
      },
    },
  },
  adaptations: {
    rules: [
      {
        when: { motion: 'reduce' },
        value: {
          tokens: {
            '--duration-fast-min': '0ms',
            '--duration-fast': '0ms',
            '--duration-fast-max': '0ms',
            '--duration-medium-min': '0ms',
            '--duration-medium': '0ms',
            '--duration-medium-max': '0ms',
            '--duration-slow-min': '0ms',
            '--duration-slow': '0ms',
            '--duration-slow-max': '0ms',
            '--duration-exit': '0ms',
          },
        },
      },
    ],
  },
});

export const appTheme = krdsStudentTheme;
export default krdsStudentTheme;
