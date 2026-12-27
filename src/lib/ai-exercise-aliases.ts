const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

export interface ExerciseIdAliases {
  /** The user prompt with a short alias in place of each exercise UUID. */
  user: string;
  /** Always e1, e2, ... in this order, one for each allowed exercise. */
  allowedExerciseIds: string[];
  /** Puts the UUIDs back into a completion. An unknown alias stays as it is, so the validators reject it. */
  restore: (content: string) => string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * AI providers compile each new response schema before the model starts, and keep it for later requests. With UUIDs,
 * almost every request has a new schema. With these aliases, the schema depends only on the number of exercises.
 * UUIDs are also most of the tokens that the model must write. The aliases exist only in one provider request: the
 * validators, stored events and logs continue to use the UUIDs.
 */
export function aliasExerciseIds(user: string, allowedExerciseIds: readonly string[]): ExerciseIdAliases {
  const allowed = new Set(allowedExerciseIds);
  const aliasById = new Map<string, string>();
  const idByAlias = new Map<string, string>();
  let fixedCount = 0;
  const aliasFor = (id: string) => {
    const existing = aliasById.get(id);
    if (existing) return existing;
    // An exercise that the model must not return gets another prefix, so it does not change the allowed aliases.
    const alias = allowed.has(id) ? `e${idByAlias.size + 1}` : `fixed${++fixedCount}`;
    aliasById.set(id, alias);
    if (allowed.has(id)) idByAlias.set(alias, id);
    return alias;
  };

  const aliasedUser = user.replace(UUID_PATTERN, aliasFor);
  allowedExerciseIds.forEach(aliasFor);

  return {
    user: aliasedUser,
    allowedExerciseIds: [...idByAlias.keys()],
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
