export interface CategoryColorSpec {
  name: string;
  light: {
    primary: string;
    fill: string;
    stroke: string;
    hullFill: string;
    hullStroke: string;
    text: string;
    softBg: string;
  };
  dark: {
    primary: string;
    fill: string;
    stroke: string;
    hullFill: string;
    hullStroke: string;
    text: string;
    softBg: string;
  };
}

/**
 * Scientifically calibrated 8-hue semantic cartography palette.
 * High perceptual separation across clusters in both light and dark themes.
 */
export const CATEGORY_PALETTE: CategoryColorSpec[] = [
  {
    name: 'Cobalt',
    light: {
      primary: '#2563EB',
      fill: '#2563EB',
      stroke: '#1D4ED8',
      hullFill: 'rgba(37, 99, 235, 0.065)',
      hullStroke: 'rgba(37, 99, 235, 0.28)',
      text: '#1E40AF',
      softBg: 'rgba(37, 99, 235, 0.10)',
    },
    dark: {
      primary: '#38BDF8',
      fill: '#38BDF8',
      stroke: '#7DD3FC',
      hullFill: 'rgba(56, 189, 248, 0.08)',
      hullStroke: 'rgba(56, 189, 248, 0.30)',
      text: '#7DD3FC',
      softBg: 'rgba(56, 189, 248, 0.14)',
    },
  },
  {
    name: 'Emerald',
    light: {
      primary: '#059669',
      fill: '#059669',
      stroke: '#047857',
      hullFill: 'rgba(5, 150, 105, 0.065)',
      hullStroke: 'rgba(5, 150, 105, 0.28)',
      text: '#065F46',
      softBg: 'rgba(5, 150, 105, 0.10)',
    },
    dark: {
      primary: '#34D399',
      fill: '#34D399',
      stroke: '#6EE7B7',
      hullFill: 'rgba(52, 211, 153, 0.08)',
      hullStroke: 'rgba(52, 211, 153, 0.30)',
      text: '#6EE7B7',
      softBg: 'rgba(52, 211, 153, 0.14)',
    },
  },
  {
    name: 'Amber',
    light: {
      primary: '#D97706',
      fill: '#D97706',
      stroke: '#B45309',
      hullFill: 'rgba(217, 119, 6, 0.065)',
      hullStroke: 'rgba(217, 119, 6, 0.28)',
      text: '#92400E',
      softBg: 'rgba(217, 119, 6, 0.10)',
    },
    dark: {
      primary: '#FBBF24',
      fill: '#FBBF24',
      stroke: '#FDE68A',
      hullFill: 'rgba(251, 191, 36, 0.08)',
      hullStroke: 'rgba(251, 191, 36, 0.30)',
      text: '#FCD34D',
      softBg: 'rgba(251, 191, 36, 0.14)',
    },
  },
  {
    name: 'Rose',
    light: {
      primary: '#E11D48',
      fill: '#E11D48',
      stroke: '#BE123C',
      hullFill: 'rgba(225, 29, 72, 0.06)',
      hullStroke: 'rgba(225, 29, 72, 0.28)',
      text: '#9F1239',
      softBg: 'rgba(225, 29, 72, 0.10)',
    },
    dark: {
      primary: '#FB7185',
      fill: '#FB7185',
      stroke: '#FDA4AF',
      hullFill: 'rgba(251, 113, 133, 0.08)',
      hullStroke: 'rgba(251, 113, 133, 0.30)',
      text: '#FDA4AF',
      softBg: 'rgba(251, 113, 133, 0.14)',
    },
  },
  {
    name: 'Violet',
    light: {
      primary: '#7C3AED',
      fill: '#7C3AED',
      stroke: '#6D28D9',
      hullFill: 'rgba(124, 58, 237, 0.065)',
      hullStroke: 'rgba(124, 58, 237, 0.28)',
      text: '#5B21B6',
      softBg: 'rgba(124, 58, 237, 0.10)',
    },
    dark: {
      primary: '#A78BFA',
      fill: '#A78BFA',
      stroke: '#C4B5FD',
      hullFill: 'rgba(167, 139, 250, 0.08)',
      hullStroke: 'rgba(167, 139, 250, 0.30)',
      text: '#C4B5FD',
      softBg: 'rgba(167, 139, 250, 0.14)',
    },
  },
  {
    name: 'Teal',
    light: {
      primary: '#0891B2',
      fill: '#0891B2',
      stroke: '#0E7490',
      hullFill: 'rgba(8, 145, 178, 0.065)',
      hullStroke: 'rgba(8, 145, 178, 0.28)',
      text: '#155E75',
      softBg: 'rgba(8, 145, 178, 0.10)',
    },
    dark: {
      primary: '#2DD4BF',
      fill: '#2DD4BF',
      stroke: '#5EEAD4',
      hullFill: 'rgba(45, 212, 191, 0.08)',
      hullStroke: 'rgba(45, 212, 191, 0.30)',
      text: '#5EEAD4',
      softBg: 'rgba(45, 212, 191, 0.14)',
    },
  },
  {
    name: 'Coral',
    light: {
      primary: '#EA580C',
      fill: '#EA580C',
      stroke: '#C2410C',
      hullFill: 'rgba(234, 88, 12, 0.065)',
      hullStroke: 'rgba(234, 88, 12, 0.28)',
      text: '#9A3412',
      softBg: 'rgba(234, 88, 12, 0.10)',
    },
    dark: {
      primary: '#FB923C',
      fill: '#FB923C',
      stroke: '#FDBA74',
      hullFill: 'rgba(251, 146, 60, 0.08)',
      hullStroke: 'rgba(251, 146, 60, 0.30)',
      text: '#FDBA74',
      softBg: 'rgba(251, 146, 60, 0.14)',
    },
  },
  {
    name: 'Indigo',
    light: {
      primary: '#4F46E5',
      fill: '#4F46E5',
      stroke: '#4338CA',
      hullFill: 'rgba(79, 70, 229, 0.065)',
      hullStroke: 'rgba(79, 70, 229, 0.28)',
      text: '#3730A3',
      softBg: 'rgba(79, 70, 229, 0.10)',
    },
    dark: {
      primary: '#818CF8',
      fill: '#818CF8',
      stroke: '#A5B4FC',
      hullFill: 'rgba(129, 140, 248, 0.08)',
      hullStroke: 'rgba(129, 140, 248, 0.30)',
      text: '#A5B4FC',
      softBg: 'rgba(129, 140, 248, 0.14)',
    },
  },
];

export function getCategoryColor(colorIndex: number, isDark: boolean) {
  const spec = CATEGORY_PALETTE[Math.abs(colorIndex) % CATEGORY_PALETTE.length];
  return isDark ? spec.dark : spec.light;
}
