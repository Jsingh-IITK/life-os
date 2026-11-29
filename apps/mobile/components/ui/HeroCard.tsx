import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useColors, useLayout } from '@/design/theme';
import { radius, space, typography } from '@/design/tokens';

export interface HeroCardProps {
  /** Small caps line above the title, e.g. "TODAY · TUE". */
  eyebrow?: string;
  title: string;
  body?: string;
  /** Right-hand slot: a Ring, a stat, or a focus chip. Stacks under the text below 768px. */
  aside?: React.ReactNode;
  /** Under the body: usually the page's one pill call to action. */
  children?: React.ReactNode;
}

/**
 * Direction B "Warm Cards" hero (docs/design/DIRECTION_B.md, Step 2): the one
 * card each module page opens with. brandSubtle, radius.xl, no border; a
 * short line, one key figure, one action.
 */
export function HeroCard({ eyebrow, title, body, aside, children }: HeroCardProps) {
  const colors = useColors();
  const { isMobile } = useLayout();

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.brandSubtle },
        isMobile ? styles.cardMobile : styles.cardDesktop,
      ]}>
      <View style={styles.main}>
        {eyebrow ? (
          <Text variant="caption" color="textSecondary" style={styles.eyebrow}>
            {eyebrow}
          </Text>
        ) : null}
        <Text style={isMobile ? styles.titleMobile : styles.titleDesktop}>{title}</Text>
        {body ? (
          <Text variant="body" color="textSecondary" style={styles.body}>
            {body}
          </Text>
        ) : null}
        {children ? <View style={styles.actions}>{children}</View> : null}
      </View>
      {aside ? <View style={isMobile ? styles.asideMobile : styles.aside}>{aside}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, gap: space[5] },
  cardDesktop: {
    paddingVertical: 28,
    paddingHorizontal: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardMobile: { padding: space[5], flexDirection: 'column' },
  main: { gap: space[2], flexShrink: 1, minWidth: 0 },
  eyebrow: { fontFamily: typography.cardHeading.fontFamily, letterSpacing: 0.8, textTransform: 'uppercase' },
  titleDesktop: { ...typography.display, letterSpacing: -0.8 },
  titleMobile: { fontSize: 24, lineHeight: 30, fontFamily: typography.display.fontFamily, letterSpacing: -0.5 },
  body: { lineHeight: 21, maxWidth: 520 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[2] },
  aside: { alignItems: 'flex-end' },
  asideMobile: { alignItems: 'flex-start' },
});
