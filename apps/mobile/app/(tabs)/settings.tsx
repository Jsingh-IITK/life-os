import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Badge, Button, Card, Screen, Text } from '@/components/ui';
import { useTheme, type ThemeMode, type ThemeStyle } from '@/design/theme';
import { MIN_TOUCH_TARGET, palettes, radius, space } from '@/design/tokens';
import { useRouter } from 'expo-router';

import { useSession } from '@/lib/auth/session';
import { supabase } from '@/lib/supabase';

const MODES: { value: ThemeMode; label: string; hint: string }[] = [
  { value: 'system', label: 'System', hint: 'Follow your device' },
  { value: 'light', label: 'Light', hint: 'Always light' },
  { value: 'dark', label: 'Dark', hint: 'Always dark' },
];

const STYLES: { value: ThemeStyle; label: string; hint: string }[] = [
  { value: 'warm', label: 'Warm', hint: 'Sage and ivory' },
  { value: 'volt', label: 'Volt', hint: 'Black, lime and violet' },
  { value: 'signal', label: 'Signal', hint: 'Black, white and signal orange' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const { session } = useSession();
  // The switcher is the one place that reads the chosen style; every other
  // component gets its look from tokens.
  const { mode, scheme, setMode, colors, style, setStyle } = useTheme();

  return (
    <Screen title="Settings" subtitle="Account, appearance and preferences.">
      <Card style={styles.section}>
        <Text variant="cardHeading">Appearance</Text>
        <Text variant="secondary" color="textSecondary">
          Applies immediately and is remembered on this device.
        </Text>

        <Text variant="secondary" style={styles.rowLabel}>
          Style
        </Text>
        <View style={styles.modes} accessibilityRole="radiogroup">
          {STYLES.map((option) => {
            const selected = style === option.value;
            const p = palettes[option.value][scheme];
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                aria-checked={selected}
                accessibilityLabel={`${option.label} style${selected ? ', selected' : ''}`}
                onPress={() => setStyle(option.value)}
                style={[
                  styles.styleCard,
                  {
                    borderColor: selected ? colors.brandPrimary : colors.borderPrimary,
                    borderWidth: selected ? 2 : 1,
                    backgroundColor: colors.surfacePrimary,
                  },
                ]}>
                {/* Background, surface, brand, accent of that style in the current mode. */}
                <View style={[styles.swatches, { borderColor: colors.borderPrimary }]}>
                  {[p.backgroundPrimary, p.surfacePrimary, p.brandPrimary, p.brandSecondary].map((c, i) => (
                    <View key={i} style={[styles.swatch, { backgroundColor: c }]} />
                  ))}
                </View>
                <Text variant="cardHeading">{option.label}</Text>
                <Text variant="caption" color="textSecondary">
                  {selected ? '✓ Selected' : option.hint}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text variant="secondary" style={styles.rowLabel}>
          Mode
        </Text>
        <View style={styles.modes} accessibilityRole="radiogroup">
          {MODES.map((option) => {
            const selected = mode === option.value;
            return (
              <View
                key={option.value}
                style={[
                  styles.mode,
                  {
                    borderColor: selected ? colors.brandPrimary : colors.borderPrimary,
                    backgroundColor: selected ? colors.brandSubtle : 'transparent',
                    // Two-pixel border on the selected option, so selection is
                    // not signalled by colour alone.
                    borderWidth: selected ? 2 : 1,
                  },
                ]}>
                <Button
                  label={option.label}
                  variant="ghost"
                  size="small"
                  onPress={() => setMode(option.value)}
                  accessibilityLabel={`${option.label} theme${selected ? ', selected' : ''}`}
                />
                <Text variant="caption" color="textMuted">
                  {option.hint}
                </Text>
              </View>
            );
          })}
        </View>

        <Text variant="caption" color="textMuted">
          Currently showing the {scheme} theme.
        </Text>
      </Card>

      <Card style={styles.section}>
        <Text variant="cardHeading">Account</Text>
        <Text variant="body" color="textSecondary">
          {session?.user.email ?? 'Not signed in'}
        </Text>
        <View style={styles.badges}>
          <Badge label="Finance" tone="brand" />
          <Badge label="Fitness" tone="brand" />
          <Badge label="Routines — coming soon" />
          <Badge label="Journal — coming soon" />
        </View>
        <Button
          label="Sign out"
          variant="destructive"
          size="medium"
          onPress={() => void supabase.auth.signOut()}
          style={styles.signOut}
        />
      </Card>

      <Card style={styles.section}>
        <Text variant="cardHeading">Accounts & categories</Text>
        <Text variant="secondary" color="textSecondary">
          Add, rename or archive your accounts, cards and spending categories,
          and set opening balances.
        </Text>
        <Button
          label="Manage"
          variant="secondary"
          size="small"
          onPress={() => router.push('/accounts')}
          style={styles.signOut}
        />
      </Card>

      <Card style={styles.section}>
        <Text variant="cardHeading">Preferences</Text>
        <Text variant="secondary" color="textSecondary">
          Currency and timezone are stored against your account. Editing them
          from here arrives next.
        </Text>
      </Card>
      {/* Which build and which update this is: the quickest way to tell whether
          an over-the-air update has arrived. */}
      <Text variant="caption" color="textMuted" style={styles.version}>
        {versionLine()}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  version: { textAlign: 'center', paddingVertical: 8 },
  section: { gap: space[3] },
  modes: { flexDirection: 'row', gap: space[3], flexWrap: 'wrap' },
  mode: {
    borderRadius: radius.md,
    paddingHorizontal: space[2],
    paddingVertical: space[2],
    alignItems: 'center',
    gap: space[1],
    minWidth: 110,
  },
  rowLabel: { fontWeight: '600' },
  styleCard: {
    borderRadius: radius.md,
    padding: space[3],
    gap: space[1],
    minWidth: 150,
    minHeight: MIN_TOUCH_TARGET,
  },
  swatches: { flexDirection: 'row', height: 24, borderRadius: radius.sm, overflow: 'hidden', borderWidth: 1, marginBottom: space[1] },
  swatch: { flex: 1 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  signOut: { alignSelf: 'flex-start' },
});

function versionLine(): string {
  const env = (Constants.expoConfig?.extra as { appEnv?: string } | undefined)?.appEnv ?? 'development';
  const version = Constants.expoConfig?.version ?? '';
  if (Platform.OS === 'web' || !Updates.isEnabled) return `Life OS ${version} · ${env} · ${Platform.OS}`;
  const update = Updates.isEmbeddedLaunch ? 'built-in' : `update ${Updates.updateId?.slice(0, 8)}`;
  return `Life OS ${version} · ${env} · ${Updates.channel ?? 'no channel'} · ${update}`;
}
