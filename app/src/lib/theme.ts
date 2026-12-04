/** Design tokens. Workiz-inspired: deep navy ink, vivid blue primary, soft rounded cards. */
export const colors = {
  bg: '#F4F6FB',
  card: '#FFFFFF',
  ink: '#0F1B3D',
  muted: '#6B7690',
  line: '#E5E9F2',
  primary: '#2F6BFF',
  primaryDark: '#1D4FD8',
  primarySoft: '#E8EFFF',
  success: '#12A05C',
  successSoft: '#E3F6EC',
  danger: '#E5484D',
  dangerSoft: '#FDECEC',
  warn: '#F59E0B',
  warnSoft: '#FEF3DC',
  white: '#FFFFFF',
};

export const radius = { sm: 10, md: 14, lg: 20, pill: 999 };
export const space = (n: number) => n * 4;

export const shadow = {
  shadowColor: '#0F1B3D',
  shadowOpacity: 0.07,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 3,
} as const;

/** Daily collection goal shown as a progress ring on Home. */
export const DAILY_GOAL_CENTS = 100_000;
