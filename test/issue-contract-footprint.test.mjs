import { issueContractFacts as issueContractResult } from "./helpers/contract-facts.mjs";
// A direct contract's footprint and the supersession refusal (ADR 0045): the
// validator parses `Supersedes:`, `Adds:` and `Deletes:`, shows the adds and
// deletes tally, and, with the `triage` readiness command, refuses readiness
// to a specification while an open issue it supersedes has no fate.
import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import {
  contractFootprint,
  supersededWithoutFate,
} from "../vendor/repo-canon/validate-issue-contract.mjs";
import { decideIssueContract } from "./helpers/contract-decision.mjs";
import { contractWorld, worldRepository } from "./helpers/contract-world.mjs";
import { installedValidator } from "./helpers/installed-validator.mjs";
import {
  approvedTicketFeedback,
  bot,
  createdWithReadiness,
  neutralEvent,
  publishedState,
  readinessReview,
  repository,
  role,
  specificationBody,
  ticketBody,
} from "./helpers/issue-contracts.mjs";

const fields = (supersedes, adds = "none", deletes = "none") =>
  `\n\nSupersedes: ${supersedes}\nAdds: ${adds}\nDeletes: ${deletes}`;

test("the footprint fields are parsed from rendered prose", () => {
  const footprint = contractFootprint(
    `${ticketBody}\n\n**Supersedes:** ADR 0040, #12; other/name#3, other/name ADR 11, https://github.com/a/b/issues/9\nAdds: label \`state:carried\`; configuration key \`runKinds.release\`.\nDeletes: none\n\n\`\`\`md\nAdds: an example\n\`\`\`\n\n> Deletes: a quotation\n\n<!-- Supersedes: #99 -->`,
    repository,
  );
  assert.deepEqual(footprint, {
    known: true,
    missing: [],
    supersedes: {
      issues: [
        { repository, number: 12 },
        { repository: "other/name", number: 3 },
        { repository: "a/b", number: 9 },
      ],
      adrs: [
        { repository, number: 40 },
        { repository: "other/name", number: 11 },
      ],
    },
    adds: ["label state:carried", "configuration key runKinds.release"],
    deletes: [],
    errors: [],
  });
});

test("scanning long Supersedes prose preserves references within a linear CPU budget", (t) => {
  const parse = (word) =>
    contractFootprint(
      `${ticketBody}${fields(
        `${word} #12, other/name#3, https://github.com/a/b/issues/9, ` +
          `adr-0040, other/name aDr 11, ADRs 0046, 0047 and 0048; ${word}/name follows`,
        "label `state:carried`",
        "old.md",
      )}`,
      repository,
    );
  const expected = parse("word");
  assert.deepEqual(expected.supersedes, {
    issues: [
      { repository, number: 12 },
      { repository: "other/name", number: 3 },
      { repository: "a/b", number: 9 },
    ],
    adrs: [
      { repository, number: 40 },
      { repository: "other/name", number: 11 },
      { repository, number: 46 },
      { repository, number: 47 },
      { repository, number: 48 },
    ],
  });
  assert.equal(expected.errors.length, 1);

  const timings = [];
  for (const length of [8_000, 16_000, 32_000, 64_000]) {
    const word = "a".repeat(length);
    const start = process.cpuUsage();
    const footprint = parse(word);
    const { user, system } = process.cpuUsage(start);
    const microseconds = user + system;
    assert.deepEqual(footprint, expected);
    timings.push({ length, microseconds });
    t.diagnostic(
      `${length} characters per token: ${(microseconds / 1000).toFixed(1)} ms CPU`,
    );
  }
  for (const { length, microseconds } of timings) {
    // Include fixed Markdown parsing overhead and headroom for slower CI CPUs.
    assert.ok(
      microseconds < 100_000 + 5 * length,
      `${length} characters per token exceeded the CPU budget`,
    );
  }
});

for (const field of ["Supersedes", "Adds", "Deletes"]) {
  test(`scanning long punctuation in ${field} preserves the footprint within a linear CPU budget`, (t) => {
    const timings = [];
    for (const length of [8_000, 16_000, 32_000, 64_001]) {
      const word = `${".".repeat(length)}x`;
      const body = fields(
        field === "Supersedes" ? `${word} #12` : "#12",
        field === "Adds" ? word : "label state:carried",
        field === "Deletes" ? word : "an old step",
      );
      const start = process.cpuUsage();
      const footprint = contractFootprint(body, repository);
      const { user, system } = process.cpuUsage(start);
      const microseconds = user + system;
      assert.deepEqual(footprint, {
        known: true,
        missing: [],
        supersedes: { issues: [{ repository, number: 12 }], adrs: [] },
        adds: [field === "Adds" ? word : "label state:carried"],
        deletes: [field === "Deletes" ? word : "an old step"],
        errors: [],
      });
      timings.push({ length, microseconds });
      t.diagnostic(
        `${length} periods: ${(microseconds / 1000).toFixed(1)} ms CPU`,
      );
    }
    for (const { length, microseconds } of timings) {
      // Include fixed Markdown parsing overhead and headroom for slower CI CPUs.
      assert.ok(
        microseconds < 100_000 + 5 * length,
        `${length} periods in ${field} exceeded the CPU budget`,
      );
    }
  });
}

test("the footprint recognizes wrapped paths and preserves punctuation in its values", () => {
  const footprint = contractFootprint(
    fields(
      "(src/package-name.v2.mjs) and ADR 0045",
      '["docs/guides/"]!?; README.md!!!; "draft!?notes.md"; ...; A.B feature',
      "'./docs/old-guide/'!; adapters and version 1.2",
    ),
    repository,
  );
  assert.deepEqual(footprint, {
    known: true,
    missing: [],
    supersedes: { issues: [], adrs: [{ repository, number: 45 }] },
    adds: [
      '["docs/guides/"]!?',
      "README.md!!!",
      '"draft!?notes.md"',
      "..",
      "A.B feature",
    ],
    deletes: ["'./docs/old-guide/'!", "adapters and version 1.2"],
    errors: [
      "Name ADRs and issues in `Supersedes:` by id, never by file path: `(src/package-name.v2.mjs) and ADR 0045`.",
      'Name durable surfaces in `Adds:`, never file paths: `["docs/guides/"]!?`.',
      "Name durable surfaces in `Adds:`, never file paths: `README.md!!!`.",
      "Name durable surfaces in `Deletes:`, never file paths: `'./docs/old-guide/'!`.",
    ],
  });
});

test("adjacent references keep their original boundaries and qualifier precedence", () => {
  const footprint = contractFootprint(
    fields(
      "`outer/inner-name/repo#17`, `outer/inner/repo ADR-0049`, " +
        "`ADR50/repo#18`, `ADR51.foo/bar ADR52`, `outer/ADR60-tail/name#31`, " +
        "`prefixHTTPS://github.com/a/b/issues/20`, `#21`",
    ),
    repository,
  );
  assert.deepEqual(footprint.supersedes, {
    issues: [
      { repository: "name/repo", number: 17 },
      { repository: "ADR50/repo", number: 18 },
      { repository: "tail/name", number: 31 },
      { repository: "a/b", number: 20 },
      { repository, number: 21 },
    ],
    adrs: [
      { repository: "inner/repo", number: 49 },
      { repository: "ADR51.foo/bar", number: 52 },
      { repository, number: 60 },
    ],
  });
});

test("a contract without the footprint fields has an unknown footprint", () => {
  const footprint = contractFootprint(
    `${ticketBody}\n\nAdds: label \`state:carried\``,
    repository,
  );
  assert.equal(footprint.known, false);
  assert.deepEqual(footprint.missing, ["Supersedes", "Deletes"]);
  assert.deepEqual(contractFootprint(ticketBody, repository).missing, [
    "Supersedes",
    "Adds",
    "Deletes",
  ]);
});

test("prose, repeated and code-quoted field lines keep the footprint readable", () => {
  const footprint = (lines) =>
    contractFootprint(`${ticketBody}\n\n${lines}`, repository);
  const prose = footprint(
    "- `Supersedes:`, holding ADR and issue ids;\n- `Adds:` and `Deletes:`, each holding durable surfaces.\n\nSupersedes: #888's broad wake behavior, and other/name#784's removal only; their correctness remains. No ADR is superseded.\n**Adds:** a\n\n**Adds:** b; c\n\nDeletes: `now.md` prose above its first section",
  );
  assert.deepEqual(prose.supersedes, {
    issues: [
      { repository, number: 888 },
      { repository: "other/name", number: 784 },
    ],
    adrs: [],
  });
  assert.deepEqual(prose.adds, ["a", "b", "c"]);
  assert.deepEqual(prose.errors, [
    "Name durable surfaces in `Deletes:`, never file paths: `now.md prose above its first section`.",
  ]);
  for (const supersedes of [
    "None. Implements ADRs 0040 and 0046; it replaces no ADR or other issue.",
    "none; closed #1087 delivered only the unneeded-read exception",
    "the owner's reservation of every close-or-hold disposition",
  ]) {
    const parsed = footprint(
      `Supersedes: ${supersedes}\nAdds: none\nDeletes: none`,
    );
    assert.deepEqual(parsed.supersedes, { issues: [], adrs: [] }, supersedes);
    assert.deepEqual(parsed.errors, [], supersedes);
  }
  assert.deepEqual(
    footprint(
      "Supersedes: ADRs 0040 and 0046, other/name adr 11\nAdds: none\nDeletes: none",
    ).supersedes.adrs,
    [
      { repository, number: 40 },
      { repository, number: 46 },
      { repository: "other/name", number: 11 },
    ],
  );
});

test("a malformed footprint refuses a new readiness grant without a structural error", () => {
  const created = createdWithReadiness({ run: "opened" });
  created.issue.body = `${ticketBody}${fields(
    "ADR 0040, docs/adr/0040-watch.md",
    "`scripts/read-set.mjs`; skill `orchestrate`",
    "docs/adr/; CONTRIBUTING.md",
  )}`;
  created.event.issue.body = created.issue.body;
  const decision = decideIssueContract({
    ...created,
    repository,
    event: neutralEvent(created.event),
    blockedBy: [],
    parent: null,
    bodyRevision: { id: "ISSUE_42", lastEditedAt: null },
  });
  assert.deepEqual(decision.removeLabels, []);
  const state = publishedState(decision.feedback.body);
  assert.equal(state.status, "awaiting-review");
  for (const item of [
    "docs/adr/0040-watch.md",
    "scripts/read-set.mjs",
    "docs/adr/",
    "CONTRIBUTING.md",
  ]) {
    assert.ok(state.rejectionReason.includes(`\`${item}\``), item);
    assert.ok(decision.feedback.body.includes(`\`${item}\``), item);
  }
  assert.ok(!state.rejectionReason.includes("orchestrate"));
});

test("an approved ready contract keeps readiness with a footprint it would now refuse", () => {
  const issue = {
    number: 42,
    node_id: "ISSUE_42",
    state: "open",
    body: `${ticketBody}\n\n**Deletes:**\n\n- an old step\n\nSupersedes: #888's broad behavior\nAdds: a\nDeletes: \`now.md\` prose`,
    labels: [{ name: "state:ready" }],
    user: { login: "maintainer" },
  };
  const decision = decideIssueContract({
    repository,
    issue,
    comments: [
      { ...approvedTicketFeedback(issue), updated_at: "2026-09-14T16:59:00Z" },
    ],
    blockedBy: [],
    parent: null,
    bodyRevision: { id: "ISSUE_42", lastEditedAt: null },
    issueEvents: [readinessReview],
    permissions: { maintainer: role("admin") },
    event: neutralEvent({
      action: "edited",
      issue: { number: 42 },
      sender: { login: "maintainer" },
    }),
  });
  assert.equal(decision.exitCode, 0);
  assert.deepEqual(decision.removeLabels ?? [], []);
  assert.deepEqual(decision.addLabels ?? [], []);
  assert.equal(publishedState(decision.feedback.body).status, "approved");
});

test("the result shows adds against deletes and lists unknown footprints", () => {
  const snapshot = (body, tickets) => {
    const issue = { number: 42, state: "open", body, labels: [] };
    return {
      repository,
      issue,
      comments: [],
      blockedBy: [],
      parent: null,
      bodyRevision: { id: "ISSUE_42", lastEditedAt: null },
      issueEvents: [],
      event: neutralEvent({
        action: "reopened",
        issue: { number: 42 },
        sender: { login: "reporter" },
      }),
      tickets,
    };
  };
  const ticket = decideIssueContract(
    snapshot(`${ticketBody}${fields("none", "a; b", "c")}`),
  );
  assert.match(
    ticket.feedback.body,
    /\nFootprint: 2 adds against 1 delete, shown and never gated\.$/m,
  );
  for (const suffix of ["", "\n\nAdds: label `state:carried`"]) {
    const unknown = decideIssueContract(snapshot(`${ticketBody}${suffix}`));
    assert.match(
      unknown.feedback.body,
      /\nFootprint: unknown, without `Supersedes:`, `Adds:` and `Deletes:` lines\.$/m,
    );
  }
  for (const { suffix, tally, correction } of [
    {
      suffix: fields("none", "none", "`docs/old.md`"),
      tally: "0 adds against 1 delete",
      correction: /`docs\/old\.md`/,
    },
    {
      suffix: fields("none", "none", ""),
      tally: "0 adds against 0 deletes",
      correction: /Complete `Deletes:`/,
    },
    {
      suffix: "\n\nDeletes: `docs/old.md`",
      tally: "unknown",
      correction: /`docs\/old\.md`/,
    },
    { suffix: "\n\nAdds:", tally: "unknown", correction: /Complete `Adds:`/ },
  ]) {
    const decision = decideIssueContract(snapshot(`${ticketBody}${suffix}`));
    assert.equal(decision.exitCode, 0, decision.message);
    const state = publishedState(decision.feedback.body);
    assert.equal(state.status, "awaiting-review");
    assert.equal(state.rejectionReason, null);
    const diagnostic = /^Footprint: .+$/m.exec(decision.feedback.body)?.[0];
    assert.ok(diagnostic?.startsWith(`Footprint: ${tally}`), diagnostic);
    assert.match(
      diagnostic,
      /A new readiness grant waits for a well-formed footprint\./,
    );
    assert.match(diagnostic, correction);
  }
  const specification = decideIssueContract(
    snapshot(`${specificationBody}${fields("none", "a", "b; c")}`, [
      { repository, number: 7, body: `${ticketBody}${fields("none", "d")}` },
      { repository: "other/name", number: 8, body: ticketBody },
    ]),
  );
  assert.match(
    specification.feedback.body,
    /\nFootprint: 2 adds against 2 deletes over this specification and 1 of its 2 tickets, shown and never gated\. Unknown footprint, without `Supersedes:`, `Adds:` and `Deletes:` lines: other\/name#8\.$/m,
  );
});

test("the decision refuses a specification's readiness while a superseded issue has no fate", () => {
  const created = createdWithReadiness({ run: "opened" });
  created.issue.body = `${specificationBody}${fields("#7")}`;
  created.event.issue.body = created.issue.body;
  const decide = (supersession) =>
    decideIssueContract({
      ...created,
      repository,
      event: neutralEvent(created.event),
      blockedBy: [],
      parent: null,
      bodyRevision: { id: "ISSUE_42", lastEditedAt: null },
      supersession,
    });
  const refused = decide({ unfated: [{ repository, number: 7 }] });
  assert.deepEqual(refused.removeLabels, []);
  assert.match(
    publishedState(refused.feedback.body).rejectionReason,
    /post one on #7\. Each comment links this specification and has a line `Fate: closed as superseded`, `Fate: rescoped` or `Fate: kept, <reason>`\.$/,
  );
  const unread = decide({ error: "Issue #7 was not found." });
  assert.match(
    publishedState(unread.feedback.body).rejectionReason,
    /Could not read the source issues or fates/,
  );
  assert.doesNotMatch(unread.feedback.body, /#7 was not found/);
  assert.equal(
    publishedState(decide({ unfated: [] }).feedback.body).status,
    "approved",
  );
});

// Shared examples: the validator's adapter and the readiness command on one
// specification, #42, among the repository's other issues.
const fate = (line, specification = "#42") =>
  `> _This was generated by AI._\n\nFate: ${line}\nSource: ${specification}`;

const stateOf = (world) =>
  issueContractResult(
    world.comments.map((comment) => ({
      ...comment,
      author: { login: comment.author },
    })),
  ).state;

async function published(world) {
  world.comment("Discussion.", "reporter");
  await world.deliver();
  world.wait();
  return stateOf(world).revision;
}

async function refusingGrant(t, options, check) {
  t.mock.method(console, "log", () => {});
  const world = contractWorld({ labels: ["state:triage"], ...options });
  await published(world);
  world.label("state:ready", "maintainer");
  assert.deepEqual(await world.deliver(), [1]);
  assert.equal(stateOf(world).grant.status, "refused");
  assert.equal(world.issue.labels.includes("state:ready"), true);
  check(stateOf(world).grant.reason);
}

test("nine visible native children out of twelve refuse readiness even when every visible candidate has a fate", async (t) => {
  await incompleteListingRefuses(
    t,
    {
      body: `${specificationBody}${fields("ADR 0040")}`,
      nativeChildren: {
        total: 12,
        pages: [Array.from({ length: 9 }, (_, i) => i + 10)],
      },
      others: [
        {
          number: 7,
          body: "As ADR 0040 decides.",
          comments: [{ author: "maintainer", body: fate("rescoped") }],
        },
      ],
    },
    /native sub-issue listing is incomplete/,
  );
});

test("a native child listing without GitHub's summary total refuses readiness", async (t) => {
  await incompleteListingRefuses(
    t,
    {
      body: `${specificationBody}${fields("none")}`,
      nativeChildren: { pages: [[]] },
    },
    /native sub-issue listing.*could not be verified/,
  );
});

test("a superseding specification with one fated issue and one unfated issue is refused, naming the unfated one", async (t) => {
  await refusingGrant(
    t,
    {
      body: `${specificationBody}${fields("#7, #8, #9, #10")}`,
      others: [
        {
          number: 7,
          body: ticketBody,
          comments: [
            {
              author: "maintainer",
              body: fate("kept, still needed for the CLI path"),
            },
          ],
        },
        {
          number: 8,
          body: ticketBody,
          comments: [
            {
              author: "maintainer",
              body: fate("kept, for another plan", "#41"),
            },
          ],
        },
        { number: 9, state: "closed", body: ticketBody },
        {
          number: 10,
          body: ticketBody,
          comments: [
            { author: "maintainer", body: fate("closed as superseded") },
          ],
        },
      ],
    },
    (reason) => {
      assert.match(reason, /fate/);
      assert.match(reason, /#8\b/);
      assert.doesNotMatch(reason, /#7\b|#9\b|#10\b/);
    },
  );
});

test("an issue citing a superseded ADR without a fate is refused", async (t) => {
  await refusingGrant(
    t,
    {
      body: `${specificationBody}${fields("ADR 0040")}`,
      others: [
        { number: 7, body: `${ticketBody}\n\nAs ADR 0040 decides.` },
        {
          number: 8,
          body: `${ticketBody}\n\nSee [the decision](../docs/adr/0040-watch.md).`,
        },
        { number: 9, body: `${ticketBody}\n\nAs ADR 0041 decides.` },
        { number: 10, state: "closed", body: `${ticketBody}\n\nADR 0040.` },
        { number: 11, body: "```\nADR 0040\n```" },
        { number: 12, body: `${ticketBody}\n\nAs adr 0040 decides.` },
      ],
    },
    (reason) => {
      assert.match(reason, /post one on #7, #8, #12\. /);
    },
  );
});

test("classification labels cannot bypass the validator’s specification fate check", async (t) => {
  await refusingGrant(
    t,
    {
      labels: ["state:triage", "type:bug", "type:enhancement"],
      body: `${specificationBody}${fields("#7")}`,
      others: [{ number: 7, body: ticketBody }],
    },
    (reason) => {
      assert.match(reason, /fate/);
      assert.match(reason, /#7/);
    },
  );
});

test("with every fate posted, readiness proceeds", async (t) => {
  t.mock.method(console, "log", () => {});
  const world = contractWorld({
    labels: ["state:triage"],
    body: `${specificationBody}${fields("#7, ADR 0040", "a", "b")}`,
    others: [
      {
        number: 7,
        body: ticketBody,
        comments: [{ author: "maintainer", body: fate("rescoped") }],
      },
      {
        number: 8,
        body: `${ticketBody}\n\nAs ADR 0040 decides.`,
        comments: [
          {
            author: "maintainer",
            body: fate(
              "kept, it only reads the old record",
              "https://github.com/owner/repo/issues/42",
            ),
          },
        ],
      },
    ],
  });
  await published(world);
  world.label("state:ready", "maintainer");
  assert.deepEqual(await world.deliver(), [0]);
  assert.equal(stateOf(world).status, "approved");
  assert.ok(world.issue.labels.includes("state:ready"));
  assert.match(
    world.comments.find(({ author }) => author === bot.login).body,
    /\nFootprint: 1 add against 1 delete, shown and never gated\.$/m,
  );
});

const readTokenName = "REPO_CANON_SOURCE_READ_TOKEN";

function configureReadToken(t, credential) {
  const previous = process.env[readTokenName];
  t.after(() => {
    if (previous === undefined) delete process.env[readTokenName];
    else process.env[readTokenName] = previous;
  });
  if (credential === undefined) delete process.env[readTokenName];
  else process.env[readTokenName] = credential;
}

async function validatorEntries(t, world) {
  const { githubValidation } = await import(
    installedValidator(t, ".github/scripts/validate.mjs")
  );
  const { main } = await import(
    installedValidator(t, "vendor/repo-canon/validate.mjs")
  );
  const directory = await mkdtemp(join(tmpdir(), "specification-fates-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const input = join(directory, "input.json");
  const credential = world.credentialAs(bot.login);
  return {
    async actions() {
      assert.equal(world.pending.shift()?.label, "state:ready");
      await writeFile(
        input,
        JSON.stringify({
          action: "labeled",
          label: { name: "state:ready" },
          sender: { type: "User", login: "maintainer" },
          repository: { full_name: worldRepository },
          issue: { number: 42 },
        }),
      );
      return githubValidation(
        "issue-contract",
        {
          GITHUB_EVENT_PATH: input,
          GITHUB_EVENT_NAME: "issues",
          GITHUB_REPOSITORY: worldRepository,
          GITHUB_TOKEN: credential,
          [readTokenName]: process.env[readTokenName],
        },
        { fetch: world.fetch },
      );
    },
    async neutral() {
      const event = world.pending.shift();
      assert.equal(event?.label, "state:ready");
      await writeFile(
        input,
        JSON.stringify({
          kind: "issue-contract",
          repository: `https://github.com/${worldRepository}`,
          event,
        }),
      );
      return main([input], { credential, fetch: world.fetch });
    },
  };
}

async function installedEntriesRefuse(t, world, expected) {
  const logs = [];
  const notices = [];
  t.mock.method(console, "log", (value) => logs.push(value));
  t.mock.method(console, "error", (value) => logs.push(value));
  const entries = await validatorEntries(t, world);
  await published(world);
  for (const validate of [entries.actions, entries.neutral]) {
    world.label("state:ready", "maintainer");
    await validate();
    assert.equal(stateOf(world).status, "awaiting-review");
    assert.match(stateOf(world).rejectionReason, expected);
    assert.equal(world.issue.labels.includes("state:ready"), true);
    notices.push(...world.comments.map(({ body }) => body));
    world.unlabel("state:ready", "maintainer");
    await world.deliver();
    world.wait();
  }
  return [...logs, ...notices].join("\n");
}

test("short and long Supersedes prose lead to the same fates and readiness", async (t) => {
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "error", () => {});
  configureReadToken(t);
  const readyPath = installedValidator(t, ".agents/skills/triage/ready.mjs");
  const { main: grantReadiness } = await import(pathToFileURL(readyPath).href);
  const refusal = /Readiness waits for a fate .*post one on #8, #10\. /;
  for (const length of [1, 32_000]) {
    const word = "a".repeat(length);
    const body = `${specificationBody}${fields(
      `${word} #7, owner/repo#8, https://github.com/owner/repo/issues/9, ADR 0040; ${word}/name follows`,
    )}`;
    for (const fated of [false, true]) {
      const comments = [{ author: "maintainer", body: fate("rescoped") }];
      const options = {
        body,
        labels: ["state:triage"],
        others: [
          { number: 7, body: ticketBody, comments },
          { number: 8, body: ticketBody, comments: fated ? comments : [] },
          { number: 9, body: ticketBody, state: "closed" },
          {
            number: 10,
            body: `${ticketBody}\n\nAs ADR 0040 decides.`,
            comments: fated ? comments : [],
          },
        ],
      };
      const commandWorld = contractWorld(options);
      const connection = commandWorld.connectionAs("maintainer");
      assert.deepEqual(
        await supersededWithoutFate({
          specification: { repository: worldRepository, number: 42 },
          footprint: contractFootprint(body, worldRepository),
          trackerFor: () => connection.issueTracker,
        }),
        fated
          ? []
          : [8, 10].map((number) => ({ repository: worldRepository, number })),
      );
      const revision = await published(commandWorld);
      const grant = grantReadiness(
        ["42", revision],
        connection,
        commandWorld.pause,
        commandWorld.now,
      );
      if (fated) {
        assert.equal(await grant, 0);
        assert.equal(stateOf(commandWorld).grant.status, "current");
      } else {
        await assert.rejects(grant, refusal);
        assert.ok(!commandWorld.issue.labels.includes("state:ready"));
      }

      const validatorWorld = contractWorld(options);
      const { neutral } = await validatorEntries(t, validatorWorld);
      await published(validatorWorld);
      validatorWorld.label("state:ready", "maintainer");
      await neutral();
      const state = stateOf(validatorWorld);
      assert.equal(state.grant.status, fated ? "current" : "refused");
      if (!fated) assert.match(state.grant.reason, refusal);
    }
  }
});

test("the installed validator gives equivalent short and long issue lines the same feedback and readiness", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: new Date("2026-10-25T12:05:00Z"),
  });
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "error", () => {});
  configureReadToken(t);
  for (const fated of [false, true]) {
    const results = [];
    for (const length of [1, 32_000]) {
      const prelude = "a".repeat(length);
      const comments = fated
        ? [{ author: "maintainer", body: fate("rescoped") }]
        : [];
      const world = contractWorld({
        body: `${specificationBody}${fields("ADR 0040")}`,
        labels: ["state:triage"],
        others: [
          { number: 7, body: `${prelude} Owner/Repo ADR-0040`, comments },
          { number: 8, body: `${prelude} ADR 0040`, comments },
          {
            number: 9,
            body: `${prelude} [Decision](../docs/adr/0040-watch.md)`,
            comments,
          },
          { number: 10, body: `${prelude} other/repo ADR 0040` },
          { number: 11, body: prelude },
        ],
      });
      const entries = await validatorEntries(t, world);
      await published(world);
      world.label("state:ready", "maintainer");
      await entries.neutral();
      const state = stateOf(world);
      assert.equal(state.status, fated ? "approved" : "awaiting-review");
      if (!fated)
        assert.match(state.rejectionReason, /post one on #7, #8, #9\. /);
      results.push({
        feedback: world.comments.find(({ author }) => author === bot.login)
          .body,
        labels: world.issue.labels,
      });
    }
    assert.deepEqual(results[1], results[0]);
  }
});

async function incompleteListingRefuses(t, options, expected) {
  for (const configured of [false, true])
    await t.test(
      configured ? "with a source token" : "without a source token",
      async (t) => {
        const world = contractWorld({ labels: ["state:triage"], ...options });
        configureReadToken(
          t,
          configured ? world.credentialAs("source-reader") : undefined,
        );
        await installedEntriesRefuse(t, world, expected);
        assert.deepEqual(
          world.requests
            .filter(({ body }) =>
              body?.query?.includes("SpecificationChildren"),
            )
            .map(({ login }) => login),
          configured ? Array(2).fill("source-reader") : [bot.login, bot.login],
        );
      },
    );
}

test("installed validator entry points use the read token for paginated source reads and check fresh fates on regrant", async (t) => {
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "error", () => {});
  const privateRepository = "owner/private";
  const sourceFate = {
    author: "maintainer",
    body: fate("rescoped", "owner/repo#42"),
  };
  const adrCandidate = {
    repository: privateRepository,
    number: 8,
    body: "As owner/repo ADR 0040 decides.",
    comments: [sourceFate],
  };
  const nativeChildren = {
    total: 101,
    pages: [
      Array.from({ length: 100 }, (_, i) => i + 100),
      [{ repository: privateRepository, number: 90 }],
    ],
  };
  const world = contractWorld({
    body: `${specificationBody}${fields("owner/private#7, ADR 0040")}`,
    labels: ["state:triage"],
    nativeChildren,
    sourceConfiguration: { mode: "body", cutoff: "b".repeat(40) },
    others: [
      {
        repository: privateRepository,
        number: 7,
        body: "Direct candidate",
        comments: [sourceFate],
      },
      adrCandidate,
      { repository: privateRepository, number: 90, body: adrCandidate.body },
    ],
  });
  configureReadToken(t, world.credentialAs("source-reader"));
  const entries = await validatorEntries(t, world);
  await published(world);
  world.label("state:ready", "maintainer");
  await entries.actions();
  assert.equal(stateOf(world).status, "approved");
  assert.equal(stateOf(world).reviewer, "maintainer");
  assert.deepEqual(
    world.requests
      .filter(({ body }) => body?.query?.includes("SpecificationChildren"))
      .map(({ login, body }) => [login, body.variables.after]),
    [
      ["source-reader", null],
      ["source-reader", "1"],
    ],
  );
  const sourceRead = ({ body, path }) =>
    /SpecificationChildren|PosternIssues\(/.test(body?.query ?? "") ||
    body?.variables?.name === "private" ||
    path.startsWith("/repos/owner/private/issues/");
  for (const request of world.requests)
    assert.equal(
      request.login === "source-reader",
      sourceRead(request),
      request.path,
    );
  assert.ok(
    world.requests.some(
      ({ path, login }) => path.endsWith("/permission") && login === bot.login,
    ),
  );
  assert.ok(
    world.requests.every(
      ({ method, path, login }) =>
        method === "GET" || !path.includes("/labels") || login !== bot.login,
    ),
  );
  assert.ok(
    world.requests.some(
      ({ method, path, login }) =>
        method === "PUT" && path.includes("/contents/") && login === bot.login,
    ),
  );
  assert.doesNotMatch(
    world.comments.find(({ author }) => author === bot.login).body,
    /owner\/private#90/,
  );

  adrCandidate.comments.length = 0;
  world.comment(sourceFate.body, "maintainer");
  await world.deliver();
  assert.equal(
    stateOf(world).status,
    "approved",
    "the existing approval retains its lifetime",
  );
  world.unlabel("state:ready", "maintainer");
  await world.deliver();
  world.wait();
  nativeChildren.total = 102;
  world.label("state:ready", "maintainer");
  await entries.neutral();
  assert.match(
    stateOf(world).rejectionReason,
    /native sub-issue listing is incomplete/,
  );
  nativeChildren.total = 101;
  world.unlabel("state:ready", "maintainer");
  await world.deliver();
  world.wait();
  world.label("state:ready", "maintainer");
  await entries.neutral();
  assert.equal(stateOf(world).status, "awaiting-review");
  assert.match(
    stateOf(world).rejectionReason,
    /post one on owner\/private#8\. /,
  );
  assert.ok(
    world.requests.some(
      ({ body, login }) =>
        body?.query?.includes("TriageActingAccount") && login === bot.login,
    ),
  );
});

test("a failed configured read refuses without fallback or leaking API text or credentials", async (t) => {
  const apiText = "hidden API diagnostic with private data";
  const world = contractWorld({
    body: `${specificationBody}${fields("#7")}`,
    labels: ["state:triage"],
    others: [
      {
        number: 7,
        body: "Direct candidate",
        comments: [{ author: "maintainer", body: fate("rescoped") }],
      },
    ],
    sourceFailure: ({ query, login }) =>
      login === "source-reader" && query?.includes("query PosternIssue(")
        ? { errors: [{ message: `${apiText} ${process.env[readTokenName]}` }] }
        : null,
  });
  const credential = world.credentialAs("source-reader");
  configureReadToken(t, credential);
  const publishedOutput = await installedEntriesRefuse(
    t,
    world,
    /Could not read the source issues or fates.*REPO_CANON_SOURCE_READ_TOKEN/,
  );
  assert.ok(!publishedOutput.includes(apiText));
  assert.ok(!publishedOutput.includes(credential));
  assert.deepEqual(
    world.requests
      .filter(({ body }) => body?.variables?.number === 7)
      .map(({ login }) => login),
    ["source-reader", "source-reader"],
  );
});

test("a failed sub-issue read refuses at every entry point with sanitized text", async (t) => {
  const apiText = "private native sub-issue listing diagnostic";
  const world = contractWorld({
    body: `${specificationBody}${fields("none")}`,
    labels: ["state:triage"],
    sourceFailure: ({ query }) =>
      query?.includes("query SpecificationChildren(")
        ? { errors: [{ message: `${apiText} ${process.env[readTokenName]}` }] }
        : null,
  });
  const credential = world.credentialAs("source-reader");
  configureReadToken(t, credential);
  const output = await installedEntriesRefuse(
    t,
    world,
    /Could not read the specification's native sub-issues.*REPO_CANON_SOURCE_READ_TOKEN/,
  );
  assert.ok(!output.includes(apiText));
  assert.ok(!output.includes(credential));
});

test("an unreadable private source refuses at every entry point without a source token", async (t) => {
  const world = contractWorld({
    body: `${specificationBody}${fields("owner/private#7")}`,
    labels: ["state:triage"],
    others: [{ repository: "owner/private", number: 7, body: ticketBody }],
  });
  configureReadToken(t);
  const directory = await mkdtemp(join(tmpdir(), "source-read-cli-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const credential = world.credentialAs("maintainer");
  await writeFile(
    join(directory, "gh"),
    `#!/bin/sh\nprintf '%s\\n' '${credential}'\n`,
    { mode: 0o700 },
  );
  const originalPath = process.env.PATH;
  t.after(() => {
    process.env.PATH = originalPath;
  });
  process.env.PATH = `${directory}:${originalPath}`;
  t.mock.method(globalThis, "fetch", world.fetch);
  const output = await installedEntriesRefuse(
    t,
    world,
    /Could not read the source issues or fates.*REPO_CANON_SOURCE_READ_TOKEN/,
  );
  assert.doesNotMatch(
    output,
    /Private repository is unavailable|owner\/private/,
  );
  assert.ok(!output.includes(credential));
  assert.deepEqual(
    world.requests
      .filter(({ body }) => body?.variables?.name === "private")
      .map(({ login }) => login),
    [bot.login, bot.login],
  );
});

test("supersession reads each repository of the specification and its tickets", async () => {
  const issues = {
    "owner/repo": [
      { number: 5, body: "Under Scriptorium ADR 0011 and ADR 0011." },
      { number: 6, body: "Under Scriptorium ADR 0011." },
      {
        number: 7,
        body: "elsewhere/path ADR0011(owner/Scriptorium) ADR-00011",
      },
      { number: 8, body: "Scriptorium ADR 00110" },
    ],
    "owner/scriptorium": [
      { number: 20, body: "As ADR 0011 says." },
      { number: 21, body: "As repo ADR 0011 says." },
      { number: 22, body: "Our own ticket citing ADR 0011." },
      { number: 23, body: "other/ADR0011 ADR0011" },
      { number: 24, body: "See (`ADR-0011`)" },
      { number: 25, body: "owner/repo ADR0011.ADR0011" },
    ],
  };
  const comments = {
    "owner/scriptorium#20": [{ body: fate("rescoped", "owner/repo#42") }],
  };
  const reads = [];
  const trackerFor = (path) => ({
    issue: async (number) => ({ number, state: "open" }),
    issues: async () => {
      reads.push(path);
      return issues[path].map((issue) => ({ ...issue, state: "open" }));
    },
    comments: async (number) => comments[`${path}#${number}`] ?? [],
  });
  const unfated = await supersededWithoutFate({
    specification: { repository: "owner/repo", number: 42 },
    footprint: contractFootprint(
      `${specificationBody}${fields("owner/scriptorium ADR 0011")}`,
      "owner/repo",
    ),
    tickets: [{ repository: "owner/scriptorium", number: 22 }],
    trackerFor,
  });
  assert.deepEqual(reads, ["owner/repo", "owner/scriptorium"]);
  assert.deepEqual(unfated, [
    { repository: "owner/repo", number: 5 },
    { repository: "owner/repo", number: 6 },
    { repository: "owner/repo", number: 7 },
    { repository: "owner/scriptorium", number: 24 },
    { repository: "owner/scriptorium", number: 25 },
  ]);
});

test("scanning a long issue token for a superseded ADR stays within a linear CPU budget", async (t) => {
  const specification = { repository, number: 42 };
  const footprint = contractFootprint(
    `${specificationBody}${fields("ADR 0040")}`,
    repository,
  );
  const scan = (length) =>
    supersededWithoutFate({
      specification,
      footprint,
      trackerFor: () => ({
        issues: async () => [{ number: 7, body: "a".repeat(length) }],
      }),
    });

  await scan(1000);
  const timings = [];
  for (const length of [8_000, 24_000, 64_000]) {
    const start = process.cpuUsage();
    assert.deepEqual(await scan(length), []);
    const { user, system } = process.cpuUsage(start);
    timings.push({ length, microseconds: user + system });
    t.diagnostic(
      `${length} characters: ${((user + system) / 1000).toFixed(1)} ms CPU`,
    );
  }
  for (const { length, microseconds } of timings) {
    // Allow fixed parsing overhead and generous headroom on shared CI runners.
    assert.ok(
      microseconds < 50_000 + 3 * length,
      `${length} characters exceeded the CPU budget`,
    );
  }
});
