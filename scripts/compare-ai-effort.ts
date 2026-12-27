/**
 * Compares AI proposals with the default reasoning of the model and with a lower effort.
 * It makes real, paid OpenRouter requests with your own key. It uses invented training histories and no database.
 *
 *   pnpm compare:ai-effort [--pairs 10] [--model z-ai/glm-5.3-flash] [--effort low] [--max-cost 0.5]
 */
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { validateAiProviderKey } from "../src/lib/ai-provider-key-validation.ts";
import { OPENROUTER_WORKOUT_TIMEOUT_MS, parseOpenRouterReasoningEffort } from "../src/lib/openrouter-client.ts";
import {
  buildScenarios,
  COMPARISON_TIMEOUT_MS,
  loadSeededCatalogue,
  runProposal,
  summarize,
  type ComparisonResult,
} from "./ai-effort-comparison.ts";

const print = (line = "") => process.stdout.write(`${line}\n`);
const seconds = (ms: number | null) => (ms === null ? "-" : `${(ms / 1000).toFixed(1)} s`);

function stop(message: string): never {
  print(message);
  process.exit(1);
}

/** Reads one line without showing it. The key stays in memory only. */
function readHidden(label: string): Promise<string> {
  process.stdout.write(label);
  process.stdin.setRawMode(true);
  process.stdin.setEncoding("utf8");
  process.stdin.resume();
  return new Promise((resolve) => {
    let value = "";
    const onData = (chunk: string) => {
      for (const character of chunk) {
        if (character === "\u0003") {
          process.stdin.setRawMode(false);
          stop("\nStopped. No request was sent.");
        }
        if (character === "\r" || character === "\n") {
          process.stdin.off("data", onData);
          process.stdin.pause();
          process.stdin.setRawMode(false);
          print();
          resolve(value);
          return;
        }
        value = character === "\u007f" || character === "\b" ? value.slice(0, -1) : value + character;
      }
    };
    process.stdin.on("data", onData);
  });
}

async function ask(question: string): Promise<string> {
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  // Ctrl+C or Ctrl+D closes the question. Without this, the answer would never arrive.
  const closed = new Promise<string>((resolve) =>
    reader.once("close", () => {
      resolve("q");
    }),
  );
  const answer = await Promise.race([reader.question(question), closed]);
  reader.close();
  return answer.trim().toLowerCase();
}

const { values } = parseArgs({
  options: {
    pairs: { type: "string", default: "10" },
    model: { type: "string", default: "z-ai/glm-5.3-flash" },
    effort: { type: "string", default: "low" },
    "max-cost": { type: "string", default: "0.5" },
  },
});
const pairs = Number(values.pairs);
const maxCost = Number(values["max-cost"]);
const { effort } = parseOpenRouterReasoningEffort(values.effort);
if (!Number.isInteger(pairs) || pairs < 1 || pairs > 50) stop("--pairs must be a whole number from 1 to 50.");
if (!(maxCost > 0)) stop("--max-cost must be more than 0 (US dollars).");
if (!effort) stop("--effort is not a known value. For z-ai/glm-5.3-flash, use low.");
if (!process.stdin.isTTY) stop("Run this in a terminal. The key must be typed or pasted there.");

print(`This sends ${pairs * 2} real requests to OpenRouter, and your OpenRouter account pays for them.`);
print(`Model: ${values.model}. Half use the default of the model, half use the effort "${effort}".`);
print(`It starts no new requests when the reported cost reaches $${maxCost}.`);
print("The training histories are invented. It reads no database and saves nothing.");
if ((await ask('Type "yes" to continue: ')) !== "yes") stop("Stopped. No request was sent.");

const key = validateAiProviderKey(await readHidden("Paste your OpenRouter key (it stays hidden), then press Enter: "));
if (!key.valid) stop("That is not a usable key. No request was sent.");

const catalogue = loadSeededCatalogue();
const names = new Map(catalogue.map(({ id, name }) => [id, name]));
const base: ComparisonResult[] = [];
const lower: ComparisonResult[] = [];
const describe = (result: ComparisonResult) =>
  `${seconds(result.ms).padStart(7)} ${result.outcome}, ${result.reasoningTokens ?? "?"} reasoning tokens` +
  (result.provider ? `, ${result.provider}` : "");

for (const [index, scenario] of buildScenarios(catalogue, pairs).entries()) {
  const request = { apiKey: key.value, model: values.model, scenario, names };
  // Both run at the same time, so a slow moment at OpenRouter affects both.
  const [first, second] = await Promise.all([runProposal(request), runProposal({ ...request, effort })]);
  base.push(first);
  lower.push(second);
  print(`\n${index + 1}/${pairs} (${scenario.label})`);
  print(`  default ${describe(first)}`);
  print(`  ${effort.padEnd(7)} ${describe(second)}`);

  if (first.outcome === "invalid_credential" && second.outcome === "invalid_credential") {
    print("\nOpenRouter rejected the key or the account. Stopped.");
    break;
  }
  if (base.length >= 3 && [...base.slice(-3), ...lower.slice(-3)].every(({ outcome }) => outcome !== "ok")) {
    print("\nThree pairs in a row failed. Stopped, to save your money.");
    break;
  }
  if (summarize([...base, ...lower]).cost >= maxCost) {
    print("\nThe reported cost reached the limit. Stopped.");
    break;
  }
}

// Blind rating: the order is random, and the speed is not shown.
const votes = { default: 0, lower: 0, same: 0 };
const comparable = base.flatMap((first, index) =>
  first.outcome === "ok" && lower[index].outcome === "ok" ? [[first, lower[index]] as const] : [],
);
if (comparable.length > 0) {
  print(`\nNow compare ${comparable.length} pairs of workouts. A and B change places at random.`);
  for (const [index, [first, second]] of comparable.entries()) {
    const defaultIsA = Math.random() < 0.5;
    const [a, b] = defaultIsA ? [first, second] : [second, first];
    print(`\n${index + 1}/${comparable.length}`);
    print(`  A: ${a.exercises.join(", ")}`);
    print(`  B: ${b.exercises.join(", ")}`);
    let answer = "";
    while (!["a", "b", "s", "q"].includes(answer)) answer = await ask("Better? a, b, s (same) or q (stop rating): ");
    if (answer === "q") break;
    if (answer === "s") votes.same += 1;
    else if ((answer === "a") === defaultIsA) votes.default += 1;
    else votes.lower += 1;
  }
}

const left = summarize(base);
const right = summarize(lower);
const limit = OPENROUTER_WORKOUT_TIMEOUT_MS / 1000;
const row = (label: string, first: string | number, second: string | number) => {
  print(`${label.padEnd(38)}${String(first).padStart(12)}${String(second).padStart(12)}`);
};
print("\nResult");
row("", "default", effort);
row("Proposals", left.proposals, right.proposals);
row("Failures that a user of the app sees", left.appFailures, right.appFailures);
row(`  slower than the ${limit} s limit`, left.tooSlow, right.tooSlow);
row("  answer rejected by the app rules", left.invalidAnswers, right.invalidAnswers);
row("Median time of an answer", seconds(left.medianMs), seconds(right.medianMs));
row("Slowest", seconds(left.slowestMs), seconds(right.slowestMs));
row("Median reasoning tokens", left.medianReasoningTokens ?? "-", right.medianReasoningTokens ?? "-");
row("Reported cost", `$${left.cost.toFixed(4)}`, `$${right.cost.toFixed(4)}`);
row("Better workout (your votes)", votes.default, votes.lower);
print(`Same quality: ${votes.same}`);
if (left.unknownCosts + right.unknownCosts > 0)
  print(
    `${left.unknownCosts + right.unknownCosts} requests have no reported cost. Check the OpenRouter activity page.`,
  );
if (lower.some(({ settingRejected }) => settingRejected))
  print(`OpenRouter rejected the effort "${effort}" at least once. Do not use this value for this model.`);
print(`This test waits up to ${COMPARISON_TIMEOUT_MS / 1000} s for an answer. The app stops after ${limit} s.`);
