import type { SupabaseClient } from "@supabase/supabase-js";
import { getMaskedAiProviderKey } from "@/lib/ai-provider-keys";
import { loadAiExercisePreferences } from "@/lib/history-aware-ai-profile";
import { loadWorkoutBuilderData } from "@/lib/manual-workouts";
import { loadCurrentPlannedWorkout } from "@/lib/planned-workouts";
import { createEarlyReadClient } from "@/lib/supabase";
import { loadHistoryWithMuscleOptions } from "@/lib/workout-history";
import type { Database } from "@/types/database.types";

type ReadClient = SupabaseClient<Database>;

/**
 * The data of each signed-in page. The middleware starts these reads while the Auth server checks the session.
 * With the Auth call, /workouts/new makes 6 calls at the same time. Cloudflare Workers queues a seventh.
 */
const PAGE_READS = {
  "/dashboard": (client: ReadClient, userId: string) => loadCurrentPlannedWorkout(client, userId),
  "/account": (client: ReadClient, userId: string) => getMaskedAiProviderKey(client, userId),
  "/workouts/new": (client: ReadClient, userId: string) =>
    Promise.all([
      loadWorkoutBuilderData(client, userId),
      getMaskedAiProviderKey(client, userId),
      loadAiExercisePreferences(client, userId),
    ]),
  "/workouts/edit": (client: ReadClient, userId: string) => loadWorkoutBuilderData(client, userId),
  "/workouts/session": (client: ReadClient, userId: string) => loadWorkoutBuilderData(client, userId),
  "/history": (client: ReadClient, userId: string, url: URL) =>
    loadHistoryWithMuscleOptions(client, userId, url.searchParams, false),
};

type PagePath = keyof typeof PAGE_READS;
type PageData<Path extends PagePath> = Awaited<ReturnType<(typeof PAGE_READS)[Path]>>;

export interface StartedPageRead {
  path: PagePath;
  /** Comes from the token before the Auth server confirmed it. */
  userId: string;
  data: Promise<unknown>;
  cancel: () => void;
}

export function hasPageRead(pathname: string): pathname is PagePath {
  return Object.hasOwn(PAGE_READS, pathname);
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

/** Starts the reads of a page. The caller must cancel them unless the Auth server confirms the same user. */
export function startPageRead(path: PagePath, url: URL, accessToken: string): StartedPageRead | null {
  const userId = readSubject(accessToken);
  const controller = new AbortController();
  const client = userId && createEarlyReadClient(accessToken, controller.signal);
  if (!client) return null;

  const data = PAGE_READS[path](client, userId, url);
  // Nothing awaits a cancelled read.
  data.catch(() => undefined);
  return {
    path,
    userId,
    data,
    cancel: () => {
      controller.abort();
    },
  };
}

/** Returns the data of a page: from the reads that the middleware started, or from new reads. */
export async function loadPageData<Path extends PagePath>(
  path: Path,
  started: StartedPageRead | null,
  client: ReadClient,
  userId: string,
  url: URL,
): Promise<PageData<Path>> {
  const data =
    started?.path === path && started.userId === userId ? started.data : PAGE_READS[path](client, userId, url);
  return (await data) as PageData<Path>;
}
