import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

type SessionClient = SupabaseClient<Database>;

export interface SessionCheck {
  /** Comes from the unverified access token. Use it only to start RLS-protected reads. */
  claimedUserId: string;
  /** Resolves to the user that the Auth server confirmed, or to null. */
  user: Promise<User | null>;
}

function readSubject(accessToken: string): string | null {
  try {
    const payload = accessToken.split(".")[1].replaceAll("-", "+").replaceAll("_", "/");
    const claims = JSON.parse(atob(payload)) as { sub?: unknown };
    return typeof claims.sub === "string" ? claims.sub : null;
  } catch {
    return null;
  }
}

/** Starts the Auth server check of this request without waiting for its answer. Returns null without a session. */
export async function startSessionCheck(client: SessionClient): Promise<SessionCheck | null> {
  // This refreshes an expired token and its cookies first, so the check and all reads use the same new token.
  const session = await client.auth.getSession().then(
    ({ data }) => data.session,
    async () => {
      // `getSession` throws for a damaged session. `getUser` handles it: it finds no user and removes the cookies.
      await client.auth.getUser();
      return null;
    },
  );
  const claimedUserId = session && readSubject(session.access_token);
  if (!claimedUserId) return null;

  // With an explicit token, the Auth client does not hold the lock that the parallel reads need.
  const user = client.auth
    .getUser(session.access_token)
    .then(({ data }) => (data.user?.id === claimedUserId ? data.user : null));
  // The page can fail before it awaits the check.
  user.catch(() => undefined);
  return { claimedUserId, user };
}

/**
 * Starts `load` while the Auth server checks the session, but returns its data only for a confirmed user. Returns null
 * for any other result, without waiting for `load`.
 */
export async function loadForVerifiedUser<T>(
  locals: Pick<App.Locals, "supabase" | "user" | "sessionCheck">,
  load: (client: SessionClient, userId: string) => Promise<T>,
): Promise<{ user: User; data: T } | null> {
  const { supabase, sessionCheck } = locals;
  const userId = sessionCheck?.claimedUserId ?? locals.user?.id;
  if (!supabase || !userId) return null;

  const data = load(supabase, userId);
  // An unconfirmed user must get the sign-in page, not an error from a read that was started too early.
  data.catch(() => undefined);
  const user = sessionCheck ? await sessionCheck.user : locals.user;
  return user ? { user, data: await data } : null;
}
