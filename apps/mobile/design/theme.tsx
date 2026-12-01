import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Platform, useColorScheme as useSystemColorScheme, useWindowDimensions, type ViewStyle } from 'react-native';

import {
  SIDEBAR_BREAKPOINT,
  breakpoint,
  cardShadowFor,
  headingFonts,
  palettes,
  type HeadingFonts,
  type ColorScheme,
  type Colors,
  type ThemeStyle,
} from './tokens';

export type ThemeMode = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'life-os.theme-mode';
const STYLE_KEY = 'life-os.theme-style';

export type { ThemeStyle };

interface ThemeValue {
  /** What the user chose. */
  mode: ThemeMode;
  /** What that resolves to right now. */
  scheme: ColorScheme;
  colors: Colors;
  setMode: (mode: ThemeMode) => void;
  /** Which palette: 'warm' (default), 'volt' or 'signal'. Components read tokens, never this. */
  style: ThemeStyle;
  setStyle: (style: ThemeStyle) => void;
  /** Card shadow for this look, or null where cards rely on borders (dark, Android). */
  cardShadow: ViewStyle | null;
  /** Heading font for this style, and Signal's numeric font; body text is always Inter. */
  fonts: HeadingFonts;
}

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useSystemColorScheme() ?? 'light';
  const [mode, setModeState] = useState<ThemeMode>('system');
  const [style, setStyleState] = useState<ThemeStyle>('warm');

  // Restore the saved preference. Until it loads, 'system' is the correct
  // assumption rather than a guess, so there is no wrong-theme flash for
  // anyone who has not overridden it.
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (active && (stored === 'light' || stored === 'dark' || stored === 'system')) {
          setModeState(stored);
        }
      })
      .catch(() => {
        // A theme preference is not worth failing over.
      });
    // Same rules as mode; an unknown stored value means Warm.
    void AsyncStorage.getItem(STYLE_KEY)
      .then((stored) => {
        if (active && (stored === 'volt' || stored === 'signal')) setStyleState(stored);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    // Applied immediately; persistence is a side effect, so a storage failure
    // cannot stop the theme from switching.
    setModeState(next);
    void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  }, []);

  const setStyle = useCallback((next: ThemeStyle) => {
    setStyleState(next);
    void AsyncStorage.setItem(STYLE_KEY, next).catch(() => {});
  }, []);

  // In system mode this tracks the OS live — useSystemColorScheme re-renders
  // on change, so no reload is involved.
  const scheme: ColorScheme = mode === 'system' ? system : mode;

  // Light themes get a soft card shadow; dark relies on surfaces and borders.
  // Android draws elevation shadows harshly, so it keeps borders only.
  const cardShadow: ViewStyle | null =
    scheme === 'light' && Platform.OS !== 'android' ? cardShadowFor[style] : null;

  const value = useMemo<ThemeValue>(
    () => ({ mode, scheme, colors: palettes[style][scheme], setMode, style, setStyle, cardShadow, fonts: headingFonts[style] }),
    [mode, scheme, setMode, style, setStyle, cardShadow],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) {
    throw new Error('useTheme must be used inside <ThemeProvider>');
  }
  return value;
}

/** Shorthand for the common case. */
export function useColors(): Colors {
  return useTheme().colors;
}

export interface Layout {
  width: number;
  /** Desktop sidebar instead of bottom navigation. */
  isWide: boolean;
  isTablet: boolean;
  isMobile: boolean;
}

export function useLayout(): Layout {
  const { width } = useWindowDimensions();
  return {
    width,
    isWide: width >= SIDEBAR_BREAKPOINT,
    isTablet: width >= breakpoint.tablet && width < SIDEBAR_BREAKPOINT,
    isMobile: width < breakpoint.tablet,
  };
}
