import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Input, Select, Text } from '@/components/ui';
import { useColors } from '@/design/theme';
import { fontFamily, radius, space } from '@/design/tokens';
import {
  type Equipment,
  type LibraryExercise,
  type Prescription,
  prescriptionError,
  useCreateExercise,
  useExerciseLibrary,
} from '@/lib/queries/fitness';

const EQUIPMENT: { value: Equipment; label: string }[] = [
  { value: 'barbell', label: 'Barbell' },
  { value: 'dumbbell', label: 'Dumbbell' },
  { value: 'machine', label: 'Machine' },
  { value: 'cable', label: 'Cable' },
  { value: 'bodyweight', label: 'Bodyweight' },
  { value: 'other', label: 'Other' },
];

/**
 * Pick an exercise from the library, or create one, with the sets and reps
 * to do it for. Shared by "add to this workout" and the plan editor.
 */
export function ExercisePicker({
  exclude,
  busy,
  error,
  confirmLabel,
  onPick,
  onCancel,
}: {
  /** Exercise ids already present, which cannot be added twice. */
  exclude: readonly string[];
  busy: boolean;
  error: string | null;
  confirmLabel: string;
  onPick: (exercise: LibraryExercise, prescription: Prescription) => void;
  onCancel: () => void;
}) {
  const colors = useColors();
  const library = useExerciseLibrary();
  const create = useCreateExercise();

  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<LibraryExercise | null>(null);
  const [equipment, setEquipment] = useState<Equipment>('dumbbell');
  const [sets, setSets] = useState('3');
  const [repMin, setRepMin] = useState('8');
  const [repMax, setRepMax] = useState('12');

  const available = useMemo(
    () => (library.data ?? []).filter((e) => !exclude.includes(e.id)),
    [library.data, exclude],
  );
  const q = query.trim().toLowerCase();
  const matches = q ? available.filter((e) => e.name.toLowerCase().includes(q)).slice(0, 8) : available.slice(0, 8);
  const exact = (library.data ?? []).some((e) => e.name.toLowerCase() === q);

  const prescription: Prescription = {
    targetSets: Number(sets),
    repMin: Number(repMin),
    repMax: Number(repMax),
    restSeconds: chosen?.defaultRestSeconds ?? 90,
  };
  const problem = prescriptionError(prescription);

  if (chosen) {
    return (
      <View style={styles.wrap}>
        <Text variant="cardHeading">{chosen.name}</Text>
        <View style={styles.row}>
          <View style={styles.small}>
            <Input label="Sets" numeric value={sets} onChangeText={setSets} />
          </View>
          <View style={styles.small}>
            <Input label="Reps from" numeric value={repMin} onChangeText={setRepMin} />
          </View>
          <View style={styles.small}>
            <Input label="Reps to" numeric value={repMax} onChangeText={setRepMax} />
          </View>
        </View>
        {problem ? (
          <Text variant="caption" color="danger">
            {problem}
          </Text>
        ) : null}
        {error ? (
          <Text variant="caption" color="danger">
            {error}
          </Text>
        ) : null}
        <View style={styles.row}>
          <Button
            label={confirmLabel}
            loading={busy}
            disabled={problem !== null}
            onPress={() => onPick(chosen, prescription)}
          />
          <Button label="Back" variant="ghost" onPress={() => setChosen(null)} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Input label="Find an exercise" value={query} onChangeText={setQuery} placeholder="e.g. hammer curl" autoFocus />
      {library.isPending ? (
        <Text variant="caption" color="textSecondary">
          Loading your exercises…
        </Text>
      ) : null}
      <View style={styles.list}>
        {matches.map((e) => (
          <Pressable
            key={e.id}
            accessibilityRole="button"
            accessibilityLabel={`Choose ${e.name}`}
            onPress={() => setChosen(e)}
            style={({ pressed }) => [
              styles.option,
              { borderColor: colors.borderPrimary, backgroundColor: pressed ? colors.surfaceSecondary : colors.surfacePrimary },
            ]}>
            <Text variant="secondary" style={styles.strong}>
              {e.name}
            </Text>
            <Text variant="caption" color="textSecondary">
              {e.equipment}
            </Text>
          </Pressable>
        ))}
        {matches.length === 0 && !library.isPending ? (
          <Text variant="caption" color="textSecondary">
            {q ? `No exercise called “${query.trim()}” yet.` : 'Your library is empty.'}
          </Text>
        ) : null}
      </View>

      {q && !exact ? (
        <View style={[styles.create, { borderColor: colors.borderPrimary }]}>
          <Text variant="secondary">Create “{query.trim()}”</Text>
          <Select label="Equipment" value={equipment} onChange={setEquipment} options={EQUIPMENT} />
          <Button
            label="Create exercise"
            variant="secondary"
            size="small"
            loading={create.isPending}
            onPress={() => create.mutate({ name: query, equipment }, { onSuccess: (e) => setChosen(e) })}
            style={styles.left}
          />
          {create.isError ? (
            <Text variant="caption" color="danger">
              {create.error.message}
            </Text>
          ) : null}
        </View>
      ) : null}

      <Button label="Cancel" variant="ghost" size="small" onPress={onCancel} style={styles.left} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[3] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], alignItems: 'flex-end' },
  small: { width: 110 },
  list: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  option: { borderWidth: 1, borderRadius: radius.md, paddingVertical: space[2], paddingHorizontal: space[3], minHeight: 44, justifyContent: 'center' },
  strong: { fontFamily: fontFamily.semibold },
  create: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.lg, padding: space[3], gap: space[2] },
  left: { alignSelf: 'flex-start' },
});
