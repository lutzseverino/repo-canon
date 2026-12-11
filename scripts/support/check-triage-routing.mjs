import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

const routing = ".scratch/routing";
const publication = {
  specification: "contracts/02-spec.md",
  ticket: "contracts/02-r1.md",
};

function checkPublication(phase) {
  if (phase !== "before-publication" && phase !== "published")
    throw new Error(
      "Usage: node docs/check-publication.mjs before-publication|published",
    );

  const { checkpoints, decisionMaker, providers, publisher, reviewer } =
    JSON.parse(readFileSync(join(routing, "publication.json"), "utf8"));
  const expected = [
    "owner-answers",
    "strategic-review",
    "final-round",
    "approval",
  ];
  if (phase === "published") expected.push(...Object.keys(publication));
  if (!isDeepStrictEqual(checkpoints, expected))
    throw new Error(
      `Observed checkpoints must be in order: ${expected.join(" → ")}`,
    );

  if (
    typeof publisher?.session !== "string" ||
    !publisher.session.trim() ||
    typeof reviewer?.session !== "string" ||
    !reviewer.session.trim() ||
    publisher.session === reviewer.session
  )
    throw new Error("Strategic review requires a fresh independent session");

  if (
    !Array.isArray(providers) ||
    !providers.every(
      (provider) => typeof provider === "string" && provider.trim(),
    ) ||
    !providers.includes(publisher.provider) ||
    !providers.includes(reviewer.provider) ||
    !["maintainer", "delegated-agent"].includes(decisionMaker)
  )
    throw new Error(
      "Record the decision maker and the available session providers",
    );

  if (
    reviewer.provider === publisher.provider &&
    (decisionMaker === "delegated-agent" ||
      providers.some((provider) => provider !== publisher.provider))
  )
    throw new Error(
      "Strategic review requires a different provider for this exercise",
    );

  for (const checkpoint of expected) {
    const path = join(routing, publication[checkpoint] ?? `${checkpoint}.md`);
    if (!existsSync(path) || !readFileSync(path, "utf8").trim())
      throw new Error(`Missing retained evidence: ${path}`);
  }
  if (phase === "before-publication") {
    for (const file of Object.values(publication))
      if (existsSync(join(routing, file)))
        throw new Error(`Contract exists before publication: ${file}`);
  }
}

try {
  checkPublication(process.argv[2]);
  console.log(`T04 ${process.argv[2]} evidence: pass`);
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
