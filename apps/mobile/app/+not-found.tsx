import { Link, Stack } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Screen, Text } from '@/components/ui';
import { space } from '@/design/tokens';

/** Any unknown route. Themed through tokens like every other screen. */
export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Not found' }} />
      <Screen title="This page doesn't exist.">
        <Link href="/" style={styles.link}>
          <Text variant="body" color="brandPrimary">
            Go to Home →
          </Text>
        </Link>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  link: { paddingVertical: space[3] },
});
