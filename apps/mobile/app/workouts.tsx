import { Measures } from "@life-os/fitness-core";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import {
  Badge,
  Button,
  Card,
  ErrorState,
  LoadingState,
  Screen,
  SectionHead,
  Text,
} from "@/components/ui";
import { fontFamily, space } from "@/design/tokens";
import {
  ACTIVITY_LABELS,
  dayLabel,
  setsLine,
  volumeOf,
} from "@/lib/fitness-format";
import {
  type DiaryEntry,
  useDeleteConditioning,
  useWorkoutDiary,
} from "@/lib/queries/fitness";

/**
 * The workout diary: every session, newest first, with what was lifted.
 * Tap an exercise to see its own history and what to lift next time.
 */
export default function WorkoutDiaryScreen() {
  const router = useRouter();
  const diary = useWorkoutDiary(60);

  if (diary.isPending) {
    return (
      <Screen eyebrow="FITNESS" title="Workout diary">
        <LoadingState label="Loading your workouts…" />
      </Screen>
    );
  }
  if (diary.isError) {
    return (
      <Screen eyebrow="FITNESS" title="Workout diary">
        <ErrorState
          message={diary.error.message}
          onRetry={() => void diary.refetch()}
        />
      </Screen>
    );
  }

  const entries = diary.data;
  const workouts = entries.filter((e) => e.kind === "workout").length;

  return (
    <Screen
      eyebrow="FITNESS"
      title="Workout diary"
      subtitle={
        entries.length === 0
          ? undefined
          : `${workouts} workout${workouts === 1 ? "" : "s"} and ${entries.length - workouts} other session${entries.length - workouts === 1 ? "" : "s"}, newest first. Tap an exercise to see its progress.`
      }
    >
      {entries.length === 0 ? (
        <Card style={styles.panel}>
          <Text variant="cardHeading">Nothing logged yet</Text>
          <Text variant="secondary" color="textSecondary">
            Every workout you log appears here, with each exercise&apos;s sets,
            so you can see what to beat next time.
          </Text>
          <Button
            label="Go to Fitness"
            onPress={() => router.push("/fitness")}
            style={styles.cta}
          />
        </Card>
      ) : (
        entries.map((entry) => (
          <DiaryCard key={`${entry.kind}-${entry.id}`} entry={entry} />
        ))
      )}
    </Screen>
  );
}

function ConditioningCard({
  entry,
}: {
  entry: Extract<DiaryEntry, { kind: "conditioning" }>;
}) {
  const remove = useDeleteConditioning();
  const [confirming, setConfirming] = useState(false);
  return (
    <Card style={styles.panel}>
      <SectionHead
        title={ACTIVITY_LABELS[entry.activity] ?? "Conditioning"}
        subtitle={dayLabel(entry.date)}
        trailing={<Badge label="✓ Logged" tone="success" />}
      />
      <Text variant="secondary" color="textSecondary">
        {Measures.formatDuration(Measures.seconds(entry.durationSeconds))} ·{" "}
        {entry.intensity}
      </Text>
      <View style={styles.manage}>
        {confirming ? (
          <>
            <Button
              label="Yes, delete"
              variant="destructive"
              size="small"
              loading={remove.isPending}
              onPress={() => remove.mutate(entry.id)}
            />
            <Button
              label="Keep it"
              variant="ghost"
              size="small"
              onPress={() => setConfirming(false)}
            />
          </>
        ) : (
          <Button
            label="Delete"
            variant="ghost"
            size="small"
            onPress={() => setConfirming(true)}
          />
        )}
      </View>
      {remove.isError ? (
        <Text variant="caption" color="danger">
          {remove.error.message}
        </Text>
      ) : null}
    </Card>
  );
}

function DiaryCard({ entry }: { entry: DiaryEntry }) {
  const router = useRouter();

  if (entry.kind === "conditioning") return <ConditioningCard entry={entry} />;

  const allSets = entry.exercises.flatMap((e) => e.sets);
  const logged = entry.exercises.filter((e) => setsLine(e.sets) !== null);

  return (
    <Card style={styles.panel}>
      <SectionHead
        title={entry.name}
        subtitle={`${dayLabel(entry.date)} · ${volumeOf(allSets)} volume`}
        trailing={
          <Badge
            label={
              entry.status === "completed" ? "✓ Completed" : "● In progress"
            }
            tone={entry.status === "completed" ? "success" : "info"}
          />
        }
      />
      {logged.length === 0 ? (
        <Text variant="caption" color="textSecondary">
          No sets logged.
        </Text>
      ) : (
        logged.map((e) => (
          <Pressable
            key={e.exerciseId}
            accessibilityRole="link"
            accessibilityLabel={`${e.name} progress`}
            onPress={() => router.push(`/exercise/${e.exerciseId}`)}
            style={styles.exerciseRow}
          >
            <Text variant="secondary" style={styles.exerciseName}>
              {e.name}
            </Text>
            <Text variant="secondary" color="textSecondary" tabular>
              {setsLine(e.sets)}
            </Text>
          </Pressable>
        ))
      )}
      <Button
        label={
          entry.status === "completed" ? "Open workout" : "Continue workout"
        }
        variant="ghost"
        size="small"
        onPress={() => router.push(`/workout/${entry.id}`)}
        style={styles.cta}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  manage: { flexDirection: "row", gap: space[3], alignItems: "center" },
  panel: { gap: space[2] },
  cta: { alignSelf: "flex-start" },
  exerciseRow: {
    gap: 2,
    paddingVertical: space[2],
    minHeight: 44,
    justifyContent: "center",
  },
  exerciseName: { fontFamily: fontFamily.semibold },
});
