import { Consistency, Measures, Progress, Records, type Grams } from '@life-os/fitness-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useUserId } from '@/lib/auth/session';
import { queryKeys } from '@/lib/queries/keys';
import { supabase } from '@/lib/supabase';

export type SessionKind = 'gym' | 'striking' | 'optional' | 'recovery';
export type SessionStatus = 'planned' | 'in_progress' | 'completed' | 'skipped';

/**
 * A local calendar date, YYYY-MM-DD.
 *
 * Not toISOString(): that is UTC, and in IST it files a 2am workout against
 * yesterday. performed_on is a DATE for exactly this reason.
 */
export function localDateISO(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** ISO weekday, 1 = Monday … 7 = Sunday, matching training_plan_days. */
export function isoWeekday(date = new Date()): number {
  return date.getDay() === 0 ? 7 : date.getDay();
}

export const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** BIGINT/grams columns arrive as number or string; reject anything inexact. */
function gramsFromDb(value: unknown): Grams {
  return Measures.grams(Number(value ?? 0));
}

// ---------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------

export interface PlanDay {
  weekday: number;
  label: string;
  kind: SessionKind;
  templateId: string | null;
  /** Prescribed working sets — null for days without a gym template. */
  workingSets: number | null;
  exerciseCount: number | null;
}

export interface TrainingPlan {
  /** False until the programme is seeded: the empty state, not an error. */
  hasProgramme: boolean;
  days: PlanDay[];
}

export function useTrainingPlan() {
  const userId = useUserId();

  return useQuery({
    queryKey: queryKeys.trainingPlan(userId ?? 'anonymous'),
    enabled: userId !== null,
    queryFn: async (): Promise<TrainingPlan> => {
      const [days, entries] = await Promise.all([
        supabase
          .from('training_plan_days')
          .select('weekday, label, kind, template_id, training_plans!inner(is_active)')
          .eq('training_plans.is_active', true)
          .order('weekday'),
        supabase.from('workout_template_exercises').select('template_id, target_sets'),
      ]);

      if (days.error) throw new Error(days.error.message);
      if (entries.error) throw new Error(entries.error.message);

      const totals = new Map<string, { sets: number; count: number }>();
      for (const row of entries.data ?? []) {
        const id = row.template_id as string;
        const t = totals.get(id) ?? { sets: 0, count: 0 };
        t.sets += row.target_sets as number;
        t.count += 1;
        totals.set(id, t);
      }

      const planDays = (days.data ?? []).map((row): PlanDay => {
        const templateId = (row.template_id as string | null) ?? null;
        const t = templateId ? totals.get(templateId) : undefined;
        return {
          weekday: row.weekday as number,
          label: row.label as string,
          kind: row.kind as SessionKind,
          templateId,
          workingSets: t?.sets ?? null,
          exerciseCount: t?.count ?? null,
        };
      });

      return { hasProgramme: planDays.length > 0, days: planDays };
    },
  });
}

export function useSeedProgramme() {
  const client = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('seed_training_programme');
      if (error) throw new Error(error.message);
      return data as { exercises: number; templates: number; plan_days: number };
    },
    onSuccess: () => {
      if (!userId) return;
      void client.invalidateQueries({ queryKey: queryKeys.trainingPlan(userId) });
      void client.invalidateQueries({ queryKey: queryKeys.fitnessWeek(userId) });
    },
  });
}

// ---------------------------------------------------------------------------
// The diary
// ---------------------------------------------------------------------------

export interface SessionSummary {
  id: string;
  name: string;
  templateId: string | null;
  performedOn: string;
  status: SessionStatus;
}

/** Sessions over the last `days` days, newest first. */
export function useRecentSessions(days = 14) {
  const userId = useUserId();

  return useQuery({
    queryKey: [...queryKeys.recentSessions(userId ?? 'anonymous'), days],
    enabled: userId !== null,
    queryFn: async (): Promise<SessionSummary[]> => {
      const since = new Date();
      since.setDate(since.getDate() - days);

      const { data, error } = await supabase
        .from('workout_sessions')
        .select('id, name, template_id, performed_on, status')
        .gte('performed_on', localDateISO(since))
        .order('performed_on', { ascending: false });

      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => ({
        id: row.id as string,
        name: row.name as string,
        templateId: (row.template_id as string | null) ?? null,
        performedOn: row.performed_on as string,
        status: row.status as SessionStatus,
      }));
    },
  });
}

/** Starts — or re-opens — the session for a template today. Returns its id. */
export function useStartSession() {
  const client = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async ({ templateId, date }: { templateId: string; date?: string }) => {
      const { data, error } = await supabase.rpc('start_workout_session', {
        p_template_id: templateId,
        p_performed_on: date ?? localDateISO(),
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
    onSuccess: () => {
      if (!userId) return;
      void client.invalidateQueries({ queryKey: queryKeys.recentSessions(userId) });
      void client.invalidateQueries({ queryKey: queryKeys.fitnessWeek(userId) });
    },
  });
}

export interface LoggedSet {
  id: string;
  setIndex: number;
  weight: Grams;
  /** Band or machine assistance; effective load is weight minus this. */
  assistance: Grams;
  reps: number;
  rir: number | null;
  isWarmup: boolean;
}

export interface SessionExercise {
  id: string;
  /** The library exercise, for looking up its history. */
  exerciseId: string;
  name: string;
  orderIndex: number;
  targetSets: number;
  repMin: number;
  repMax: number;
  restSeconds: number;
  sets: LoggedSet[];
}

export interface WorkoutSessionDetail extends SessionSummary {
  exercises: SessionExercise[];
}

export function useWorkoutSession(sessionId: string) {
  const userId = useUserId();

  return useQuery({
    queryKey: queryKeys.workoutSession(userId ?? 'anonymous', sessionId),
    enabled: userId !== null && sessionId.length > 0,
    queryFn: async (): Promise<WorkoutSessionDetail> => {
      const [session, exercises] = await Promise.all([
        supabase
          .from('workout_sessions')
          .select('id, name, template_id, performed_on, status')
          .eq('id', sessionId)
          .single(),
        supabase
          .from('workout_session_exercises')
          .select(
            'id, exercise_id, name_snapshot, order_index, target_sets, rep_min, rep_max, rest_seconds, ' +
              'workout_sets(id, set_index, weight_grams, assistance_grams, reps, rir, is_warmup)',
          )
          .eq('session_id', sessionId)
          .order('order_index'),
      ]);

      if (session.error) throw new Error(session.error.message);
      if (exercises.error) throw new Error(exercises.error.message);

      const s = session.data;
      return {
        id: s.id as string,
        name: s.name as string,
        templateId: (s.template_id as string | null) ?? null,
        performedOn: s.performed_on as string,
        status: s.status as SessionStatus,
        exercises: ((exercises.data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
          id: row.id as string,
          exerciseId: row.exercise_id as string,
          name: row.name_snapshot as string,
          orderIndex: row.order_index as number,
          targetSets: row.target_sets as number,
          repMin: row.rep_min as number,
          repMax: row.rep_max as number,
          restSeconds: Number(row.rest_seconds),
          sets: ((row.workout_sets as Record<string, unknown>[] | null) ?? [])
            .map((set) => ({
              id: set.id as string,
              setIndex: set.set_index as number,
              weight: gramsFromDb(set.weight_grams),
              assistance: gramsFromDb(set.assistance_grams),
              reps: set.reps as number,
              rir: (set.rir as number | null) ?? null,
              isWarmup: set.is_warmup as boolean,
            }))
            .sort((a, b) => a.setIndex - b.setIndex),
        })),
      };
    },
  });
}

function useInvalidateSession(sessionId: string) {
  const client = useQueryClient();
  const userId = useUserId();
  return () => {
    if (!userId) return;
    void client.invalidateQueries({ queryKey: queryKeys.workoutSession(userId, sessionId) });
    void client.invalidateQueries({ queryKey: queryKeys.recentSessions(userId) });
    void client.invalidateQueries({ queryKey: queryKeys.fitnessWeek(userId) });
    void client.invalidateQueries({ queryKey: queryKeys.exerciseHistory(userId) });
  };
}

export interface NewSet {
  sessionExerciseId: string;
  weight: Grams;
  reps: number;
  rir: number | null;
  isWarmup: boolean;
  /** Next free index for this exercise; the unique key rejects a collision. */
  setIndex: number;
}

export function useLogSet(sessionId: string) {
  const userId = useUserId();
  const invalidate = useInvalidateSession(sessionId);

  return useMutation({
    mutationFn: async (input: NewSet) => {
      if (!userId) throw new Error('not signed in');
      const { error } = await supabase.from('workout_sets').insert({
        user_id: userId,
        session_exercise_id: input.sessionExerciseId,
        set_index: input.setIndex,
        weight_grams: input.weight,
        reps: input.reps,
        rir: input.rir,
        is_warmup: input.isWarmup,
        completed_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
  });
}

export function useDeleteSet(sessionId: string) {
  const invalidate = useInvalidateSession(sessionId);

  return useMutation({
    mutationFn: async (setId: string) => {
      const { error } = await supabase.from('workout_sets').delete().eq('id', setId);
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
  });
}

export function useCompleteSession(sessionId: string) {
  const invalidate = useInvalidateSession(sessionId);

  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('complete_workout_session', { p_session_id: sessionId });
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
  });
}

// ---------------------------------------------------------------------------
// The week: what was planned, and what happened
// ---------------------------------------------------------------------------

type Rel<T> = T | T[] | null;
const one = <T,>(rel: Rel<T>): T | null => (Array.isArray(rel) ? (rel[0] ?? null) : rel);

export interface FitnessWeek {
  summary: Consistency.WeekSummary;
  /** The plan day for each date of the week, with its label, for display. */
  labels: Record<number, string>;
  /** Today's session for its plan day, if one exists. */
  todaySessionId: string | null;
  /** Conditioning logged this week, by date. */
  conditioningDates: string[];
}

/**
 * The week containing `anyDay`, classified by fitness-core: done, partial,
 * skipped, missed, rest or upcoming. Missed is derived, never stored, and
 * each day is judged against the plan version that applied on that day.
 */
export function useFitnessWeek(anyDay: string = localDateISO()) {
  const userId = useUserId();

  return useQuery({
    queryKey: [...queryKeys.fitnessWeek(userId ?? 'anonymous'), anyDay],
    enabled: userId !== null,
    queryFn: async (): Promise<FitnessWeek> => {
      const today = localDateISO();
      const start = Consistency.weekStart(anyDay);
      const end = Consistency.addDays(start, 7);

      const [plans, sessions, conditioning] = await Promise.all([
        supabase
          .from('training_plans')
          .select('effective_from, effective_to, training_plan_days ( weekday, kind, template_id, label )')
          .lt('effective_from', end)
          .or(`effective_to.is.null,effective_to.gt.${start}`),
        supabase
          .from('workout_sessions')
          .select(
            'id, template_id, kind, scheduled_for, performed_on, status, ' +
              'workout_session_exercises ( workout_sets ( reps, is_warmup ) )',
          )
          // A session counts for the day it was scheduled; it may be done later.
          .or(`and(scheduled_for.gte.${start},scheduled_for.lt.${end}),and(performed_on.gte.${start},performed_on.lt.${end})`),
        supabase.from('conditioning_sessions').select('performed_on').gte('performed_on', start).lt('performed_on', end),
      ]);
      if (plans.error) throw new Error(plans.error.message);
      if (sessions.error) throw new Error(sessions.error.message);
      if (conditioning.error) throw new Error(conditioning.error.message);

      const labels: Record<number, string> = {};
      const versions: Consistency.PlanVersion[] = (plans.data ?? []).map((p) => {
        const days = (p.training_plan_days ?? []) as { weekday: number; kind: SessionKind; template_id: string | null; label: string }[];
        // Labels from the version that covers today, else the latest one.
        for (const d of days) {
          if (!(d.weekday in labels) || (p.effective_from <= today && (p.effective_to === null || today < p.effective_to))) {
            labels[d.weekday] = d.label;
          }
        }
        return {
          effectiveFrom: p.effective_from as string,
          effectiveTo: (p.effective_to as string | null) ?? null,
          days: days.map((d) => ({ weekday: d.weekday, kind: d.kind, templateId: d.template_id })),
        };
      });

      type RawSession = {
        id: string;
        template_id: string | null;
        kind: SessionKind;
        scheduled_for: string | null;
        performed_on: string;
        status: SessionStatus;
        workout_session_exercises: { workout_sets: { reps: number; is_warmup: boolean }[] | null }[] | null;
      };
      const raw = (sessions.data ?? []) as unknown as RawSession[];
      const records: Consistency.SessionRecord[] = raw.map((r) => ({
        templateId: r.template_id,
        kind: r.kind,
        scheduledFor: r.scheduled_for,
        performedOn: r.performed_on,
        status: r.status,
        hasWorkingSets: (r.workout_session_exercises ?? []).some((e) =>
          (e.workout_sets ?? []).some((set) => !set.is_warmup && set.reps > 0),
        ),
      }));
      const conditioningRecords = (conditioning.data ?? []).map((c) => ({ performedOn: c.performed_on as string }));

      const summary = Consistency.summariseWeek(anyDay, today, versions, records, conditioningRecords);
      const todayPlan = summary.days.find((d) => d.date === today);
      const todaySession = todayPlan?.templateId
        ? raw.find((r) => (r.scheduled_for ?? r.performed_on) === today && r.template_id === todayPlan.templateId)
        : undefined;

      return {
        summary,
        labels,
        todaySessionId: todaySession?.id ?? null,
        conditioningDates: conditioningRecords.map((c) => c.performedOn),
      };
    },
  });
}

function useInvalidateFitness() {
  const client = useQueryClient();
  const userId = useUserId();
  return () => {
    if (!userId) return;
    void client.invalidateQueries({ queryKey: queryKeys.fitnessWeek(userId) });
    void client.invalidateQueries({ queryKey: queryKeys.recentSessions(userId) });
    void client.invalidateQueries({ queryKey: queryKeys.exerciseHistory(userId) });
  };
}

/** Records a deliberate skip against the plan that applied that day. */
export function useSkipDay() {
  const invalidate = useInvalidateFitness();
  return useMutation({
    mutationFn: async ({ date, reason }: { date: string; reason?: string }) => {
      const { error } = await supabase.rpc('skip_training_day', { p_date: date, p_reason: reason ?? null });
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
  });
}

export function useUnskipDay() {
  const invalidate = useInvalidateFitness();
  return useMutation({
    mutationFn: async (date: string) => {
      const { error } = await supabase.rpc('unskip_training_day', { p_date: date });
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
  });
}

// ---------------------------------------------------------------------------
// Conditioning: boxing, Muay Thai, BJJ, runs
// ---------------------------------------------------------------------------

export type ConditioningActivity = 'boxing' | 'muay_thai' | 'kickboxing' | 'bjj' | 'wrestling' | 'running' | 'other';
export type Intensity = 'easy' | 'moderate' | 'hard';

export function useLogConditioning() {
  const userId = useUserId();
  const invalidate = useInvalidateFitness();
  return useMutation({
    mutationFn: async (input: {
      date: string;
      activity: ConditioningActivity;
      minutes: number;
      intensity: Intensity;
    }) => {
      if (!userId) throw new Error('not signed in');
      const { error } = await supabase.from('conditioning_sessions').insert({
        user_id: userId,
        performed_on: input.date,
        activity: input.activity,
        duration_seconds: Measures.fromMinutes(input.minutes),
        intensity: input.intensity,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
  });
}

// ---------------------------------------------------------------------------
// Exercise history: personal records and what to aim for next
// ---------------------------------------------------------------------------

/**
 * Working sets from completed sessions, per library exercise, in the shape
 * fitness-core's Records and Progression read. Warm-ups are included and
 * filtered by the engines, which own that rule.
 */
export function useExerciseHistory(exerciseIds: readonly string[], excludeSessionId: string | null = null) {
  const userId = useUserId();
  const key = [...exerciseIds].sort().join(',');

  return useQuery({
    queryKey: [...queryKeys.exerciseHistory(userId ?? 'anonymous'), key, excludeSessionId],
    enabled: userId !== null && exerciseIds.length > 0,
    queryFn: async (): Promise<Record<string, Records.LoggedSet[]>> => {
      const { data, error } = await supabase
        .from('workout_session_exercises')
        .select(
          'exercise_id, session_id, workout_sessions!inner ( performed_on, status ), ' +
            'workout_sets ( set_index, weight_grams, assistance_grams, reps, rir, is_warmup )',
        )
        .in('exercise_id', [...exerciseIds])
        .eq('workout_sessions.status', 'completed');
      if (error) throw new Error(error.message);

      type Raw = {
        exercise_id: string;
        session_id: string;
        workout_sessions: Rel<{ performed_on: string }>;
        workout_sets: { set_index: number; weight_grams: unknown; assistance_grams: unknown; reps: number; rir: number | null; is_warmup: boolean }[] | null;
      };
      const byExercise: Record<string, Records.LoggedSet[]> = {};
      for (const row of (data ?? []) as unknown as Raw[]) {
        // The session being logged is "now", not history.
        if (excludeSessionId !== null && row.session_id === excludeSessionId) continue;
        const performedOn = one(row.workout_sessions)?.performed_on;
        if (!performedOn) continue;
        const list = (byExercise[row.exercise_id] ??= []);
        for (const set of row.workout_sets ?? []) {
          list.push({
            sessionId: row.session_id,
            performedOn,
            setIndex: set.set_index,
            weight: gramsFromDb(set.weight_grams),
            assistance: gramsFromDb(set.assistance_grams),
            reps: Measures.reps(set.reps),
            rir: set.rir,
            isWarmup: set.is_warmup,
          });
        }
      }
      return byExercise;
    },
  });
}

/**
 * The load step for progression, learned from the user's own history: the
 * smallest jump they have made between working loads on this exercise. Null
 * with too little history, in which case no number is suggested: the right
 * step depends on the equipment and the person, so it is never assumed.
 */
export function learnedStep(history: readonly Records.LoggedSet[]): Grams | null {
  const loads = [...new Set(history.filter(Records.isWorkingSet).map((s) => Records.effectiveLoad(s)))].sort((a, b) => a - b);
  let step: number | null = null;
  for (let i = 1; i < loads.length; i++) {
    const diff = loads[i]! - loads[i - 1]!;
    if (diff > 0 && (step === null || diff < step)) step = diff;
  }
  return step === null ? null : Measures.grams(step);
}

// ---------------------------------------------------------------------------
// Templates: what each workout contains
// ---------------------------------------------------------------------------

export interface TemplateExercise {
  /** workout_template_exercises row, for editing. */
  id: string;
  exerciseId: string;
  restSeconds: number;
  orderIndex: number;
  name: string;
  targetSets: number;
  repMin: number;
  repMax: number;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  exercises: TemplateExercise[];
}

export function useWorkoutTemplates() {
  const userId = useUserId();

  return useQuery({
    queryKey: ['workout-templates', userId ?? 'anonymous'],
    enabled: userId !== null,
    queryFn: async (): Promise<WorkoutTemplate[]> => {
      const { data, error } = await supabase
        .from('workout_templates')
        .select('id, name, workout_template_exercises ( id, exercise_id, order_index, target_sets, rep_min, rep_max, rest_seconds, exercises ( name ) )')
        .order('name');
      if (error) throw new Error(error.message);

      type Raw = {
        id: string;
        name: string;
        workout_template_exercises:
          | { id: string; exercise_id: string; order_index: number; target_sets: number; rep_min: number; rep_max: number; rest_seconds: number; exercises: Rel<{ name: string }> }[]
          | null;
      };
      return ((data ?? []) as unknown as Raw[]).map((t) => ({
        id: t.id,
        name: t.name,
        exercises: [...(t.workout_template_exercises ?? [])]
          .sort((a, b) => a.order_index - b.order_index)
          .map((e) => ({
            id: e.id,
            exerciseId: e.exercise_id,
            restSeconds: Number(e.rest_seconds),
            orderIndex: e.order_index,
            name: one(e.exercises)?.name ?? 'Exercise',
            targetSets: e.target_sets,
            repMin: e.rep_min,
            repMax: e.rep_max,
          })),
      }));
    },
  });
}

// ---------------------------------------------------------------------------
// The diary: every workout and conditioning session, newest first
// ---------------------------------------------------------------------------

export interface DiaryExercise {
  exerciseId: string;
  name: string;
  sets: Records.LoggedSet[];
}

export type DiaryEntry =
  | {
      kind: 'workout';
      id: string;
      date: string;
      name: string;
      status: SessionStatus;
      exercises: DiaryExercise[];
    }
  | {
      kind: 'conditioning';
      id: string;
      date: string;
      activity: ConditioningActivity;
      durationSeconds: number;
      intensity: Intensity;
    };

export function useWorkoutDiary(limit = 40) {
  const userId = useUserId();

  return useQuery({
    queryKey: [...queryKeys.exerciseHistory(userId ?? 'anonymous'), 'diary', limit],
    enabled: userId !== null,
    queryFn: async (): Promise<DiaryEntry[]> => {
      const [sessions, conditioning] = await Promise.all([
        supabase
          .from('workout_sessions')
          .select(
            'id, name, performed_on, status, workout_session_exercises ( exercise_id, name_snapshot, order_index, ' +
              'workout_sets ( set_index, weight_grams, assistance_grams, reps, rir, is_warmup ) )',
          )
          .in('status', ['completed', 'in_progress'])
          .order('performed_on', { ascending: false })
          .limit(limit),
        supabase
          .from('conditioning_sessions')
          .select('id, performed_on, activity, duration_seconds, intensity')
          .order('performed_on', { ascending: false })
          .limit(limit),
      ]);
      if (sessions.error) throw new Error(sessions.error.message);
      if (conditioning.error) throw new Error(conditioning.error.message);

      type RawSet = { set_index: number; weight_grams: unknown; assistance_grams: unknown; reps: number; rir: number | null; is_warmup: boolean };
      type Raw = {
        id: string;
        name: string;
        performed_on: string;
        status: SessionStatus;
        workout_session_exercises: { exercise_id: string; name_snapshot: string; order_index: number; workout_sets: RawSet[] | null }[] | null;
      };

      const workouts: DiaryEntry[] = ((sessions.data ?? []) as unknown as Raw[]).map((s) => ({
        kind: 'workout',
        id: s.id,
        date: s.performed_on,
        name: s.name,
        status: s.status,
        exercises: [...(s.workout_session_exercises ?? [])]
          .sort((a, b) => a.order_index - b.order_index)
          .map((e) => ({
            exerciseId: e.exercise_id,
            name: e.name_snapshot,
            sets: [...(e.workout_sets ?? [])]
              .sort((a, b) => a.set_index - b.set_index)
              .map((set) => ({
                sessionId: s.id,
                performedOn: s.performed_on,
                setIndex: set.set_index,
                weight: gramsFromDb(set.weight_grams),
                assistance: gramsFromDb(set.assistance_grams),
                reps: Measures.reps(set.reps),
                rir: set.rir,
                isWarmup: set.is_warmup,
              })),
          })),
      }));

      const sessionsOfConditioning: DiaryEntry[] = (conditioning.data ?? []).map((c) => ({
        kind: 'conditioning',
        id: c.id as string,
        date: c.performed_on as string,
        activity: c.activity as ConditioningActivity,
        durationSeconds: Number(c.duration_seconds),
        intensity: c.intensity as Intensity,
      }));

      return [...workouts, ...sessionsOfConditioning].sort((a, b) => b.date.localeCompare(a.date));
    },
  });
}

/** One exercise's library entry and the prescription it is usually done at. */
export function useExercise(exerciseId: string) {
  const userId = useUserId();

  return useQuery({
    queryKey: ['exercise', userId ?? 'anonymous', exerciseId],
    enabled: userId !== null && exerciseId.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('exercises')
        .select('id, name, workout_template_exercises ( target_sets, rep_min, rep_max, workout_templates ( name ) )')
        .eq('id', exerciseId)
        .single();
      if (error) throw new Error(error.message);
      type Raw = {
        id: string;
        name: string;
        workout_template_exercises: { target_sets: number; rep_min: number; rep_max: number; workout_templates: Rel<{ name: string }> }[] | null;
      };
      const raw = data as unknown as Raw;
      const first = (raw.workout_template_exercises ?? [])[0];
      return {
        id: raw.id,
        name: raw.name,
        prescription: first
          ? { targetSets: first.target_sets, repMin: first.rep_min, repMax: first.rep_max, template: one(first.workout_templates)?.name ?? null }
          : null,
      };
    },
  });
}

// ---------------------------------------------------------------------------
// Editing: the exercise library, workouts in progress, and the plan
// ---------------------------------------------------------------------------

export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'assisted' | 'other';

export interface LibraryExercise {
  id: string;
  name: string;
  equipment: Equipment;
  defaultRestSeconds: number;
}

export function useExerciseLibrary() {
  const userId = useUserId();
  return useQuery({
    queryKey: ['exercise-library', userId ?? 'anonymous'],
    enabled: userId !== null,
    queryFn: async (): Promise<LibraryExercise[]> => {
      const { data, error } = await supabase
        .from('exercises')
        .select('id, name, equipment, default_rest_seconds')
        .eq('is_archived', false)
        .order('name');
      if (error) throw new Error(error.message);
      return (data ?? []).map((e) => ({
        id: e.id as string,
        name: e.name as string,
        equipment: e.equipment as Equipment,
        defaultRestSeconds: Number(e.default_rest_seconds),
      }));
    },
  });
}

/** Database errors, said the way a person would. */
function friendly(error: { code?: string; message: string }, duplicate: string): Error {
  if (error.code === '23505') return new Error(duplicate);
  if (error.code === '23514') return new Error('Check the numbers: sets and reps must be above zero, and the lowest reps no more than the highest.');
  return new Error(error.message);
}

export function useCreateExercise() {
  const userId = useUserId();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; equipment: Equipment }): Promise<LibraryExercise> => {
      if (!userId) throw new Error('not signed in');
      const name = input.name.trim().replace(/\s+/g, ' ');
      if (!name) throw new Error('Give the exercise a name.');
      const { data, error } = await supabase
        .from('exercises')
        .insert({ user_id: userId, name, equipment: input.equipment })
        .select('id, name, equipment, default_rest_seconds')
        .single();
      if (error) throw friendly(error, `An exercise called "${name}" already exists. Pick it from the list instead.`);
      return {
        id: data.id as string,
        name: data.name as string,
        equipment: data.equipment as Equipment,
        defaultRestSeconds: Number(data.default_rest_seconds),
      };
    },
    onSuccess: () => {
      if (userId) void client.invalidateQueries({ queryKey: ['exercise-library', userId] });
    },
  });
}

export interface Prescription {
  targetSets: number;
  repMin: number;
  repMax: number;
  restSeconds: number;
}

/** Validates a prescription the way the database will, before sending it. */
export function prescriptionError(p: Prescription): string | null {
  const whole = (n: number) => Number.isInteger(n) && n > 0;
  if (!whole(p.targetSets) || p.targetSets > 20) return 'Sets must be a whole number from 1 to 20.';
  if (!whole(p.repMin) || !whole(p.repMax) || p.repMax > 100) return 'Reps must be whole numbers from 1 to 100.';
  if (p.repMin > p.repMax) return 'The lowest reps cannot be more than the highest.';
  if (!Number.isInteger(p.restSeconds) || p.restSeconds < 0 || p.restSeconds > 1800) return 'Rest must be 0 to 30 minutes.';
  return null;
}

/**
 * Adds an exercise to a workout in progress, even one that is not in the
 * plan. It joins this session only: the template, and therefore future
 * workouts, are unchanged.
 */
export function useAddSessionExercise(sessionId: string) {
  const userId = useUserId();
  const invalidate = useInvalidateSession(sessionId);
  return useMutation({
    mutationFn: async (input: { exercise: LibraryExercise; orderIndex: number } & Prescription) => {
      if (!userId) throw new Error('not signed in');
      const problem = prescriptionError(input);
      if (problem) throw new Error(problem);
      const { error } = await supabase.from('workout_session_exercises').insert({
        user_id: userId,
        session_id: sessionId,
        exercise_id: input.exercise.id,
        order_index: input.orderIndex,
        name_snapshot: input.exercise.name,
        target_sets: input.targetSets,
        rep_min: input.repMin,
        rep_max: input.repMax,
        rest_seconds: input.restSeconds,
      });
      if (error) throw friendly(error, `${input.exercise.name} is already in this workout.`);
    },
    onSuccess: invalidate,
  });
}

/** Removes an exercise from a workout. Only offered while it has no sets. */
export function useRemoveSessionExercise(sessionId: string) {
  const invalidate = useInvalidateSession(sessionId);
  return useMutation({
    mutationFn: async (sessionExerciseId: string) => {
      const { error } = await supabase.from('workout_session_exercises').delete().eq('id', sessionExerciseId);
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
  });
}

function useInvalidatePlan() {
  const client = useQueryClient();
  const userId = useUserId();
  return () => {
    if (!userId) return;
    void client.invalidateQueries({ queryKey: ['workout-templates', userId] });
    void client.invalidateQueries({ queryKey: queryKeys.trainingPlan(userId) });
    void client.invalidateQueries({ queryKey: queryKeys.fitnessWeek(userId) });
  };
}

/**
 * Changes one weekday from today forward (set_plan_day). If the current plan
 * already started, the database starts a new version, so past days keep the
 * plan they were judged against.
 */
export function useSetPlanDay() {
  const invalidate = useInvalidatePlan();
  return useMutation({
    mutationFn: async (input: { weekday: number; kind: SessionKind; label: string; templateId: string | null }) => {
      const { error } = await supabase.rpc('set_plan_day', {
        p_weekday: input.weekday,
        p_kind: input.kind,
        p_label: input.label,
        p_template_id: input.kind === 'gym' ? input.templateId : null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
  });
}

/**
 * Template edits. Past workouts snapshot their template when started, so
 * changing a template changes future workouts only.
 */
export function useUpdateTemplateExercise() {
  const invalidate = useInvalidatePlan();
  return useMutation({
    mutationFn: async (input: { id: string } & Prescription) => {
      const problem = prescriptionError(input);
      if (problem) throw new Error(problem);
      const { error } = await supabase
        .from('workout_template_exercises')
        .update({ target_sets: input.targetSets, rep_min: input.repMin, rep_max: input.repMax, rest_seconds: input.restSeconds })
        .eq('id', input.id);
      if (error) throw friendly(error, 'That exercise is already in this workout.');
    },
    onSuccess: invalidate,
  });
}

export function useAddTemplateExercise() {
  const userId = useUserId();
  const invalidate = useInvalidatePlan();
  return useMutation({
    mutationFn: async (input: { templateId: string; exercise: LibraryExercise; orderIndex: number } & Prescription) => {
      if (!userId) throw new Error('not signed in');
      const problem = prescriptionError(input);
      if (problem) throw new Error(problem);
      const { error } = await supabase.from('workout_template_exercises').insert({
        user_id: userId,
        template_id: input.templateId,
        exercise_id: input.exercise.id,
        order_index: input.orderIndex,
        target_sets: input.targetSets,
        rep_min: input.repMin,
        rep_max: input.repMax,
        rest_seconds: input.restSeconds,
      });
      if (error) throw friendly(error, `${input.exercise.name} is already in this workout.`);
    },
    onSuccess: invalidate,
  });
}

export function useRemoveTemplateExercise() {
  const invalidate = useInvalidatePlan();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('workout_template_exercises').delete().eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
  });
}

// ---------------------------------------------------------------------------
// Training overview: the last few weeks, shaped for charts
// ---------------------------------------------------------------------------

export interface TrainingOverview {
  /** Volume per week, oldest first (fitness-core Progress.weeklyVolume). */
  weeklyVolume: Progress.WeekVolume[];
  /** Finished workouts plus conditioning sessions per week. */
  weeklySessions: Progress.WeekCount[];
  /** Exercises with the most finished sessions, most first, with their series. */
  highlights: { exerciseId: string; name: string; series: Progress.SessionPoint[] }[];
}

/**
 * Finished training over the last `weeks` weeks, in one query, turned into
 * chart series by fitness-core. The screen only draws the result.
 */
export function useTrainingOverview(weeks = 8) {
  const userId = useUserId();

  return useQuery({
    queryKey: [...queryKeys.exerciseHistory(userId ?? 'anonymous'), 'overview', weeks],
    enabled: userId !== null,
    queryFn: async (): Promise<TrainingOverview> => {
      const today = localDateISO();
      const since = Consistency.addDays(Consistency.weekStart(today), -7 * (weeks - 1));

      const [lifts, conditioning] = await Promise.all([
        supabase
          .from('workout_session_exercises')
          .select(
            'exercise_id, name_snapshot, session_id, workout_sessions!inner ( performed_on, status ), ' +
              'workout_sets ( set_index, weight_grams, assistance_grams, reps, rir, is_warmup )',
          )
          .eq('workout_sessions.status', 'completed')
          .gte('workout_sessions.performed_on', since),
        supabase.from('conditioning_sessions').select('performed_on').gte('performed_on', since),
      ]);
      if (lifts.error) throw new Error(lifts.error.message);
      if (conditioning.error) throw new Error(conditioning.error.message);

      type Raw = {
        exercise_id: string;
        name_snapshot: string;
        session_id: string;
        workout_sessions: Rel<{ performed_on: string }>;
        workout_sets: { set_index: number; weight_grams: unknown; assistance_grams: unknown; reps: number; rir: number | null; is_warmup: boolean }[] | null;
      };

      const all: Records.LoggedSet[] = [];
      const byExercise = new Map<string, { name: string; sets: Records.LoggedSet[] }>();
      const sessionDates = new Map<string, string>();
      for (const row of (lifts.data ?? []) as unknown as Raw[]) {
        const performedOn = one(row.workout_sessions)?.performed_on;
        if (!performedOn) continue;
        sessionDates.set(row.session_id, performedOn);
        const entry = byExercise.get(row.exercise_id) ?? { name: row.name_snapshot, sets: [] };
        for (const set of row.workout_sets ?? []) {
          const logged: Records.LoggedSet = {
            sessionId: row.session_id,
            performedOn,
            setIndex: set.set_index,
            weight: gramsFromDb(set.weight_grams),
            assistance: gramsFromDb(set.assistance_grams),
            reps: Measures.reps(set.reps),
            rir: set.rir,
            isWarmup: set.is_warmup,
          };
          entry.sets.push(logged);
          all.push(logged);
        }
        byExercise.set(row.exercise_id, entry);
      }

      const highlights = [...byExercise.entries()]
        .map(([exerciseId, e]) => ({ exerciseId, name: e.name, series: Progress.sessionSeries(e.sets) }))
        .filter((h) => h.series.length > 0)
        .sort((a, b) => b.series.length - a.series.length || a.name.localeCompare(b.name));

      return {
        weeklyVolume: Progress.weeklyVolume(all, today, weeks),
        weeklySessions: Progress.weeklyCounts(
          [...sessionDates.values(), ...(conditioning.data ?? []).map((c) => c.performed_on as string)],
          today,
          weeks,
        ),
        highlights,
      };
    },
  });
}

// ---------------------------------------------------------------------------
// Correcting the diary: a logged session's date, or removing it
// ---------------------------------------------------------------------------

/**
 * Moves a logged workout to another day. The plan day it counts against
 * moves with it, so the week view judges it on the day it happened.
 */
export function useMoveSession(sessionId: string) {
  const invalidate = useInvalidateSession(sessionId);
  return useMutation({
    mutationFn: async (date: string) => {
      const { error } = await supabase
        .from('workout_sessions')
        .update({ performed_on: date, scheduled_for: date })
        .eq('id', sessionId);
      if (error) {
        if (error.code === '23505') throw new Error('That workout is already logged on that day.');
        throw new Error(error.message);
      }
    },
    onSuccess: invalidate,
  });
}

/** Deletes a logged workout and every set in it (the schema cascades). */
export function useDeleteSession(sessionId: string) {
  const invalidate = useInvalidateSession(sessionId);
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('workout_sessions').delete().eq('id', sessionId);
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
  });
}

/** Deletes a logged boxing, BJJ or running session. */
export function useDeleteConditioning() {
  const invalidate = useInvalidateFitness();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('conditioning_sessions').delete().eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
  });
}

// ---------------------------------------------------------------------------
// Bodyweight: a weekly weigh-in
// ---------------------------------------------------------------------------

const bodyweightKey = (userId: string) => ['bodyweight', userId] as const;

/** Readings from the last `weeks` weeks, oldest first. */
export function useBodyweight(weeks = 12) {
  const userId = useUserId();
  return useQuery({
    queryKey: [...bodyweightKey(userId ?? 'anonymous'), weeks],
    enabled: userId !== null,
    queryFn: async (): Promise<Progress.BodyweightReading[]> => {
      const since = Consistency.addDays(Consistency.weekStart(localDateISO()), -7 * (weeks - 1));
      const { data, error } = await supabase
        .from('bodyweight_entries')
        .select('measured_on, weight_grams')
        .gte('measured_on', since)
        .order('measured_on');
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => ({
        measuredOn: r.measured_on as string,
        weight: Measures.grams(Number(r.weight_grams)),
      }));
    },
  });
}

/** Logs (or corrects) the reading for a day: one per day. */
export function useLogBodyweight() {
  const client = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async (input: { date: string; weight: Grams }) => {
      if (!userId) throw new Error('not signed in');
      const { error } = await supabase
        .from('bodyweight_entries')
        .upsert({ user_id: userId, measured_on: input.date, weight_grams: input.weight }, { onConflict: 'user_id,measured_on' });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      if (userId) void client.invalidateQueries({ queryKey: bodyweightKey(userId) });
    },
  });
}

// ---------------------------------------------------------------------------
// Personal records this month
// ---------------------------------------------------------------------------

export interface MonthRecord {
  exerciseId: string;
  name: string;
  performedOn: string;
  record: Records.NewRecord;
}

/** Most telling first: a heavier lift beats more reps beats an estimate. */
const RECORD_RANK: Record<Records.NewRecord['kind'], number> = {
  heaviest: 0,
  reps_at_load: 1,
  estimated_one_rep_max: 2,
  session_volume: 3,
};

/**
 * Records set since the first of this month, newest first, one per exercise
 * session (its most telling record). Judged against each exercise's whole
 * history, so the query reads every finished session, not just this month:
 * a partial history would turn ordinary sets into false records.
 */
export function useRecordsThisMonth() {
  const userId = useUserId();

  return useQuery({
    queryKey: [...queryKeys.exerciseHistory(userId ?? 'anonymous'), 'records-this-month'],
    enabled: userId !== null,
    queryFn: async (): Promise<MonthRecord[]> => {
      const monthStart = `${localDateISO().slice(0, 8)}01`;
      const { data, error } = await supabase
        .from('workout_session_exercises')
        .select(
          'exercise_id, name_snapshot, session_id, workout_sessions!inner ( performed_on, status ), ' +
            'workout_sets ( set_index, weight_grams, assistance_grams, reps, rir, is_warmup )',
        )
        .eq('workout_sessions.status', 'completed');
      if (error) throw new Error(error.message);

      type Raw = {
        exercise_id: string;
        name_snapshot: string;
        session_id: string;
        workout_sessions: Rel<{ performed_on: string }>;
        workout_sets: { set_index: number; weight_grams: unknown; assistance_grams: unknown; reps: number; rir: number | null; is_warmup: boolean }[] | null;
      };

      const byExercise = new Map<string, { name: string; sets: Records.LoggedSet[] }>();
      for (const row of (data ?? []) as unknown as Raw[]) {
        const performedOn = one(row.workout_sessions)?.performed_on;
        if (!performedOn) continue;
        const entry = byExercise.get(row.exercise_id) ?? { name: row.name_snapshot, sets: [] };
        for (const set of row.workout_sets ?? []) {
          entry.sets.push({
            sessionId: row.session_id,
            performedOn,
            setIndex: set.set_index,
            weight: gramsFromDb(set.weight_grams),
            assistance: gramsFromDb(set.assistance_grams),
            reps: Measures.reps(set.reps),
            rir: set.rir,
            isWarmup: set.is_warmup,
          });
        }
        byExercise.set(row.exercise_id, entry);
      }

      const out: MonthRecord[] = [];
      for (const [exerciseId, e] of byExercise) {
        const best = new Map<string, Records.DatedRecord>();
        for (const r of Records.recordsSince(e.sets, monthStart)) {
          const kept = best.get(r.sessionId);
          if (!kept || RECORD_RANK[r.record.kind] < RECORD_RANK[kept.record.kind]) best.set(r.sessionId, r);
        }
        for (const r of best.values()) out.push({ exerciseId, name: e.name, performedOn: r.performedOn, record: r.record });
      }
      return out.sort((a, b) => b.performedOn.localeCompare(a.performedOn) || a.name.localeCompare(b.name));
    },
  });
}

// ---------------------------------------------------------------------------
// Training streak
// ---------------------------------------------------------------------------

/**
 * Consecutive fully trained weeks (fitness-core Consistency.weekStreak), from
 * the same plan versions, sessions and conditioning the week view reads, over
 * the last `weeks` weeks in one round of queries.
 */
export function useTrainingStreak(weeks = 12) {
  const userId = useUserId();

  return useQuery({
    queryKey: [...queryKeys.fitnessWeek(userId ?? 'anonymous'), 'streak', weeks],
    enabled: userId !== null,
    queryFn: async (): Promise<number> => {
      const today = localDateISO();
      const last = Consistency.weekStart(today);
      const start = Consistency.addDays(last, -7 * (weeks - 1));
      const end = Consistency.addDays(last, 7);

      const [plans, sessions, conditioning] = await Promise.all([
        supabase
          .from('training_plans')
          .select('effective_from, effective_to, training_plan_days ( weekday, kind, template_id )')
          .lt('effective_from', end)
          .or(`effective_to.is.null,effective_to.gt.${start}`),
        supabase
          .from('workout_sessions')
          .select('template_id, kind, scheduled_for, performed_on, status, workout_session_exercises ( workout_sets ( reps, is_warmup ) )')
          .or(`and(scheduled_for.gte.${start},scheduled_for.lt.${end}),and(performed_on.gte.${start},performed_on.lt.${end})`),
        supabase.from('conditioning_sessions').select('performed_on').gte('performed_on', start).lt('performed_on', end),
      ]);
      if (plans.error) throw new Error(plans.error.message);
      if (sessions.error) throw new Error(sessions.error.message);
      if (conditioning.error) throw new Error(conditioning.error.message);

      const versions: Consistency.PlanVersion[] = (plans.data ?? []).map((p) => ({
        effectiveFrom: p.effective_from as string,
        effectiveTo: (p.effective_to as string | null) ?? null,
        days: ((p.training_plan_days ?? []) as { weekday: number; kind: SessionKind; template_id: string | null }[]).map((d) => ({
          weekday: d.weekday,
          kind: d.kind,
          templateId: d.template_id,
        })),
      }));
      type RawSession = {
        template_id: string | null;
        kind: SessionKind;
        scheduled_for: string | null;
        performed_on: string;
        status: SessionStatus;
        workout_session_exercises: { workout_sets: { reps: number; is_warmup: boolean }[] | null }[] | null;
      };
      const records: Consistency.SessionRecord[] = ((sessions.data ?? []) as unknown as RawSession[]).map((r) => ({
        templateId: r.template_id,
        kind: r.kind,
        scheduledFor: r.scheduled_for,
        performedOn: r.performed_on,
        status: r.status,
        hasWorkingSets: (r.workout_session_exercises ?? []).some((e) =>
          (e.workout_sets ?? []).some((set) => !set.is_warmup && set.reps > 0),
        ),
      }));
      const done = (conditioning.data ?? []).map((c) => ({ performedOn: c.performed_on as string }));

      const summaries = Array.from({ length: weeks }, (_, i) =>
        Consistency.summariseWeek(Consistency.addDays(start, 7 * i), today, versions, records, done),
      );
      return Consistency.weekStreak(summaries);
    },
  });
}
