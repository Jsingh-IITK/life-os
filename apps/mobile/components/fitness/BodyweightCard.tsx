import { Measures, Progress } from "@life-os/fitness-core";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { LineChart } from "@/components/charts";
import {
  Button,
  Card,
  DateField,
  Input,
  isValidDate,
  SectionHead,
  Text,
} from "@/components/ui";
import { useColors } from "@/design/theme";
import { radius, space } from "@/design/tokens";
import { kg, shortDay } from "@/lib/fitness-format";
import {
  localDateISO,
  useBodyweight,
  useLogBodyweight,
} from "@/lib/queries/fitness";

const WEEKS = 12;

/**
 * Bodyweight, weighed once a week on Monday. When this week's weigh-in is
 * due the card asks for it first; the line shows one reading per week, and a
 * week with no reading is left out rather than guessed.
 */
export function BodyweightCard() {
  const colors = useColors();
  const today = localDateISO();
  const readings = useBodyweight(WEEKS);
  const log = useLogBodyweight();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [date, setDate] = useState(today);

  const data = readings.data ?? [];
  const weekly = Progress.weeklyBodyweight(data, today, WEEKS).filter(
    (w) => w.weight !== null,
  );
  const due = readings.isSuccess && Progress.weighInDue(data, today);
  const latest = weekly[weekly.length - 1];
  const first = weekly[0];

  let weight: number | null = null;
  try {
    weight = text.trim() ? Measures.fromKilograms(text.trim()) : null;
  } catch {
    weight = null;
  }
  const valid =
    weight !== null &&
    weight >= 20_000 &&
    weight <= 400_000 &&
    isValidDate(date, today);
  const asking = due || open;

  const delta =
    latest && first && latest !== first ? latest.weight! - first.weight! : null;

  return (
    <Card style={styles.panel}>
      <SectionHead
        title="Bodyweight"
        trailing={
          !asking ? (
            <Button
              label="＋ Log weight"
              variant="ghost"
              size="small"
              onPress={() => setOpen(true)}
            />
          ) : undefined
        }
      />

      {asking ? (
        <View style={[styles.ask, { backgroundColor: colors.brandSubtle }]}>
          <Text variant="secondary" style={styles.strong}>
            {due
              ? "Weekly weigh-in: what do you weigh this week?"
              : "Log a weight"}
          </Text>
          <View style={styles.field}>
            <Input
              label="kg"
              numeric
              value={text}
              onChangeText={setText}
              placeholder="e.g. 78.4"
            />
          </View>
          <DateField
            label="Weighed on"
            value={date}
            onChange={setDate}
            today={today}
          />
          <View style={styles.row}>
            <Button
              pill
              label="Save weight"
              disabled={!valid}
              loading={log.isPending}
              onPress={() =>
                log.mutate(
                  { date, weight: Measures.grams(weight!) },
                  {
                    onSuccess: () => {
                      setText("");
                      setOpen(false);
                      setDate(today);
                    },
                  },
                )
              }
            />
            {open ? (
              <Button
                label="Cancel"
                variant="ghost"
                size="small"
                onPress={() => setOpen(false)}
              />
            ) : null}
          </View>
          {text.trim() && !valid ? (
            <Text variant="caption" color="danger">
              Enter a weight between 20 and 400 kg.
            </Text>
          ) : null}
          {log.isError ? (
            <Text variant="caption" color="danger">
              {log.error.message}
            </Text>
          ) : null}
        </View>
      ) : null}

      {weekly.length >= 2 ? (
        <>
          <View style={styles.row}>
            <Text variant="metric" tabular>
              {kg(latest!.weight!)}
            </Text>
            {delta !== null ? (
              <Text variant="secondary" color="textSecondary" tabular>
                {delta === 0
                  ? "no change"
                  : `${delta > 0 ? "▲ +" : "▼ −"}${kg(Math.abs(delta))}`}{" "}
                over {weekly.length} weigh-ins
              </Text>
            ) : null}
          </View>
          <LineChart
            points={weekly.map((w) => ({
              label: shortDay(w.measuredOn!),
              value: w.weight!,
            }))}
            format={kg}
            seriesLabel="Bodyweight"
            height={180}
            accessibilityLabel={`Bodyweight per week over ${weekly.length} weigh-ins, from ${kg(first!.weight!)} to ${kg(latest!.weight!)}.`}
          />
        </>
      ) : weekly.length === 1 ? (
        <Text variant="secondary" color="textSecondary">
          {kg(latest!.weight!)} on {shortDay(latest!.measuredOn!)}. The trend
          appears after next week's weigh-in.
        </Text>
      ) : !asking ? (
        <Text variant="secondary" color="textSecondary">
          Weigh in each Monday to see your trend.
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[3] },
  ask: { borderRadius: radius.lg, padding: space[4], gap: space[3] },
  field: { maxWidth: 160 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    flexWrap: "wrap",
  },
  strong: { fontWeight: "600" },
});
