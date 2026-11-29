import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useColors } from "@/design/theme";
import { fontFamily, radius, space } from "@/design/tokens";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function shift(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y!, m! - 1, d! + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** A real calendar date in YYYY-MM-DD, not after `max`. */
export function isValidDate(iso: string, max?: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y!, m! - 1, d!);
  if (
    date.getFullYear() !== y ||
    date.getMonth() !== m! - 1 ||
    date.getDate() !== d
  )
    return false;
  return max === undefined || iso <= max;
}

/**
 * Pick a day: one tap for today and the past week, or type any earlier
 * date. Defaults are the caller's (usually today). Future days are refused:
 * a log is of something that happened.
 */
export function DateField({
  label = "Date",
  value,
  onChange,
  today,
}: {
  label?: string;
  value: string;
  onChange: (iso: string) => void;
  today: string;
}) {
  const colors = useColors();
  const [typing, setTyping] = useState(false);
  const days = Array.from({ length: 7 }, (_, i) => shift(today, -i));
  const name = (iso: string, i: number) => {
    if (i === 0) return "Today";
    if (i === 1) return "Yesterday";
    const [y, m, d] = iso.split("-").map(Number);
    return `${WEEKDAYS[new Date(y!, m! - 1, d!).getDay()]} ${d}`;
  };
  const invalid = value.length > 0 && !isValidDate(value, today);

  return (
    <View style={styles.wrap}>
      <Text variant="caption" color="textSecondary" style={styles.label}>
        {label}
      </Text>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {days.map((iso, i) => {
          const on = iso === value;
          return (
            <Pressable
              key={iso}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              accessibilityLabel={`${name(iso, i)}, ${iso}`}
              onPress={() => {
                setTyping(false);
                onChange(iso);
              }}
              style={[
                styles.chip,
                {
                  backgroundColor: on
                    ? colors.brandPrimary
                    : colors.surfaceSecondary,
                },
              ]}
            >
              <Text
                variant="caption"
                color={on ? "onBrand" : "textPrimary"}
                style={styles.chipText}
              >
                {name(iso, i)}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          onPress={() => setTyping((t) => !t)}
          style={[
            styles.chip,
            {
              backgroundColor: !days.includes(value)
                ? colors.brandPrimary
                : colors.surfaceSecondary,
            },
          ]}
        >
          <Text
            variant="caption"
            color={!days.includes(value) ? "onBrand" : "textPrimary"}
            style={styles.chipText}
          >
            {!days.includes(value) && isValidDate(value) ? value : "Earlier…"}
          </Text>
        </Pressable>
      </View>
      {typing ? (
        <Input
          label="Any earlier date"
          placeholder="YYYY-MM-DD"
          value={value}
          onChangeText={onChange}
          autoCapitalize="none"
          numeric
          error={invalid ? "Use a past date as YYYY-MM-DD." : null}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[2] },
  label: { fontFamily: fontFamily.semibold },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  chip: {
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: space[3],
    minHeight: 32,
    justifyContent: "center",
  },
  chipText: { fontFamily: fontFamily.semibold },
});
