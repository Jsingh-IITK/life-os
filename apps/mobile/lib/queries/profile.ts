import { useQuery } from '@tanstack/react-query';

import { useUserId } from '@/lib/auth/session';
import { queryKeys } from '@/lib/queries/keys';
import { supabase } from '@/lib/supabase';

export interface Profile {
  /** Null when the user never set one. Never derived from the email address. */
  displayName: string | null;
}

export function useProfile() {
  const userId = useUserId();

  return useQuery({
    queryKey: queryKeys.profile(userId ?? 'anonymous'),
    enabled: userId !== null,
    queryFn: async (): Promise<Profile> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('display_name')
        .maybeSingle();
      if (error) throw new Error(error.message);
      const name = (data?.display_name as string | null | undefined)?.trim();
      return { displayName: name ? name : null };
    },
  });
}

/** "Good evening, Jyoti", or just "Good evening" when there is no name. */
export function greetingFor(displayName: string | null | undefined, now: Date = new Date()): string {
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return displayName ? `${greeting}, ${displayName}` : greeting;
}
