/**
 * Design tokens — Personal Life OS Design System v1.0.
 *
 * Semantic names only. Components must never reference a hex value or a raw
 * number directly; that is what keeps one component working in both themes
 * instead of needing a light and a dark variant.
 */

const warm = {
  light: {
    backgroundPrimary: '#F7F4ED',
    backgroundSecondary: '#F0EEE6',
    surfacePrimary: '#FFFFFF',
    surfaceSecondary: '#F3F1EA',
    surfaceElevated: '#FFFFFF',
    textPrimary: '#252820',
    textSecondary: '#66695F',
    textMuted: '#85877D',
    borderPrimary: '#E8E3D9',
    brandPrimary: '#687C53',
    brandSecondary: '#A6B48F',
    brandSubtle: '#E8EBDD',
    success: '#4F805B',
    warning: '#B88443',
    danger: '#C66E61',
    info: '#6687A1',
    /** Text that sits on brandPrimary. */
    onBrand: '#FFFFFF',
    // Hero card: Warm is a flat brandSubtle fill (heroStart === heroEnd).
    heroStart: '#E8EBDD',
    heroEnd: '#E8EBDD',
    onHero: '#252820',
    onHeroSecondary: '#66695F',
    /** Fill behind the active nav icon. Warm has none. */
    navActiveFill: 'transparent',
    /** Icon on the active nav item. */
    onNavActive: '#687C53',
    /** Button and ring on the hero, the hero button's text, and the ring's track. */
    heroAccent: '#687C53',
    onHeroAccent: '#FFFFFF',
    heroTrack: '#F3F1EA',
  },
  dark: {
    backgroundPrimary: '#191B19',
    backgroundSecondary: '#202320',
    surfacePrimary: '#252825',
    surfaceSecondary: '#2C302C',
    surfaceElevated: '#333833',
    textPrimary: '#F2F0E9',
    textSecondary: '#B5B8AE',
    textMuted: '#8B9086',
    borderPrimary: '#383C37',
    brandPrimary: '#A6B88A',
    brandSecondary: '#80956C',
    brandSubtle: '#303A2C',
    success: '#85B88B',
    warning: '#D9AB69',
    danger: '#E18A7E',
    info: '#89AAC3',
    // Dark brand is a light sage, so text on it must be dark to stay legible.
    onBrand: '#191B19',
    heroStart: '#303A2C',
    heroEnd: '#303A2C',
    onHero: '#F2F0E9',
    onHeroSecondary: '#B5B8AE',
    navActiveFill: 'transparent',
    onNavActive: '#A6B88A',
    heroAccent: '#A6B88A',
    onHeroAccent: '#191B19',
    heroTrack: '#2C302C',
  },
} as const;


/**
 * Volt (docs/design/VOLT_THEME.md): near-black, electric lime and violet.
 * In light, main buttons are near-black with lime text; in dark, lime with
 * black text. brandSecondary lime on a light background is for fills and
 * icons only, never text.
 */
const volt = {
  light: {
    backgroundPrimary: '#F2F4EC',
    backgroundSecondary: '#E6E9DD',
    surfacePrimary: '#FFFFFF',
    surfaceSecondary: '#ECEFE3',
    surfaceElevated: '#FFFFFF',
    textPrimary: '#11140F',
    textSecondary: '#4E5447',
    textMuted: '#6B7163',
    borderPrimary: '#D9DDCF',
    brandPrimary: '#11140F',
    brandSecondary: '#C6F432',
    brandSubtle: '#E9F8C2',
    success: '#2F7D32',
    warning: '#9A6400',
    danger: '#C0392B',
    info: '#2659C0',
    onBrand: '#C6F432',
    heroStart: '#11140F',
    heroEnd: '#26301A',
    onHero: '#F4FFE0',
    onHeroSecondary: '#C6F432',
    navActiveFill: '#C6F432',
    onNavActive: '#11140F',
    heroAccent: '#C6F432',
    onHeroAccent: '#11140F',
    heroTrack: '#26301A',
  },
  dark: {
    backgroundPrimary: '#0B0D0A',
    backgroundSecondary: '#050605',
    surfacePrimary: '#151913',
    surfaceSecondary: '#1E241B',
    surfaceElevated: '#232A20',
    textPrimary: '#F2F7EA',
    textSecondary: '#A9B39E',
    textMuted: '#7E8875',
    borderPrimary: '#273022',
    brandPrimary: '#C6F432',
    brandSecondary: '#8B7CFF',
    brandSubtle: '#1F2A12',
    success: '#7DDB6A',
    warning: '#FFC24B',
    danger: '#FF7A6B',
    info: '#7EB2FF',
    onBrand: '#0B0D0A',
    heroStart: '#C6F432',
    heroEnd: '#7FE07A',
    onHero: '#0B0D0A',
    onHeroSecondary: '#26301A',
    navActiveFill: '#8B7CFF',
    onNavActive: '#0B0D0A',
    heroAccent: '#0B0D0A',
    onHeroAccent: '#C6F432',
    heroTrack: '#9BC72A',
  },
} as const;

/**
 * Signal (docs/design/SIGNAL_THEME.md): black, white and signal orange. Flat:
 * no card shadows, a flat hero. In light, main buttons are black with
 * off-white text and orange is the accent; in dark, buttons are orange with
 * black text. Orange on a light background is 2.7–3.2:1, so it is for fills,
 * icons, rings and the nav pill, never text.
 */
const signal = {
  light: {
    backgroundPrimary: '#EFEFEA',
    backgroundSecondary: '#E2E2DC',
    surfacePrimary: '#FAFAF7',
    surfaceSecondary: '#E8E8E2',
    surfaceElevated: '#FFFFFF',
    textPrimary: '#0F0F0F',
    textSecondary: '#4A4A46',
    textMuted: '#6A6A66',
    borderPrimary: '#D2D2CB',
    brandPrimary: '#0F0F0F',
    brandSecondary: '#FF4F12',
    brandSubtle: '#FFE3D6',
    success: '#1E7A3A',
    warning: '#8E5200',
    danger: '#C7300B',
    info: '#1F5FBF',
    onBrand: '#FAFAF7',
    heroStart: '#0F0F0F',
    heroEnd: '#0F0F0F',
    onHero: '#FAFAF7',
    onHeroSecondary: '#FF7A45',
    navActiveFill: '#FF4F12',
    onNavActive: '#0F0F0F',
    // Not in the spec's table: the hero's button and ring are orange on the
    // black hero, the ring's track a dark grey.
    heroAccent: '#FF4F12',
    onHeroAccent: '#0F0F0F',
    heroTrack: '#2A2A2A',
  },
  dark: {
    backgroundPrimary: '#0A0A0A',
    backgroundSecondary: '#000000',
    surfacePrimary: '#141414',
    surfaceSecondary: '#1E1E1E',
    surfaceElevated: '#262626',
    textPrimary: '#F2F2EE',
    textSecondary: '#A8A8A2',
    textMuted: '#7A7A75',
    borderPrimary: '#2A2A2A',
    brandPrimary: '#FF4F12',
    brandSecondary: '#FF4F12',
    brandSubtle: '#2A140C',
    success: '#57D27C',
    warning: '#FFB547',
    danger: '#FF6A3D',
    info: '#7DA8FF',
    onBrand: '#0A0A0A',
    heroStart: '#FF4F12',
    heroEnd: '#FF4F12',
    onHero: '#0A0A0A',
    onHeroSecondary: '#2A0E02',
    navActiveFill: '#FF4F12',
    onNavActive: '#0A0A0A',
    // Not in the spec's table: black button and ring on the orange hero,
    // a deeper orange track.
    heroAccent: '#0A0A0A',
    onHeroAccent: '#FF4F12',
    heroTrack: '#C23B0B',
  },
} as const;

export type ThemeStyle = 'warm' | 'volt' | 'signal';

export const palettes = { warm, volt, signal } as const;

/** The original palette, kept so existing imports keep working. */
export const palette = palettes.warm;

export type ColorScheme = 'light' | 'dark';
export type ColorToken = keyof (typeof warm)['light'];
// Widened to string: the two palettes share keys but not literal values, so a
// literal-typed alias makes one palette unassignable to the other.
export type Colors = Record<ColorToken, string>;

/** 8px rhythm with 4px fine adjustments. */
export const space = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

export const radius = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  pill: 999,
} as const;

/**
 * The spec calls for weight 650. React Native accepts only discrete weights and
 * resolves them to a loaded font file, so 650 maps to the 600 SemiBold cut.
 * Recorded as a deviation rather than silently rounded.
 */
export const fontFamily = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

/**
 * Heading cut per style (docs/design/VOLT_THEME.md §6). Body text is Inter in
 * every style; Volt's headings (display, pageHeading, sectionHeading,
 * cardHeading, metric) are Space Grotesk. Reached through the theme's `fonts`.
 */
export const headingFonts = {
  warm: { heading: fontFamily.semibold },
  volt: { heading: 'SpaceGrotesk_600SemiBold' },
  // Signal (docs/design/SIGNAL_THEME.md): numbers and caps eyebrows in Space Mono.
  // Space Mono runs ~11% wider than Inter, so its metric is 24px, not 28:
  // at 28, ₹1,24,057 overflowed a two-up tile on a 375px web screen.
  signal: {
    heading: 'InterTight_700Bold',
    numeric: 'SpaceMono_400Regular',
    metric: { fontSize: 24, lineHeight: 30 },
  },
} as const;
/**
 * `numeric`, where set, is used for metrics, tabular figures and caps eyebrows;
 * `metric` resizes the metric variant to suit that font.
 */
export type HeadingFonts = {
  heading: string;
  numeric?: string;
  metric?: { fontSize: number; lineHeight: number };
};

export const typography = {
  display: { fontSize: 32, lineHeight: 40, fontFamily: fontFamily.semibold },
  pageHeading: { fontSize: 26, lineHeight: 32, fontFamily: fontFamily.semibold },
  sectionHeading: { fontSize: 20, lineHeight: 26, fontFamily: fontFamily.semibold },
  cardHeading: { fontSize: 16, lineHeight: 22, fontFamily: fontFamily.semibold },
  body: { fontSize: 14, lineHeight: 20, fontFamily: fontFamily.regular },
  secondary: { fontSize: 13, lineHeight: 18, fontFamily: fontFamily.regular },
  caption: { fontSize: 12, lineHeight: 16, fontFamily: fontFamily.regular },
  metric: { fontSize: 28, lineHeight: 34, fontFamily: fontFamily.semibold },
} as const;

export type TypographyVariant = keyof typeof typography;

/**
 * Money and metrics must use tabular figures, so columns of numbers align and
 * do not jitter as values change.
 */
export const tabularNumbers = { fontVariant: ['tabular-nums'] } as const;

export const breakpoint = {
  smallMobile: 320,
  mobile: 375,
  tablet: 768,
  desktop: 1024,
  large: 1440,
} as const;

/** Width at or above which the sidebar replaces bottom navigation. */
export const SIDEBAR_BREAKPOINT = breakpoint.desktop;
export const SIDEBAR_WIDTH = 240;
export const SIDEBAR_WIDTH_COLLAPSED = 72;
export const CONTENT_MAX_WIDTH = 1200;

export const duration = {
  hover: 140,
  standard: 200,
  overlay: 220,
  progress: 420,
} as const;

/** Minimum comfortable touch target (WCAG 2.2 AA / spec §5). */
export const MIN_TOUCH_TARGET = 44;

export const elevation = {
  /** Volt light's card shadow: the same shape, its own ink. */
  cardVolt: {
    shadowColor: '#11140F',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
  },
  /** Light theme only: dark relies on surface contrast and borders instead. */
  card: {
    shadowColor: '#2A2A20',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
  },
  overlay: {
    shadowColor: '#2A2A20',
    shadowOpacity: 0.1,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
  },
} as const;

/** Card shadow per style in light mode. Signal is flat: borders do the work. */
export const cardShadowFor = {
  warm: elevation.card,
  volt: elevation.cardVolt,
  signal: null,
} as const;
