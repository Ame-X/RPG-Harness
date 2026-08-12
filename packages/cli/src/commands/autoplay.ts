import { emptyVisualState, runLoop } from "@rpg-harness/engine";
import type { Output, VisualState } from "@rpg-harness/engine";
import { loadGame } from "../loader";
import { diffVisualLines } from "../presenters/visualSummary";
import { personaDescriptions, personas } from "../test/personas";

interface Args {
  gameDir: string;
  persona: string;
  verbose: boolean;
  maxSteps: number;
  seed?: number;
}

export async function autoplayCommand(args: Args): Promise<void> {
  const game = await loadGame(args.gameDir);
  const persona = personas[args.persona];
  if (!persona) {
    process.stderr.write(
      `Unknown persona: ${args.persona}\n\nAvailable personas:\n`,
    );
    for (const [name, desc] of Object.entries(personaDescriptions)) {
      process.stderr.write(`  ${name.padEnd(10)} — ${desc}\n`);
    }
    process.exit(2);
  }
  if (args.seed !== undefined) {
    let s = args.seed;
    Math.random = () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  }

  process.stderr.write(
    `\n=== autoplay: ${game.title} (persona: ${args.persona}) ===\n\n`,
  );

  const assetMap = new Map((game.assets ?? []).map((a) => [a.path, a]));
  // Closure-tracked previous visual state so we only emit framing
  // lines on *changes* — without this every dialogue/narration that
  // carries an unchanged visualState would re-print the same banner.
  let prevVisuals: VisualState = emptyVisualState();

  const result = await runLoop(game, undefined, persona, {
    maxSteps: args.maxSteps,
    onStep: args.verbose
      ? (entry) => {
          const nextVisuals = entry.output.visualState;
          if (nextVisuals) {
            for (const line of diffVisualLines(
              prevVisuals,
              nextVisuals,
              assetMap,
            )) {
              process.stderr.write("  " + line + "\n");
            }
            // Snapshot: the engine mutates state.baseline.visuals
            // in place, so without a deep copy `prevVisuals` would
            // point to the same live object as `nextVisuals` and
            // future diffs would always be empty.
            prevVisuals = {
              bg: nextVisuals.bg,
              portraits: { ...nextVisuals.portraits },
              cg: nextVisuals.cg,
            };
          }
          const line = formatOutput(entry.output);
          if (line) process.stderr.write(line + "\n");
        }
      : undefined,
  });

  process.stderr.write(
    `\n=== done: ${result.reason} in ${result.trace.length} steps ===\n`,
  );
  if (result.error) process.stderr.write(`error: ${result.error}\n`);

  const ending = findEnding(
    result.finalState as { baseline: { completionOrder: string[] } },
  );
  if (ending) process.stderr.write(`ending: ${ending}\n`);
  if (result.reason === "max-steps" && !ending) {
    const tip =
      args.persona === "extractor"
        ? "tip: extractor on sengoku-raid often hits max-steps in a flee/rest loop. " +
          "Try --persona delver or `bun run autoplay` to push combat/deeper maps; " +
          "named ending_* scripts still need bond/pulse progress.\n"
        : "tip: max-steps with no ending. On sengoku-raid, named ending_* scripts " +
          "need bond/pulse progress (see game fixtures); extractor is a flee-fuzz " +
          "persona, delver pushes combat (`bun run autoplay`).\n";
    process.stderr.write(tip);
  }

  process.stdout.write(
    JSON.stringify({
      reason: result.reason,
      steps: result.trace.length,
      finalState: result.finalState,
      ending,
    }) + "\n",
  );
}

function findEnding(state: {
  baseline: { completionOrder: string[] };
}): string | null {
  const completed = state.baseline.completionOrder;
  for (let i = completed.length - 1; i >= 0; i--) {
    const id = completed[i];
    // Classic VN scaffolds use 005–009; sengoku-raid uses ending_*.
    if (id && (/^00[5-9]/.test(id) || id.startsWith("ending_"))) return id;
  }
  return null;
}

function formatOutput(o: Output): string | null {
  switch (o.type) {
    case "narration":
      return `  ${o.text}`;
    case "dialogue":
      return `  ${o.speakerName}: 「${o.text}」`;
    case "choice":
      return (
        `  ? ${o.prompt ?? ""}\n` +
        o.options
          .map(
            (opt, i) =>
              `    ${i + 1}. ${opt.text}${
                opt.available ? "" : "  (locked)"
              }`,
          )
          .join("\n")
      );
    case "scriptComplete":
      return `  ─── ${o.completedId ?? "(start)"} ─── next: ${
        o.nextAvailable.map((s) => s.id).join(", ") || "(none)"
      }`;
    case "hubMenu": {
      const s = o.snapshot;
      const stats = s.stats.map((st) => `${st.name}:${st.value}`).join(" ");
      const acts = s.activities
        .map(
          (a, i) =>
            `${i + 1}. ${a.title}${a.available ? "" : " (locked)"}`,
        )
        .join("  ");
      return `  [Day ${s.day} · ${s.slotName}]  ${stats}\n    ${acts}`;
    }
    case "gameEnd":
      return `  ═══ GAME END ═══${o.reason ? ` (${o.reason})` : ""}`;
    case "clear":
      return `  ─── scene ───`;
  }
}
