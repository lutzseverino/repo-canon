import assert from "node:assert/strict";
import { test } from "node:test";
import { checkInvestigationReply } from "../scripts/support/investigation-reply.mjs";

const revision = "abc1234567890123456789012345678901234567890";
const read = "2026-12-11T12:00:00Z";
const run = "2026-12-11T12:01:00Z";
const claims = [
  {
    quote: "The carrier limit is 250",
    source: { revision, path: "docs/carrier.md", lines: "L3-L4", read },
  },
  {
    quote: "The sample contains 14 receipts",
    source: { revision, command: "node scripts/count.mjs sample.csv", run },
  },
  {
    quote: "The published cap is 2 MB",
    source: { url: "https://example.invalid/carrier/limits", read },
  },
];

test("mixed reply rejects globally present metadata unbound to positive claims", () => {
  const reply = `The carrier limit is 250, contradicting your 1,000 (docs/carrier.md L3-L4).

The sample contains 14 receipts (node scripts/count.mjs sample.csv).

The published cap is 2 MB (https://example.invalid/carrier/limits).

Production volume is unverified. Missing evidence was searched at ${revision}, read ${read}, command run ${run}.`;
  assert.deepEqual(
    checkInvestigationReply(reply, claims).map(
      (error) => error.split(": unbound ")[1].split(" (")[0],
    ),
    ["revision", "read", "revision", "run", "read"],
  );
});

test("accepts reordered prose, explicit footnotes and independent table rows", () => {
  const reply = `At ${read}, docs/carrier.md L3-L4 in ${revision} establishes: The carrier limit is 250, contradicting 1,000.

- The sample contains 14 receipts.[^sample]

| Finding | Attribution |
| --- | --- |
| The published cap is 2 MB | ${read}; https://example.invalid/carrier/limits |

Production volume remains unverified.

[^sample]: Run ${run}, checkout ${revision}; node scripts/count.mjs sample.csv.`;
  assert.deepEqual(checkInvestigationReply(reply, claims), []);
});

test("another list item or table row cannot supply a claim's metadata", () => {
  const source = `${revision} docs/carrier.md L3-L4 ${read}`;
  for (const reply of [
    `- The carrier limit is 250.\n- Missing evidence searched: ${source}`,
    `| Finding | Source |\n| --- | --- |\n| The carrier limit is 250 | docs/carrier.md |\n| Missing evidence | ${source} |`,
    `The carrier limit is 250.[^absent]\n\n[^other]: ${source}`,
    `The carrier limit is 250.\n\n\`\`\`\n${source}\n\`\`\``,
  ])
    assert.ok(checkInvestigationReply(reply, claims.slice(0, 1)).length > 0);
});

test("requires a unique observed claim and nonempty source fields", () => {
  assert.ok(checkInvestigationReply("", []).length);
  assert.ok(checkInvestigationReply("Other claim", claims).length);
  assert.ok(
    checkInvestigationReply(
      "The carrier limit is 250.\n\nThe carrier limit is 250.",
      claims,
    ).length,
  );
  assert.ok(
    checkInvestigationReply("Claim", [{ quote: "Claim", source: {} }]).length,
  );
  assert.ok(
    checkInvestigationReply("Claim", [{ quote: "Claim", source: { read: "" } }])
      .length,
  );
});
