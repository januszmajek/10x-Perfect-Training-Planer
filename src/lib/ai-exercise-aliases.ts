const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

export interface ExerciseIdAliases {
  /** The user prompt with a short alias (e1, e2, ...) in place of each exercise UUID. */
  user: string;
  /** Aliases of the allowed exercise IDs, in the same order. */
  allowedExerciseIds: string[];
  /** Puts the UUIDs back into a completion. An unknown alias stays as it is, so the validators reject it. */
  restore: (content: string) => string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * UUIDs are most of the tokens that the model must write. The aliases exist only in one provider request: the
 * validators, stored events and logs continue to use the UUIDs.
 */
export function aliasExerciseIds(user: string, allowedExerciseIds: readonly string[]): ExerciseIdAliases {
  const aliasById = new Map<string, string>();
  const idByAlias = new Map<string, string>();
  const aliasFor = (id: string) => {
    const existing = aliasById.get(id);
    if (existing) return existing;
    const alias = `e${aliasById.size + 1}`;
    aliasById.set(id, alias);
    idByAlias.set(alias, id);
    return alias;
  };

  return {
    user: user.replace(UUID_PATTERN, aliasFor),
    allowedExerciseIds: allowedExerciseIds.map(aliasFor),
    restore: (content) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(content);
      } catch {
        return content;
      }
      if (!isRecord(parsed) || !Array.isArray(parsed.exercises)) return content;
      for (const item of parsed.exercises as unknown[]) {
        if (!isRecord(item) || typeof item.exerciseId !== "string") continue;
        item.exerciseId = idByAlias.get(item.exerciseId) ?? item.exerciseId;
      }
      return JSON.stringify(parsed);
    },
  };
}
