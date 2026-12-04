/**
 * Design tokens, taken from workiz.com: near-black navy, the Workiz yellow (#FFD400), a vivid blue (#285FE6)
 * for links/info, slate neutrals and soft rounded cards. The font is Google Sans Flex, the one the Workiz site uses.
 */
export const FONT = 'GoogleSansFlex';

export const colors = {
  bg: '#F3F4F7',
  card: '#FFFFFF',
  ink: '#0B1224',
  inkSoft: '#1B2640',
  muted: '#64748B',
  mutedOnDark: '#94A3B8',
  line: '#E2E8F0',

  accent: '#FFD400', // Workiz yellow: primary buttons, active states, ring
  accentSoft: '#FFF3B8',
  blue: '#285FE6',
  blueSoft: '#E7EEFD',

  success: '#16A34A',
  successSoft: '#DCFCE7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  warn: '#B45309',
  warnSoft: '#FEF3C7',
  white: '#FFFFFF',
};

export const radius = { sm: 10, md: 14, lg: 20, xl: 26, pill: 999 };
export const space = (n: number) => n * 4;

export const shadow = {
  shadowColor: '#0B1224',
  shadowOpacity: 0.07,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 3,
} as const;

/** Daily collection goal shown as a progress ring on Home. */
export const DAILY_GOAL_CENTS = 100_000;
