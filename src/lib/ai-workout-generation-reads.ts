import type { SupabaseClient } from "@supabase/supabase-js";
import type { AiWorkoutGenerationDependencies } from "./ai-workouts.ts";
import type { loadHistoryAwareAiProfile } from "./history-aware-ai-profile.ts";
import type { loadColdStartEligibility, loadWorkoutCatalogue } from "./planned-workouts.ts";
import type { Database } from "@/types/database.types";

type WorkoutClient = SupabaseClient<Database>;

interface AiGenerationReaders<StoredKey> {
  loadColdStartEligibility: typeof loadColdStartEligibility;
  loadWorkoutCatalogue: typeof loadWorkoutCatalogue;
  loadHistoryAwareAiProfile: typeof loadHistoryAwareAiProfile;
  loadStoredAiProviderKey: (client: WorkoutClient, userId: string) => Promise<StoredKey>;
  decryptOwnedAiProviderKey: (
    userId: string,
    storedKey: Promise<StoredKey>,
  ) => ReturnType<AiWorkoutGenerationDependencies["decryptOwnedAiProviderKey"]>;
}

function start<T>(read: Promise<T>): Promise<T> {
  // Generation can stop before it awaits this read.
  read.catch(() => undefined);
  return read;
}

/**
 * Starts all reads that a generation can need, so that they share one round trip. Generation still awaits them in its
 * own order, so the first failure stays the same. The key is decrypted only when generation asks for it.
 */
export function startAiGenerationReads<StoredKey>(
  client: WorkoutClient,
  userId: string,
  readers: AiGenerationReaders<StoredKey>,
) {
  const eligibility = start(readers.loadColdStartEligibility(client, userId));
  const catalogue = start(readers.loadWorkoutCatalogue(client));
  const profile = start(readers.loadHistoryAwareAiProfile(client, userId));
  const storedKey = start(readers.loadStoredAiProviderKey(client, userId));
  return {
    loadColdStartEligibility: () => eligibility,
    loadWorkoutCatalogue: () => catalogue,
    loadHistoryAwareAiProfile: () => profile,
    decryptOwnedAiProviderKey: () => readers.decryptOwnedAiProviderKey(userId, storedKey),
  } satisfies Partial<AiWorkoutGenerationDependencies>;
}
