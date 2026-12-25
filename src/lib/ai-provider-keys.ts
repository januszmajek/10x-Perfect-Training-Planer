import { AI_KEY_ENCRYPTION_KEY_V1, OPENROUTER_MODEL } from "astro:env/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  decryptAiProviderKey,
  encryptAiProviderKey,
  isValidAiProviderKeyRootSecret,
  type EncryptedAiProviderKey,
} from "@/lib/ai-provider-key-crypto";
import { validateAiProviderKey } from "@/lib/ai-provider-key-validation";
import { validateOpenRouterKey } from "@/lib/openrouter-client";
import type { Database } from "@/types/database.types";

const PROVIDER = "openrouter";
const CURRENT_ENCRYPTION_KEY_VERSION = 1;

type CredentialClient = SupabaseClient<Database>;
type AiProviderKeyFailureReason =
  | "invalid_input"
  | "unavailable_encryption"
  | "rejected_key"
  | "validation_unavailable"
  | "unauthenticated"
  | "persistence_failure"
  | "not_configured";
type AiProviderKeyResult<T> = { ok: true; data: T } | { ok: false; reason: AiProviderKeyFailureReason };

export interface MaskedAiProviderKey {
  provider: "openrouter";
  updatedAt: string;
}

function getRootSecret(version: number): string | null {
  if (version !== CURRENT_ENCRYPTION_KEY_VERSION || !isValidAiProviderKeyRootSecret(AI_KEY_ENCRYPTION_KEY_V1)) {
    return null;
  }

  return AI_KEY_ENCRYPTION_KEY_V1 ?? null;
}

export function isAiProviderKeyEncryptionAvailable(): boolean {
  return getRootSecret(CURRENT_ENCRYPTION_KEY_VERSION) !== null;
}

export async function getMaskedAiProviderKey(
  supabase: CredentialClient,
  userId: string | null,
): Promise<AiProviderKeyResult<MaskedAiProviderKey | null>> {
  if (!userId) {
    return { ok: false, reason: "unauthenticated" };
  }

  const { data, error } = await supabase
    .from("ai_provider_keys")
    .select("provider,updated_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    return { ok: false, reason: "persistence_failure" };
  }

  if (!data) {
    return { ok: true, data: null };
  }

  return {
    ok: true,
    data: {
      provider: data.provider,
      updatedAt: data.updated_at,
    },
  };
}

export async function saveAiProviderKey(
  supabase: CredentialClient,
  userId: string | null,
  input: unknown,
): Promise<AiProviderKeyResult<undefined>> {
  if (!userId) {
    return { ok: false, reason: "unauthenticated" };
  }

  const validation = validateAiProviderKey(input);

  if (!validation.valid) {
    return { ok: false, reason: "invalid_input" };
  }

  const providerValidation = await validateOpenRouterKey(validation.value, OPENROUTER_MODEL);

  if (!providerValidation.ok) {
    return { ok: false, reason: providerValidation.code === "rejected" ? "rejected_key" : "validation_unavailable" };
  }

  const rootSecret = getRootSecret(CURRENT_ENCRYPTION_KEY_VERSION);

  if (!rootSecret) {
    return { ok: false, reason: "unavailable_encryption" };
  }

  let encrypted: EncryptedAiProviderKey;

  try {
    encrypted = await encryptAiProviderKey(validation.value, rootSecret, {
      userId,
      provider: PROVIDER,
      encryptionKeyVersion: CURRENT_ENCRYPTION_KEY_VERSION,
    });

    const verifiedPlaintext = await decryptAiProviderKey(encrypted, rootSecret, {
      userId,
      provider: PROVIDER,
      encryptionKeyVersion: CURRENT_ENCRYPTION_KEY_VERSION,
    });

    if (verifiedPlaintext !== validation.value) {
      return { ok: false, reason: "unavailable_encryption" };
    }
  } catch {
    return { ok: false, reason: "unavailable_encryption" };
  }

  const { error } = await supabase.from("ai_provider_keys").upsert(
    {
      user_id: userId,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      encryption_key_version: encrypted.encryptionKeyVersion,
    },
    { onConflict: "user_id" },
  );

  if (error) {
    return { ok: false, reason: "persistence_failure" };
  }

  return { ok: true, data: undefined };
}

export async function removeAiProviderKey(
  supabase: CredentialClient,
  userId: string | null,
): Promise<AiProviderKeyResult<undefined>> {
  if (!userId) {
    return { ok: false, reason: "unauthenticated" };
  }

  const { error } = await supabase.from("ai_provider_keys").delete().eq("user_id", userId);

  if (error) {
    return { ok: false, reason: "persistence_failure" };
  }

  return { ok: true, data: undefined };
}

/** Reads the encrypted key only. The request starts immediately. */
export async function loadStoredAiProviderKey(supabase: CredentialClient, userId: string) {
  return await supabase
    .from("ai_provider_keys")
    .select("provider,ciphertext,iv,encryption_key_version")
    .eq("user_id", userId)
    .maybeSingle();
}

export async function decryptOwnedAiProviderKey(
  userId: string | null,
  storedKey: ReturnType<typeof loadStoredAiProviderKey>,
): Promise<AiProviderKeyResult<string>> {
  if (!userId) {
    return { ok: false, reason: "unauthenticated" };
  }

  const { data, error } = await storedKey;

  if (error) {
    return { ok: false, reason: "persistence_failure" };
  }

  if (!data) {
    return { ok: false, reason: "not_configured" };
  }

  const rootSecret = getRootSecret(data.encryption_key_version);

  if (!rootSecret) {
    return { ok: false, reason: "unavailable_encryption" };
  }

  try {
    const plaintextKey = await decryptAiProviderKey(
      {
        ciphertext: data.ciphertext,
        iv: data.iv,
        encryptionKeyVersion: data.encryption_key_version,
      },
      rootSecret,
      {
        userId,
        provider: data.provider,
        encryptionKeyVersion: data.encryption_key_version,
      },
    );

    return { ok: true, data: plaintextKey };
  } catch {
    return { ok: false, reason: "unavailable_encryption" };
  }
}
