import { ScrollView, StyleSheet, View, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/Text';
import { useLayout, useTheme } from '@/design/theme';
import { CONTENT_MAX_WIDTH, space } from '@/design/tokens';

export interface ScreenProps extends ViewProps {
  /** Small uppercase line above the title — the mockup's date label. */
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  scroll?: boolean;
  /** The page's one call to action, right of the title (Direction B). */
  action?: React.ReactNode;
}

/**
 * Page frame: themed canvas, responsive padding, and a constrained content
 * column so text does not stretch across a wide desktop window.
 */
export function Screen({ eyebrow, title, subtitle, scroll = true, action, children, style, ...rest }: ScreenProps) {
  const { colors, fonts } = useTheme();
  const { isMobile, isWide } = useLayout();
  const insets = useSafeAreaInsets();

  const padding = isMobile ? space[4] : isWide ? space[8] : space[6];

  const body = (
    <View style={[styles.column, { maxWidth: CONTENT_MAX_WIDTH, padding }, style]} {...rest}>
      {title ? (
        <View style={styles.headerRow}>
        <View style={styles.header}>
          {eyebrow ? (
            <Text
              variant="caption"
              color="textSecondary"
              style={[styles.eyebrow, fonts.numeric ? { fontFamily: fonts.numeric } : null]}>
              {eyebrow}
            </Text>
          ) : null}
          <Text variant={isMobile ? 'pageHeading' : 'display'} style={styles.title}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="secondary" color="textSecondary" style={styles.subtitle}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {action ? <View style={styles.action}>{action}</View> : null}
        </View>
      ) : null}
      {children}
    </View>
  );

  if (!scroll) {
    return (
      <View style={[styles.root, { backgroundColor: colors.backgroundPrimary }]}>{body}</View>
    );
  }

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.backgroundPrimary }]}
      contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + space[8] }]}>
      {body}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: { alignItems: 'center' },
  column: { width: '100%', gap: space[5] },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: space[3] },
  header: { gap: space[1], flexShrink: 1, minWidth: 0 },
  action: { paddingBottom: space[1] },
  eyebrow: { fontSize: 11, letterSpacing: 0.2 },
  title: { letterSpacing: -0.9 },
  subtitle: { maxWidth: 560 },
});
