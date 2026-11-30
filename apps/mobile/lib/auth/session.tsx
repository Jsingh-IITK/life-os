import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { AppState, Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

/**
 * A stored session can be dead on the server: signed out on another device,
 * password changed, refresh token revoked. getSession() only reads storage,
 * so the app would look signed in while every request fails with 401. Ask the
 * server; if it says the session is gone, drop it locally so the user lands
 * on sign-in. A network failure proves nothing: being offline must never sign
 * you out.
 */
export async function dropSessionIfRevoked(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return false;
  const { error } = await supabase.auth.getUser();
  if (!error) return false;
  const status = (error as { status?: number }).status;
  const code = (error as { code?: string }).code;
  const revoked =
    status === 401 ||
    status === 403 ||
    code === 'session_not_found' ||
    code === 'refresh_token_not_found' ||
    code === 'user_not_found' ||
    code === 'bad_jwt';
  if (revoked) await supabase.auth.signOut({ scope: 'local' });
  return revoked;
}

/**
 * Session state for the whole app.
 *
 * `loading` is deliberately distinct from "no session": during the first tick
 * the stored session has not been read yet, and treating that as signed-out
 * bounces an already-authenticated user to the sign-in screen on every launch.
 */
interface SessionState {
  session: Session | null;
  loading: boolean;
}

const SessionContext = createContext<SessionState>({ session: null, loading: true });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ session: null, loading: true });

  useEffect(() => {
    let active = true;

    // Restore whatever is in storage before subscribing, so the first paint
    // already reflects a persisted session.
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setState({ session: data.session, loading: false });
      })
      .catch(() => {
        // A failure to read storage is not a session; proceed as signed out
        // rather than leaving the app stuck behind a loading overlay.
        if (active) setState({ session: null, loading: false });
      });

    // Bounded wait. If storage never answers — a wedged adapter, a blocked
    // origin — the app must still become usable rather than sitting on the
    // splash forever. Signing in again is a far better failure than a page
    // that never resolves.
    const timeout = setTimeout(() => {
      if (active) setState((prev) => (prev.loading ? { ...prev, loading: false } : prev));
    }, 5000);

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      // Covers sign-in, sign-out, token refresh and user updates.
      setState({ session, loading: false });
    });

    // Check with the server at launch and whenever the app comes back to the
    // foreground: that is when a session ended elsewhere would surface.
    const check = () => void dropSessionIfRevoked().catch(() => {});
    check();
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') check();
    });
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    const isBrowser = Platform.OS === 'web' && typeof document !== 'undefined';
    if (isBrowser) document.addEventListener('visibilitychange', onVisible);

    return () => {
      active = false;
      clearTimeout(timeout);
      subscription.subscription.unsubscribe();
      appState.remove();
      if (isBrowser) document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const value = useMemo(() => state, [state]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  return useContext(SessionContext);
}

/** The signed-in user's id, or null. Never read a user id from anywhere else. */
export function useUserId(): string | null {
  return useSession().session?.user.id ?? null;
}
