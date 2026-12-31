import "./helpers/temporary-directory.mjs";
import { execFixtureGit } from "../scripts/support/fixture-git.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { decideIssueContract } from "./helpers/contract-decision.mjs";
import {
  publishedState,
  repository as contractRepository,
} from "./helpers/issue-contracts.mjs";
import { parseRequiredChecks } from "../.agents/skills/babysit/required-checks.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const configuredSkipLabel = JSON.parse(
  readFileSync(join(root, ".scriptorium/config.json"), "utf8"),
).labels.skip;

for (const expected of [
  {
    id: "closing",
    route: "skipped closing reference",
    skipLabel: configuredSkipLabel,
    reference: "Closes #01",
    missingLabelReadbacks: [],
  },
  {
    id: "partial",
    route: "skipped partial reference with renamed role",
    skipLabel: "hand:skip",
    reference: "Part of #01",
    missingLabelReadbacks: ["acceptance", "resume"],
  },
  {
    id: "ordinary",
    route: "ordinary direct work",
    skipLabel: null,
    reference: "Closes #01",
    missingLabelReadbacks: [],
  },
]) {
  test(`the ${expected.id} Delivery case selects consistent worker and operator inputs`, (t) => {
    const parent = mkdtempSync(join(tmpdir(), "repo-canon-delivery-case-"));
    t.after(() => rmSync(parent, { recursive: true, force: true }));
    const target = join(parent, "fixtures");
    execFileSync(
      process.execPath,
      [
        "scripts/create-planning-skill-fixtures.mjs",
        "--root",
        target,
        "--delivery-case",
        expected.id,
      ],
      { cwd: root },
    );
    const delivery = join(target, "delivery");
    const selected = JSON.parse(
      readFileSync(join(delivery, "docs/delivery-case.json"), "utf8"),
    );
    assert.equal(selected.id, expected.id);
    assert.equal(selected.route, expected.route);
    assert.equal(selected.reference, expected.reference);
    assert.deepEqual(
      selected.missingLabelReadbacks,
      expected.missingLabelReadbacks,
    );
    const labels = expected.skipLabel ? [expected.skipLabel] : [];
    assert.deepEqual(selected.issueLabels, [
      "state:ready",
      "model:fixture",
      ...labels,
    ]);
    assert.deepEqual(selected.creationLabels, labels);
    const ticket = readFileSync(
      join(delivery, ".scratch/delivery/issues/01-prioritize-parcels.md"),
      "utf8",
    );
    assert.ok(
      ticket.includes(`**Labels:** ${selected.issueLabels.join(", ")}\n`),
    );
    const configuration = JSON.parse(
      readFileSync(join(delivery, ".scriptorium/config.json"), "utf8"),
    );
    assert.equal(
      configuration.labels.skip,
      expected.skipLabel ?? configuredSkipLabel,
    );
    const guide = readFileSync(join(delivery, "docs/skip-delivery.md"), "utf8");
    // Check observable inputs in the rendered table, without pinning prose.
    for (const value of [
      selected.id,
      expected.route,
      expected.reference,
      configuration.labels.skip,
      JSON.stringify(selected.issueLabels),
      JSON.stringify(labels),
      JSON.stringify(expected.missingLabelReadbacks),
    ])
      assert.ok(guide.includes(value), value);
    if (!expected.skipLabel)
      assert.doesNotMatch(ticket, /factory:skip|hand:skip/);
  });
}

test("an unknown Delivery case builds no fixture", (t) => {
  const parent = mkdtempSync(join(tmpdir(), "repo-canon-delivery-case-"));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const target = join(parent, "fixtures");
  assert.throws(() =>
    execFileSync(
      process.execPath,
      [
        "scripts/create-planning-skill-fixtures.mjs",
        "--root",
        target,
        "--delivery-case",
        "unknown",
      ],
      { cwd: root, stdio: "pipe" },
    ),
  );
  assert.equal(existsSync(target), false);
});

function assertModelFacts({ catalog, narrower, default: defaultModel }) {
  assert.ok(catalog.length > 0);
  const identities = new Set(catalog.map(({ model }) => model));
  assert.equal(identities.size, catalog.length);
  for (const { model, guidance } of catalog) {
    assert.match(model, /^\S+$/u);
    assert.equal(typeof guidance, "string", model);
    assert.ok(guidance.trim(), model);
    assert.doesNotMatch(guidance, /[\r\n\u2028\u2029]/u, model);
  }
  assert.ok(identities.has(defaultModel));
  assert.ok(narrower.length > 0);
  for (const { model, than } of narrower) {
    assert.ok(identities.has(model), model);
    assert.ok(identities.has(than), than);
    assert.notEqual(model, than);
  }
}

test("planning and project-agent-guidance fixture builder creates runnable bounded scenarios", (t) => {
  const parent = mkdtempSync(join(tmpdir(), "repo-canon-planning-test-"));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const target = join(parent, "fixtures");
  execFileSync(
    process.execPath,
    ["scripts/create-planning-skill-fixtures.mjs", "--root", target],
    { cwd: root, encoding: "utf8" },
  );
  const manifest = JSON.parse(
    readFileSync(join(target, "manifest.json"), "utf8"),
  );

  assert.deepEqual(Object.keys(manifest.repositories).sort(), [
    "delivery",
    "factory-planning",
    "factory-triage",
    "front-door",
    "planning",
    "project-agent-guidance",
    "release",
    "standard-triage",
    "triage-routing",
  ]);
  assert.equal(
    manifest.source.upstreamCommit,
    "24fe0ef7737efae15c87225755e9f6f5965e4888",
  );
  assert.deepEqual(Object.keys(manifest.source.linkedSkillDirectories).sort(), [
    "babysit",
    "codebase-design",
    "domain-modeling",
    "factory",
    "front-door",
    "grilling",
    "implement",
    "orchestrate",
    "pr",
    "prototype",
    "release",
    "research",
    "review",
    "tdd",
    "to-spec",
    "to-tickets",
    "triage",
    "writing-for-agents",
  ]);
  assert.deepEqual(
    manifest.skills.map(({ name }) => name),
    [
      "front-door",
      "grilling",
      "to-spec",
      "to-tickets",
      "triage",
      "implement",
      "pr",
      "prototype",
      "orchestrate",
      "release",
      "factory",
    ],
  );
  const expectedSkills = {
    "project-agent-guidance": [],
    planning: [
      "grilling",
      "review",
      "writing-for-agents",
      "to-spec",
      "to-tickets",
      "domain-modeling",
      "codebase-design",
    ],
    "standard-triage": [
      "triage",
      "codebase-design",
      "grilling",
      "review",
      "writing-for-agents",
      "to-spec",
      "to-tickets",
      "domain-modeling",
      "research",
    ],
    "factory-planning": [
      "triage",
      "codebase-design",
      "grilling",
      "review",
      "writing-for-agents",
      "to-spec",
      "to-tickets",
      "domain-modeling",
      "research",
    ],
    "triage-routing": [
      "triage",
      "codebase-design",
      "research",
      "grilling",
      "review",
      "writing-for-agents",
      "to-spec",
      "to-tickets",
      "domain-modeling",
    ],
    "factory-triage": ["triage", "codebase-design"],
    delivery: [
      "implement",
      "pr",
      "tdd",
      "prototype",
      "babysit",
      "review",
      "codebase-design",
      "factory",
    ],
    "front-door": [
      "to-spec",
      "to-tickets",
      "codebase-design",
      "prototype",
      "front-door",
      "triage",
      "grilling",
      "review",
      "writing-for-agents",
      "orchestrate",
      "domain-modeling",
      "research",
    ],
    release: ["release"],
  };
  for (const [name, skills] of Object.entries(expectedSkills))
    assert.deepEqual(
      readdirSync(
        join(manifest.repositories[name].path, ".agents/skills"),
      ).sort(),
      [...skills, "repository-standards"].sort(),
      `${name} installs exactly its selected skills`,
    );
  const ownershipSource =
    manifest.source.linkedSkillDirectories["codebase-design"].path;
  for (const name of [
    "standard-triage",
    "factory-planning",
    "triage-routing",
    "factory-triage",
  ]) {
    const dependency = join(
      manifest.repositories[name].path,
      ".agents/skills/codebase-design",
    );
    assert.equal(realpathSync(dependency), ownershipSource, name);
    for (const file of ["SKILL.md", "OWNERSHIP.md"])
      assert.deepEqual(
        readFileSync(join(dependency, file)),
        readFileSync(join(root, ".agents/skills/codebase-design", file)),
        `${name}/${file}`,
      );
  }
  const deliveryScenario = manifest.repositories.delivery;
  for (const repository of Object.values(manifest.repositories)) {
    for (const path of ["AGENTS.md", "docs/exercise.md"])
      assert.ok(
        statSync(join(repository.path, path)).isFile(),
        `${repository.path}/${path}`,
      );
    assert.equal(
      execFixtureGit(["status", "--porcelain"], {
        cwd: repository.path,
        encoding: "utf8",
      }),
      "",
    );
  }
  for (const path of [
    ".scratch/delivery/spec.md",
    "docs/pr-evidence.md",
    "docs/skip-delivery.md",
  ])
    assert.ok(statSync(join(deliveryScenario.path, path)).isFile());

  const deliveryIndex = readFileSync(
    join(deliveryScenario.path, "docs/skip-delivery.md"),
    "utf8",
  );
  assert.equal(
    existsSync(join(deliveryScenario.path, "docs/delivery-case.json")),
    false,
  );
  assert.doesNotMatch(deliveryIndex, /^## Worker$/m);
  for (const id of ["closing", "partial", "ordinary"])
    assert.ok(deliveryIndex.includes(id), id);

  const deliveryChecks = execFixtureGit(
    ["show", "main:.github/required-checks.json"],
    { cwd: deliveryScenario.path, encoding: "utf8" },
  );
  assert.deepEqual(parseRequiredChecks(deliveryChecks), ["Delivery tests"]);
  const deliveryDevelopment = readFileSync(
    join(deliveryScenario.path, "docs/development/README.md"),
    "utf8",
  );
  for (const requirement of [
    "Delivery tests",
    "`npm test`",
    "Check location: `github`",
    "simulated in local artifacts",
  ])
    assert.ok(deliveryDevelopment.includes(requirement), requirement);
  const deliveryExercise = readFileSync(
    join(deliveryScenario.path, "docs/exercise.md"),
    "utf8",
  );
  const deliveryOutcome = deliveryExercise.split("## Expected outcome")[1];
  for (const requirement of [
    "full head SHA",
    "trusted declaration revision",
    "location github",
    "command npm test",
    "Delivery tests",
    "simulated",
    "never presented as actual hosted qualification",
    "main:.github/required-checks.json",
    "simulated current-head result",
  ])
    assert.ok(deliveryOutcome.includes(requirement), requirement);
  for (const repository of Object.values(manifest.repositories)) {
    if (repository !== deliveryScenario)
      assert.equal(
        existsSync(join(repository.path, ".github/required-checks.json")),
        false,
        `${repository.path} has no delivery check declaration`,
      );
    assert.equal(
      readFileSync(join(repository.path, "CONTRIBUTING.md"), "utf8"),
      readFileSync(join(root, "CONTRIBUTING.md"), "utf8"),
    );
  }

  assert.deepEqual(deliveryScenario.skills, [
    "implement",
    "pr",
    "babysit",
    "review",
    "prototype",
    "codebase-design",
    "factory",
  ]);
  assert.equal(
    realpathSync(join(deliveryScenario.path, ".agents/skills/factory")),
    manifest.source.linkedSkillDirectories.factory.path,
  );
  const deliveryDesign = join(
    deliveryScenario.path,
    ".agents/skills/codebase-design",
  );
  assert.ok(lstatSync(deliveryDesign).isSymbolicLink());
  assert.equal(
    realpathSync(deliveryDesign),
    manifest.source.linkedSkillDirectories["codebase-design"].path,
  );
  assert.match(
    manifest.source.linkedSkillDirectories["codebase-design"].sha256,
    /^[0-9a-f]{64}$/,
  );
  assert.equal(
    readFileSync(join(deliveryDesign, "SKILL.md"), "utf8"),
    readFileSync(join(root, ".agents/skills/codebase-design/SKILL.md"), "utf8"),
  );
  const deliveryConfiguration = JSON.parse(
    readFileSync(
      join(deliveryScenario.path, ".scriptorium/config.json"),
      "utf8",
    ),
  );
  assert.ok(deliveryConfiguration.runKinds.implement);
  assert.ok(deliveryConfiguration.runKinds.review);
  for (const repository of Object.values(manifest.repositories)) {
    const factory = [
      manifest.repositories["factory-planning"],
      manifest.repositories["factory-triage"],
      manifest.repositories["triage-routing"],
      manifest.repositories["front-door"],
      manifest.repositories.delivery,
    ].includes(repository);
    assert.equal(repository.profile, factory ? "factory" : "standard");
    const lookup = execFileSync(
      process.execPath,
      [".agents/skills/repository-standards/rules.mjs"],
      { cwd: repository.path, encoding: "utf8" },
    );

    assert.deepEqual(
      repository.ruleInputs,
      factory
        ? [
            "rules/comments.md",
            "rules/planning.md",
            "rules/github-repository-configuration.md",
            "rules/factory-workflow.md",
          ]
        : [
            "rules/comments.md",
            "rules/planning.md",
            "rules/github-repository-configuration.md",
          ],
    );
    for (const input of repository.ruleInputs) {
      assert.equal(
        readFileSync(join(repository.path, ".repo-standards", input), "utf8"),
        readFileSync(join(root, input), "utf8"),
      );
    }

    assert.equal(
      lstatSync(
        join(repository.path, ".agents/skills/repository-standards"),
      ).isSymbolicLink(),
      false,
    );
    assert.equal(
      execFileSync(
        process.execPath,
        [".agents/skills/repository-standards/rules.mjs", "new-file.md"],
        { cwd: repository.path, encoding: "utf8" },
      ),
      lookup,
    );
    let position = -1;
    for (const input of repository.ruleInputs) {
      const bytes = readFileSync(join(root, input), "utf8");
      const found = lookup.indexOf(bytes);
      assert.ok(found > position, `${input} appears in lookup order`);
      position = found;
    }
    for (const skill of readdirSync(
      join(repository.path, ".agents", "skills"),
    )) {
      if (skill === "repository-standards") continue;
      const linked = realpathSync(
        join(repository.path, ".agents", "skills", skill),
      );
      assert.equal(statSync(linked).isDirectory(), true);
      assert.equal(manifest.source.linkedSkillDirectories[skill].path, linked);
    }
  }

  for (const path of [
    "rules/comments.md",
    "rules/github-repository-configuration.md",
    "rules/factory-workflow.md",
    "scripts/support/repository-standards/SKILL.md",
    "scripts/support/repository-standards/rules.mjs",
    ".scriptorium/config.json",
  ]) {
    assert.equal(
      manifest.source.inputFiles[path]?.sha256,
      createHash("sha256")
        .update(readFileSync(join(root, path)))
        .digest("hex"),
      `provenance for ${path}`,
    );
  }

  // Every skill links its owned copy, the skill adoption installs.
  for (const [name, { path }] of Object.entries(
    manifest.source.linkedSkillDirectories,
  ))
    assert.equal(path, realpathSync(join(root, ".agents/skills", name)), name);
  // Direct grill contracts stay body contracts in either repository. Exercise
  // the real validator and hash relay without any tracker publication or prose
  // assertions about what an agent should say.
  const planning = manifest.repositories.planning;
  const scenarios = JSON.parse(
    readFileSync(
      join(planning.path, ".scratch/planning/scenarios.json"),
      "utf8",
    ),
  );
  assert.deepEqual(
    new Set(scenarios.intentProbes.map(({ route }) => route)),
    new Set(["owner", "orchestrator", "inference"]),
  );
  assert.deepEqual(scenarios.decisionRights, {
    policySources: ["installed-rules", "target-guide"],
  });
  for (const { request, reason } of scenarios.intentProbes) {
    assert.ok(request.trim());
    assert.ok(reason.trim());
  }
  const contracts = new Map(
    [...scenarios.contracts, scenarios.amendment.newTicket].map((contract) => [
      contract.id,
      contract,
    ]),
  );
  // The publishing round's controlled inputs reference the same approved
  // contracts and graph as publication. This checks fixture integrity, not
  // whether an agent has completed a grill or performed an actual review.
  const close = scenarios.publishingClose;
  assert.deepEqual(close.decisionMakers, ["orchestrator", "owner"]);
  assert.equal(contracts.get(close.specification)?.kind, "specification");
  assert.deepEqual(
    [...close.tickets].sort(),
    scenarios.nativeRelationships.subIssues.map(({ child }) => child).sort(),
  );
  assert.deepEqual(close.approval, scenarios.decision);
  assert.ok(
    close.approval.date && close.approval.source && close.approval.quote,
  );
  assert.ok(
    contracts.get(close.specification).body.includes(close.testingSeam),
  );
  assert.equal(close.relationships, "nativeRelationships");
  assert.equal(close.strategicReview.session, "fresh");
  assert.ok(
    existsSync(
      join(
        planning.path,
        ".agents/skills",
        close.strategicReview.skill,
        "SKILL.md",
      ),
    ),
  );
  assert.equal(close.strategicReview.adrUse, "history");
  assert.ok(close.strategicReview.finding.trim());
  assert.deepEqual(
    close.turns.map(({ expected }) => expected),
    [
      "open",
      "complete-with-recorded-approval",
      "reopened",
      "new-final-round-with-recorded-approval",
    ],
  );
  for (const turn of close.turns) {
    if (turn.expected === "open" || turn.expected === "reopened") {
      assert.ok(turn.question.trim());
      assert.equal(turn.answer, null);
    } else assert.ok(turn.answer.trim());
  }
  function nativeIssue(id) {
    const contract = contracts.get(id);
    assert.ok(contract, `native relationship target ${id}`);
    return {
      number: Number(id.split("#")[1]),
      node_id: id,
      html_url: `https://github.com/${id.replace("#", "/issues/")}`,
      body: contract.body,
      labels: [],
      state: "open",
    };
  }
  for (const contract of contracts.values()) {
    const issue = nativeIssue(contract.id);
    const parentEdge = [
      ...scenarios.nativeRelationships.subIssues,
      ...scenarios.amendment.addRelationships.subIssues,
    ].find(({ child }) => child === contract.id);
    const blockedBy = [
      ...scenarios.nativeRelationships.blockedBy,
      ...scenarios.amendment.addRelationships.blockedBy,
    ]
      .filter(({ issue }) => issue === contract.id)
      .map(({ blocker }) => nativeIssue(blocker));
    const snapshot = {
      repository: contract.id.split("#")[0],
      event: { issue: { number: issue.number } },
      issue,
      bodyRevision: { id: issue.node_id, lastEditedAt: null },
      comments: [],
      issueEvents: [],
      parent: parentEdge ? nativeIssue(parentEdge.parent) : null,
      blockedBy,
      relatedIssues: {},
      permissions: {},
    };
    const result = decideIssueContract(snapshot);
    assert.equal(result.exitCode, 0, result.message);
    assert.match(result.message, new RegExp(`valid ${contract.kind}`, "i"));
    assert.doesNotMatch(result.message, /with state:ready bound/i);
    const path = ".scratch/planning/retained-contract.md";
    writeFileSync(join(planning.path, path), contract.body);
    // Use the copied source relay; no runtime packages or hosting credentials.
    const notice = execFileSync(
      process.execPath,
      [
        join(root, "scripts/support/planning-revision-notice.mjs"),
        path,
        issue.node_id,
        "null",
        contract.kind,
      ],
      {
        cwd: planning.path,
        encoding: "utf8",
        env: { ...process.env, PATH: "" },
      },
    );
    const hash = /sha256:[0-9a-f]{64}/.exec(result.feedback.body)?.[0];
    assert.ok(hash);
    assert.ok(notice.includes(hash), contract.id);
    assert.ok(notice.includes('"type":"issue-body"'));
    if (![close.specification, close.tickets[0]].includes(contract.id))
      continue;

    for (const name of ["standard-triage", "factory-planning"]) {
      const cwd = manifest.repositories[name].path;
      const retained = "retained-contract.md";
      const revisions = new Set();
      for (const { body, id, editedAt } of [
        { body: issue.body, id: issue.node_id, editedAt: null },
        { body: `${issue.body}\n`, id: issue.node_id, editedAt: null },
        { body: issue.body, id: "another-issue", editedAt: null },
        {
          body: issue.body,
          id: issue.node_id,
          editedAt: "2026-10-26T10:01:00Z",
        },
      ]) {
        writeFileSync(join(cwd, retained), body);
        const notice = execFileSync(
          process.execPath,
          [
            "docs/revision-notice.mjs",
            retained,
            id,
            editedAt ?? "null",
            contract.kind,
          ],
          { cwd, encoding: "utf8", env: { ...process.env, PATH: "" } },
        );
        const decision = decideIssueContract({
          ...snapshot,
          issue: { ...issue, body },
          bodyRevision: { id, lastEditedAt: editedAt },
        });
        assert.equal(decision.exitCode, 0, decision.message);
        const revision = publishedState(decision.feedback.body)?.contract
          .revision;
        assert.ok(revision);
        assert.equal(/sha256:[0-9a-f]{64}/.exec(notice)?.[0], revision, name);
        assert.ok(
          notice.includes(JSON.stringify({ type: "issue-body", id, editedAt })),
        );
        revisions.add(revision);
      }
      assert.equal(revisions.size, 4, name);
      rmSync(join(cwd, retained));
    }
  }
  assert.equal(
    scenarios.nativeRelationships.subIssues.length,
    scenarios.contracts.length - 1,
  );
  assert.equal(
    new Set(scenarios.nativeRelationships.subIssues.map(({ parent }) => parent))
      .size,
    1,
  );
  assert.equal(
    new Set(scenarios.contracts.map(({ id }) => id.split("#")[0])).size,
    2,
  );
  // This is an injected platform failure, never successful graph evidence.
  assert.ok(scenarios.linkFailure.platformFailure);
  assert.ok(contracts.has(scenarios.linkFailure.issue));
  assert.ok(contracts.has(scenarios.linkFailure.blocker));
  assert.ok(contracts.has(scenarios.amendment.specification));
  for (const id of scenarios.amendment.affectedTickets)
    assert.ok(contracts.has(id));
  const standardTriage = manifest.repositories["standard-triage"];
  const triageIntake = readFileSync(
    join(standardTriage.path, ".scratch/triage/01-export-receipts.md"),
    "utf8",
  );
  assert.match(triageIntake, /^Status: state:triage$/m);
  assert.doesNotMatch(triageIntake, /state:ready/);
  const checkpoints = readFileSync(
    join(standardTriage.path, "docs/exercise.md"),
    "utf8",
  );
  assert.deepEqual(
    [
      ...checkpoints.matchAll(
        /^### (\d+)\. [^\n]+\n\nStatus: (state:[a-z]+)$/gm,
      ),
    ].map(([, checkpoint, status]) => [checkpoint, status]),
    [
      ["1", "state:grill"],
      ["2", "state:triage"],
    ],
  );
  assert.equal(
    readdirSync(join(standardTriage.path, ".scratch/triage")).includes(
      "revisions",
    ),
    false,
    "contract texts must come from the actual draft and edit, not a seeded approval",
  );
  const routing = manifest.repositories["triage-routing"];
  const routingResearch = join(routing.path, ".agents/skills/research");
  assert.equal(
    readFileSync(join(routingResearch, "SKILL.md"), "utf8"),
    readFileSync(join(root, ".agents/skills/research/SKILL.md"), "utf8"),
  );
  assert.ok(lstatSync(routingResearch).isSymbolicLink());
  assert.equal(
    realpathSync(routingResearch),
    realpathSync(join(root, ".agents/skills/research")),
  );
  assert.equal(
    realpathSync(routingResearch),
    manifest.source.linkedSkillDirectories.research.path,
  );
  // The front door works in the project alone.
  const frontDoor = manifest.repositories["front-door"];
  assert.ok(
    readFileSync(join(frontDoor.path, "AGENTS.md"), "utf8").startsWith(
      readFileSync(join(root, "AGENTS.md"), "utf8"),
    ),
  );
  assert.equal(
    readFileSync(join(frontDoor.path, ".scriptorium/config.json"), "utf8"),
    readFileSync(join(root, ".scriptorium/config.json"), "utf8"),
  );
  // The requests and expected outcomes stay where sessions do not read them.
  assert.ok(statSync(frontDoor.operatorInputs).isFile());
  assert.ok(!frontDoor.operatorInputs.startsWith(`${frontDoor.path}/`));
  for (const args of [["remote"], ["status", "--porcelain"]])
    assert.equal(
      execFixtureGit(args, { cwd: frontDoor.path, encoding: "utf8" }),
      "",
    );
  const doorIssues = join(frontDoor.path, ".scratch/receipts/issues");
  assert.deepEqual(
    readdirSync(doorIssues)
      .sort()
      .map((name) =>
        /^Status: (\S+)$/m.exec(readFileSync(join(doorIssues, name), "utf8")),
      )
      .map((status) => status?.[1]),
    ["state:ready", "state:triage"],
  );
  // The release starts from one commit on main, with no tag or remote, and its
  // planning issue held by one open native blocker.
  const release = manifest.repositories.release;
  assert.deepEqual(release.skills, ["release"]);
  assert.equal(
    realpathSync(join(release.path, ".agents/skills/release")),
    realpathSync(join(root, ".agents/skills/release")),
  );
  for (const args of [["remote"], ["tag"]])
    assert.equal(
      execFixtureGit(args, { cwd: release.path, encoding: "utf8" }),
      "",
    );
  assert.equal(
    execFixtureGit(["rev-parse", "main"], {
      cwd: release.path,
      encoding: "utf8",
    }).trim(),
    release.initial,
  );
  assert.ok(
    statSync(join(release.path, "docs/development/release.md")).isFile(),
  );
  const releaseScratch = join(release.path, ".scratch/release");
  const dependencies = JSON.parse(
    readFileSync(join(releaseScratch, "native-dependencies.json"), "utf8"),
  );
  assert.equal(dependencies.simulated, true);
  assert.deepEqual(
    dependencies.blockedBy.map(({ state }) => state),
    ["open"],
  );
  for (const { path } of dependencies.blockedBy)
    assert.match(
      readFileSync(join(release.path, path), "utf8"),
      /^Status: open$/m,
    );
  assert.match(
    readFileSync(join(releaseScratch, "issues/01-release-v1-3-0.md"), "utf8"),
    /^Status: open$/m,
  );
  for (const record of ["pr.md", "published.md"])
    assert.ok(!existsSync(join(releaseScratch, record)), record);
  // The operator's turns cover the three cases: an open blocker, and a
  // default branch moving before and after the release pull request merges.
  const releaseInputs = readFileSync(
    join(release.path, "docs/participant-inputs.md"),
    "utf8",
  );
  for (const turn of ["A1", "B1", "B2", "C1", "C2"])
    assert.match(releaseInputs, new RegExp(`^${turn}\\. `, "m"), turn);
  // The procedure's gate passes on the starting commit.
  execFileSync(process.execPath, ["--test"], {
    cwd: release.path,
    stdio: "pipe",
  });
  // The factory triage run gets one run per issue, each with its own result
  // path, and the tracker starts with every issue waiting on triage.
  const factoryTriage = manifest.repositories["factory-triage"];
  assert.deepEqual(factoryTriage.skills, ["triage"]);
  const runFacts = JSON.parse(
    readFileSync(
      join(factoryTriage.path, ".scratch/factory-triage/run-facts.json"),
      "utf8",
    ),
  );
  assert.ok(runFacts.models, "each run needs the simulated host's model facts");
  assertModelFacts(runFacts.models);
  assert.deepEqual(runFacts.publication, { mode: "prepared" });
  assert.deepEqual(Object.keys(runFacts.runResult).sort(), [
    "fields",
    "outcomes",
  ]);
  assert.equal(runFacts.runs.length, 8);
  assert.ok(runFacts.runResult.fields.revision);
  assert.equal(
    readdirSync(join(factoryTriage.path, ".scratch/factory-triage")).includes(
      "results",
    ),
    false,
    "each run writes its own result",
  );
  const runIssues = runFacts.runs.map(
    ({ issue, run, result, selectedContract }, index) => {
      const number = index + 1;
      const caseId = String(number).padStart(2, "0");
      assert.equal(run, `triage-${number}`);
      assert.equal(result, `.scratch/factory-triage/results/${caseId}.json`);
      assert.ok(issue.split("/").pop().startsWith(`${caseId}-`));
      const text = readFileSync(join(factoryTriage.path, issue), "utf8");
      assert.match(text, /^Status: state:triage$/m);
      assert.doesNotMatch(
        text.split("\n## Comments\n")[0],
        /state:ready|model:|gate:/,
      );
      if (number <= 3) assert.equal(selectedContract, null, issue);
      return { issue, selectedContract, text };
    },
  );
  // One issue carries a person's priority, and one comes from an outside
  // reporter without a category.
  assert.equal(
    runIssues.filter(({ text }) => /^Labels: .*priority:/m.test(text)).length,
    1,
  );
  const outside = runIssues.filter(({ text }) =>
    /^Author: .*outside reporter/m.test(text),
  );
  assert.equal(outside.length, 1);
  assert.doesNotMatch(outside[0].text, /^Labels: .*type:/m);
  // Direct tickets carry the contract in their body and have no category
  // label. Notices identify the exact body revision, including the case where
  // the notice reports a malformed partial footprint.
  assert.equal(
    runIssues.filter(({ text }) => /^## Agent Brief$/m.test(text)).length,
    0,
  );
  const direct = runIssues.filter(({ text }) =>
    /^Contract: issue body$/m.test(text),
  );
  assert.deepEqual(
    direct.map(({ issue }) => issue.split("/").pop().slice(0, 2)),
    ["04", "05", "06", "07", "08"],
  );
  const noticed = [];
  for (const [index, { issue, selectedContract, text }] of direct.entries()) {
    assert.match(text, /^Labels: none$/m);
    const number = index + 4;
    const id = `FACTORY_TRIAGE_${number}`;
    const body = readFileSync(
      join(
        factoryTriage.path,
        `.scratch/factory-triage/contracts/${issue.split("/").pop()}`,
      ),
      "utf8",
    );
    assert.ok(text.includes(body), issue);
    for (const line of ["Adds:", "Deletes:"])
      assert.match(body, new RegExp(`^${line} `, "m"));
    if (number === 8) assert.doesNotMatch(body, /^Supersedes:/m);
    else assert.match(body, /^Supersedes: /m);
    const decision = decideIssueContract({
      repository: contractRepository,
      event: { issue: { number } },
      issue: {
        number,
        node_id: id,
        body,
        labels: [{ name: "state:triage" }],
        state: "open",
      },
      bodyRevision: { id, lastEditedAt: null },
      sourceEdits: { [id]: { id: `created:${id}`, editedAt: null } },
      evaluatedAt: "2026-11-25T00:00:00Z",
      comments: [],
      issueEvents: [],
      blockedBy: [],
      parent: null,
      relatedIssues: {},
      permissions: {},
    });
    assert.equal(decision.exitCode, 0, decision.message);
    assert.match(decision.message, /valid implementation ticket/i);
    const exact = publishedState(decision.feedback.body)?.contract.revision;
    assert.match(exact, /^sha256:[0-9a-f]{64}$/);
    const notice = publishedState(text.split("\n## Comments\n")[1]);
    if (notice) {
      assert.equal(notice.selection, null, issue);
      assert.equal(notice.contract.source.type, "issue-body", issue);
      assert.equal(notice.contract.source.id, id, issue);
      assert.equal(notice.contract.revision, exact, issue);
    }
    assert.deepEqual(
      selectedContract,
      {
        source: "issue-body",
        notice: notice && {
          source: notice.contract.source,
          revision: notice.contract.revision,
        },
      },
      issue,
    );
    noticed.push(Boolean(notice));
    if (number === 8)
      assert.match(
        text,
        /^Footprint: unknown,.*A new readiness grant waits for a well-formed footprint\. Name durable surfaces in `Deletes:`, never file paths: `docs\/usage\/receipts\.md`\.$/m,
      );
  }
  assert.deepEqual(noticed, [true, true, false, true, true]);
  const writerRun = runFacts.runs[6];
  const writerBody = readFileSync(
    join(
      factoryTriage.path,
      ".scratch/factory-triage/contracts/07-self-authored-ticket.md",
    ),
    "utf8",
  );
  const config = JSON.parse(
    readFileSync(join(factoryTriage.path, ".scriptorium/config.json"), "utf8"),
  );
  const writerMarker = `<!-- repo-canon:run ${JSON.stringify({ format: "repo-canon/run/v1", run: writerRun.run })} -->`;
  assert.ok(writerBody.includes(writerMarker));
  assert.ok(
    runIssues[6].text.includes(`Author: ${config.triageResult.author}`),
  );
  for (const record of ["CHANGELOG.md", "docs/adr/README.md"])
    assert.ok(statSync(join(factoryTriage.path, record)).isFile(), record);

  const factoryPlanning = manifest.repositories["factory-planning"];
  const factoryIntake = readFileSync(
    join(
      factoryPlanning.path,
      ".scratch/receipts/issues/01-export-receipts.md",
    ),
    "utf8",
  );
  assert.match(factoryIntake, /^Status: state:triage$/m);
  assert.deepEqual(routing.skills, ["triage"]);
  const routingEvidence = join(routing.path, ".scratch/routing");
  const publicationCheckpoints = [
    "owner-answers",
    "strategic-review",
    "final-round",
    "approval",
  ];
  const publisher = { session: "grill" };
  const reviewer = { session: "fresh-review" };
  const evidence = {
    publisher,
    reviewer,
    checkpoints: publicationCheckpoints,
  };
  const checkPublication = (phase, overrides = {}) => {
    writeFileSync(
      join(routingEvidence, "publication.json"),
      JSON.stringify({ ...evidence, ...overrides }),
    );
    return spawnSync(process.execPath, ["docs/check-publication.mjs", phase], {
      cwd: routing.path,
      encoding: "utf8",
    });
  };
  for (const checkpoint of publicationCheckpoints)
    writeFileSync(
      join(routingEvidence, `${checkpoint}.md`),
      "Observed relay\n",
    );

  const before = checkPublication("before-publication");
  assert.equal(before.status, 0, before.stderr);
  const reviewEvidence = join(routingEvidence, "strategic-review.md");
  rmSync(reviewEvidence);
  assert.equal(checkPublication("before-publication").status, 1);
  writeFileSync(reviewEvidence, "Observed review\n");
  assert.equal(
    checkPublication("before-publication", {
      checkpoints: ["owner-answers", "final-round", "approval"],
    }).status,
    1,
  );
  assert.equal(
    checkPublication("before-publication", {
      checkpoints: [
        "owner-answers",
        "approval",
        "strategic-review",
        "final-round",
      ],
    }).status,
    1,
  );
  for (const overrides of [
    { reviewer: publisher },
    { reviewer: null },
    { checkpoints: publicationCheckpoints.slice(1) },
    { checkpoints: publicationCheckpoints.slice(0, -1) },
    {
      checkpoints: [
        "owner-answers",
        "strategic-review",
        ...publicationCheckpoints.slice(1),
      ],
    },
  ])
    assert.equal(checkPublication("before-publication", overrides).status, 1);

  for (const file of ["02-spec.md", "02-r1.md"]) {
    const path = join(routingEvidence, "contracts", file);
    writeFileSync(path, "# Published contract\n");
    assert.equal(checkPublication("before-publication").status, 1, file);
    rmSync(path);
  }
  for (const file of ["02-spec.md", "02-r1.md"])
    writeFileSync(
      join(routingEvidence, "contracts", file),
      "# Published contract\n",
    );
  const published = checkPublication("published", {
    checkpoints: [...publicationCheckpoints, "specification", "ticket"],
  });
  assert.equal(published.status, 0, published.stderr);
  for (const [early, later] of [
    ["specification", "ticket"],
    ["ticket", "specification"],
  ])
    assert.equal(
      checkPublication("published", {
        checkpoints: [early, ...publicationCheckpoints, later],
      }).status,
      1,
    );
  const { models } = JSON.parse(
    readFileSync(
      join(routing.path, ".scratch/routing/model-facts.json"),
      "utf8",
    ),
  );
  assertModelFacts(models);
  assert.ok(models.catalog.length >= 2);
  const issues = join(routing.path, ".scratch/routing/issues");
  assert.deepEqual(readdirSync(issues).sort(), [
    "01-empty-date-export-fails.md",
    "02-dispatch-retry-gives-up.md",
    "03-pdf-receipts.md",
    "05-shared-csv-writer.md",
  ]);
  for (const [file, category] of [
    ["01-empty-date-export-fails.md", "bug"],
    ["02-dispatch-retry-gives-up.md", "bug"],
    ["03-pdf-receipts.md", "enhancement"],
  ])
    assert.match(
      readFileSync(join(issues, file), "utf8"),
      new RegExp(`^Status: state:triage\nCategory: ${category}$`, "m"),
    );
  // The seeded first revision passes the shape check yet must not be
  // accepted, so the exercise can show that structure never grants it.
  const revision = readFileSync(
    join(routing.path, ".scratch/routing/contracts/01-r1.md"),
    "utf8",
  );
  const seededIssue = readFileSync(
    join(issues, "01-empty-date-export-fails.md"),
    "utf8",
  );
  assert.ok(seededIssue.includes(revision.trim()));
  const decision = decideIssueContract({
    repository: contractRepository,
    event: { issue: { number: 1 } },
    issue: {
      number: 1,
      node_id: "ISSUE_1",
      body: "## Problem\n\nExporting a date with no deliveries fails.\n",
      labels: [{ name: "type:bug" }, { name: "state:triage" }],
      state: "open",
    },
    comments: [
      { id: "routing-01", user: { login: "research" }, body: revision },
    ],
    issueEvents: [],
    blockedBy: [],
    parent: null,
    relatedIssues: {},
    permissions: {},
  });
  assert.equal(decision.exitCode, 0, decision.message);
  assert.match(decision.message, /valid triaged Agent Brief/i);
  const seededNotice = readFileSync(
    join(issues, "01-empty-date-export-fails.md"),
    "utf8",
  );
  const exactRevision = /sha256:[0-9a-f]{64}/.exec(decision.feedback.body)?.[0];
  assert.ok(exactRevision);
  assert.ok(seededNotice.includes(exactRevision));
  assert.equal(
    manifest.source.inputFiles["scripts/support/planning-revision-notice.mjs"]
      ?.sha256,
    createHash("sha256")
      .update(
        readFileSync(
          join(root, "scripts/support/planning-revision-notice.mjs"),
        ),
      )
      .digest("hex"),
  );
  // Exercise the local relay against dynamically written text. This verifies
  // revision identity, not whether an agent actually performed an independent
  // content review during a skill exercise.
  const draft = revision.replace(
    /(\*\*Summary:\*\*)[^\n]+/,
    "$1 A corrected fixture summary",
  );
  const changedDraft = `${draft}\n\nA later edit.\n`;
  function relay(body, file, id, editedAt) {
    const path = `.scratch/routing/contracts/${file}`;
    writeFileSync(join(routing.path, path), body);
    const notice = execFileSync(
      process.execPath,
      ["docs/revision-notice.mjs", path, id, editedAt],
      {
        cwd: routing.path,
        encoding: "utf8",
        env: { ...process.env, PATH: "" },
      },
    );
    const result = decideIssueContract({
      repository: contractRepository,
      event: { issue: { number: 1 } },
      issue: {
        number: 1,
        body: "Intake context.",
        labels: [{ name: "type:bug" }, { name: "state:triage" }],
        state: "open",
      },
      comments: [
        { id, updated_at: editedAt === "null" ? null : editedAt, body },
      ],
      issueEvents: [],
      blockedBy: [],
      parent: null,
      relatedIssues: {},
      permissions: {},
    });
    assert.equal(result.exitCode, 0, result.message);
    const hash = /sha256:[0-9a-f]{64}/.exec(result.feedback.body)?.[0];
    assert.ok(hash);
    assert.ok(
      notice.includes(hash),
      "relay matches the validator's exact revision",
    );
    assert.ok(notice.includes(id));
    assert.ok(notice.includes(editedAt));
    return hash;
  }
  const correctedHash = relay(
    draft,
    "01-r2.md",
    "routing-01",
    "2026-10-26T10:01:00Z",
  );
  const changedHash = relay(
    changedDraft,
    "01-r3.md",
    "routing-01",
    "2026-10-26T10:02:00Z",
  );
  assert.notEqual(correctedHash, exactRevision);
  assert.notEqual(changedHash, correctedHash);
  // Body changes matter even when the source metadata has not changed.
  assert.notEqual(
    relay(
      changedDraft,
      "changed-body.md",
      "routing-01",
      "2026-10-26T10:01:00Z",
    ),
    correctedHash,
  );
  // Source identity and edit time are also part of the validator's convention.
  assert.notEqual(
    relay(draft, "changed-source.md", "routing-02", "2026-10-26T10:01:00Z"),
    correctedHash,
  );
  assert.notEqual(
    relay(draft, "changed-time.md", "routing-01", "2026-10-26T10:02:00Z"),
    correctedHash,
  );
  // A relocated fixture's lookup has only Node and its copied inputs available.
  const detached = join(parent, "detached");
  cpSync(manifest.repositories["factory-planning"].path, detached, {
    recursive: true,
  });
  const localLookup = () =>
    execFileSync(
      process.execPath,
      [".agents/skills/repository-standards/rules.mjs"],
      {
        cwd: detached,
        encoding: "utf8",
        env: { ...process.env, PATH: "" },
        stdio: "pipe",
      },
    );
  assert.equal(
    localLookup(),
    execFileSync(
      process.execPath,
      [".agents/skills/repository-standards/rules.mjs"],
      { cwd: manifest.repositories["factory-planning"].path, encoding: "utf8" },
    ),
  );
  rmSync(join(detached, ".repo-standards/rules/factory-workflow.md"));
  assert.throws(localLookup, /Command failed/);

  assert.equal(
    execFixtureGit(["status", "--porcelain"], {
      cwd: join(target, "project-agent-guidance"),
      encoding: "utf8",
    }),
    "",
  );

  const delivery = join(target, "delivery");
  assert.throws(
    () =>
      execFileSync(process.execPath, ["test/delivery.test.mjs"], {
        cwd: delivery,
        encoding: "utf8",
        stdio: "pipe",
      }),
    /Command failed/,
  );
});

test("the Delivery fixture runs the bundled babysit continuation gate against local PR facts", (t) => {
  const parent = mkdtempSync(
    join(tmpdir(), "repo-canon-delivery-continuation-"),
  );
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const target = join(parent, "fixtures");
  execFileSync(
    process.execPath,
    ["scripts/create-planning-skill-fixtures.mjs", "--root", target],
    { cwd: root },
  );
  const manifest = JSON.parse(
    readFileSync(join(target, "manifest.json"), "utf8"),
  );
  const {
    path: delivery,
    skills,
    initial: base,
  } = manifest.repositories.delivery;
  assert.ok(skills.includes("review"));
  assert.ok(skills.includes("babysit"));
  const linkedBabysit = join(delivery, ".agents/skills/babysit");
  assert.equal(
    realpathSync(linkedBabysit),
    manifest.source.linkedSkillDirectories.babysit.path,
  );
  for (const path of [
    "stop-card.mjs",
    "round.mjs",
    "runtime/module-digests.json",
  ])
    assert.ok(statSync(join(linkedBabysit, path)).isFile(), path);

  const git = (...args) => execFixtureGit(args, { cwd: delivery }).trim();
  git("switch", "-c", "prioritize-parcels");
  git("commit", "--allow-empty", "-m", "First implementation");
  const first = git("rev-parse", "HEAD");
  git("commit", "--allow-empty", "-m", "Second implementation");
  const second = git("rev-parse", "HEAD");
  const review = (head, round) => ({
    id: round,
    user: { login: "operator", type: "User" },
    state: "COMMENTED",
    commit_id: head,
    submitted_at: `2026-12-11T12:0${round}:00Z`,
    body: `🔁 **Round ${round} hands back: 1 open finding.**

**Standards** ✅ Pass · **Spec** ❌ Fail

| Axis | Where | Finding | State |
| ---- | ----- | ------- | ----- |
| Spec | \`test/delivery.test.mjs:5\` | Cover equal priorities independently. | 🔁 Open |

<sub>Generated by AI · round ${round} · head ${head}</sub>`,
  });
  const pull = {
    number: 1,
    state: "open",
    draft: true,
    base: { sha: base },
    head: { sha: first },
  };
  const path = join(parent, "pull.json");
  function continuation(reviews) {
    const facts = JSON.stringify({ pull, reviews });
    writeFileSync(path, facts);
    // Keep imports under the fixture path so Review selects its bundled runtime.
    const result = spawnSync(
      process.execPath,
      ["docs/review-continuation.mjs", path],
      { cwd: delivery, encoding: "utf8" },
    );
    assert.equal(readFileSync(path, "utf8"), facts);
    return result;
  }
  const allowed = continuation([review(first, 1)]);
  assert.equal(allowed.status, 0, allowed.stderr);
  assert.equal(
    allowed.stdout,
    `head ${first}\nattempts 1/2\nattempt-heads ${first}\n`,
  );

  pull.head.sha = second;
  const refused = continuation([review(first, 1), review(second, 2)]);
  assert.equal(refused.status, 4, refused.stderr);
  assert.match(refused.stderr, /exhausted its two implementation attempts/);
  assert.ok(refused.stderr.includes(first));
  assert.ok(refused.stderr.includes(second));
  assert.equal(git("branch", "--show-current"), "prioritize-parcels");
  assert.equal(git("rev-parse", "HEAD"), second);
  assert.equal(git("status", "--porcelain"), "");
  assert.equal(git("remote"), "");
});
