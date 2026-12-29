import { interpretMarkdown } from "../operations/lib/rendered-markdown.mjs";
import { localLinks } from "../operations/lib/local-markdown-links.mjs";
import { marked } from "../vendor/marked/marked.esm.js";
import { declarations } from "../scripts/standards-declarations.mjs";
import {
  checkSkillWords,
  directoryTree,
  entryPoints,
  readSet,
} from "../scripts/read-set.mjs";
import { execFixtureGit } from "../scripts/support/fixture-git.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  basePaths,
  ownedSkills,
  snapshotIdentity,
} from "../scripts/upstream-bases.mjs";
import { decideIssueContract } from "./helpers/contract-decision.mjs";
import {
  completeReview,
  holdingReview,
} from "../.agents/skills/babysit/review-outcome.mjs";
import { statusMarkers } from "../vendor/repo-canon/validate-issue-contract.mjs";
import {
  completeAgentBrief,
  featureBody,
  repository,
} from "./helpers/issue-contracts.mjs";
import { fileDeclarations } from "./helpers/documentation.mjs";
import { declaredOperations, invokeCheck } from "./helpers/operation.mjs";

// Run the shipped documentation checks against the repository's documentation.
// Source-side guidance, discovery instructions, and vendored material stay out
// of the repository's documentation scope.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rootDocuments = ["GLOSSARY.md", "authoring-notes.md"];

// The CLI's discovery observation refuses any file larger than this, which would
// reject the whole inspection before it reports anything.
const observationFileLimit = 8 * 1024 * 1024;

function trackedFiles() {
  return execFixtureGit(["-C", root, "ls-files", "-z"], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 64,
  })
    .split("\0")
    .filter(Boolean);
}

// Read every source reference in the authored manifest, across both profiles.
// Directory references select their descendants; adopter target paths do not.
function sourceInputFiles() {
  const paths = new Set(["standards.yaml"]);
  for (const declaration of manifestDeclarations())
    for (const field of ["exact", "guidance", "rules", "discovery", "source"])
      if (declaration[field]) paths.add(declaration[field]);
  for (const { run } of declaredOperations(root)) {
    paths.add(run.script);
    for (const path of run.resources ?? []) paths.add(path);
  }

  return [...paths].flatMap((path) =>
    lstatSync(join(root, path)).isDirectory()
      ? snapshotFiles(join(root, path)).map((file) => `${path}/${file}`)
      : [path],
  );
}

function pinnedDocumentReference(reference, { tags, branches }) {
  if (/^[a-f0-9]{40}\//i.test(reference)) return true;
  const longestTag = Math.max(
    0,
    ...tags
      .filter((tag) => reference.startsWith(`${tag}/`))
      .map((tag) => tag.length),
  );
  return (
    longestTag > 0 &&
    !branches.some(
      (branch) =>
        reference.startsWith(`${branch}/`) && branch.length >= longestTag,
    )
  );
}

test("GitHub document pins accept tags and full commits, and reject branches", () => {
  const refs = {
    tags: ["scriptorium-v1.0.1", "release/candidate", "ambiguous"],
    branches: ["main", "release", "scriptorium-v1.0.1/next", "ambiguous"],
  };
  for (const reference of [
    "scriptorium-v1.0.1/factory/docs/usage/sandbox-image.md",
    "release/candidate/docs/README.md",
    "f0b6f1083b439a60059d3627a1bd9b03ddaadf88/docs/README.md",
  ])
    assert.ok(pinnedDocumentReference(reference, refs), reference);
  for (const reference of [
    "main/docs/README.md",
    "feature/contract/docs/README.md",
    "scriptorium-v2.0.0/docs/README.md",
    "scriptorium-v1.0.1-extra/docs/README.md",
    "f0b6f10/docs/README.md",
    "scriptorium-v1.0.1/next/docs/README.md",
    "ambiguous/docs/README.md",
  ])
    assert.ok(!pinnedDocumentReference(reference, refs), reference);
});

test("every lutzseverino GitHub document link in source inputs is pinned", () => {
  const refsByRepository = new Map();
  for (const path of sourceInputFiles()) {
    let text = readFileSync(join(root, path), "utf8");
    if (path.endsWith(".schema.json")) {
      // The schema identifier names a machine resource independently of prose links.
      const schema = JSON.parse(text);
      delete schema.$id;
      text = JSON.stringify(schema);
    }
    for (const [url, repository, encodedReference] of text.matchAll(
      /https?:\/\/github\.com\/lutzseverino\/([\w.-]+)\/(?:blob|tree)\/([^\s<>"'`()[\]{}]+)/gi,
    )) {
      const reference = decodeURIComponent(encodedReference);
      if (/^[a-f0-9]{40}\//i.test(reference)) continue;
      if (!refsByRepository.has(repository)) {
        // Ref names alone cannot distinguish a tag from an arbitrary branch.
        // Read published refs without using another GitHub identity.
        const refs = execFixtureGit(
          [
            "ls-remote",
            "--refs",
            `https://github.com/lutzseverino/${repository}.git`,
            "refs/tags/*",
            "refs/heads/*",
          ],
          { encoding: "utf8", timeout: 30_000 },
        );
        refsByRepository.set(repository, {
          tags: [...refs.matchAll(/\trefs\/tags\/(.+)$/gm)].map(
            ([, tag]) => tag,
          ),
          branches: [...refs.matchAll(/\trefs\/heads\/(.+)$/gm)].map(
            ([, branch]) => branch,
          ),
        });
      }
      assert.ok(
        pinnedDocumentReference(reference, refsByRepository.get(repository)),
        `${path}: pin ${url} to a published tag or full commit SHA`,
      );
    }
  }
});

// ADR 0031 renamed the workflow states and categories into label families and
// removed `factory:needs-input`. Installed text names only the new labels; the
// vendored upstream snapshot and each skill's credits describe upstream's own
// roles, the triage label mapping's first column names them,
// the canonical label metadata and its exact runtime copy name the former
// labels setup renames, and migration guidance names the split labels setup
// retains.
test("no source input names a retired label outside migration references", () => {
  const former =
    /(?<![\w-])(?:needs-triage|needs-info|ready-for-agent|ready-for-human|needs-input|needsInput)(?![\w-])/;
  const labelMetadata = "operations/lib/canonical-labels.mjs";
  const labelMetadataText = readFileSync(join(root, labelMetadata), "utf8");
  for (const path of sourceInputFiles()) {
    if (
      path.startsWith("vendor/") ||
      path.endsWith("/CREDITS.md") ||
      path === labelMetadata
    )
      continue;
    let text = readFileSync(join(root, path), "utf8");
    if (
      path === `.agents/skills/orchestrate/runtime/${labelMetadata}` &&
      text === labelMetadataText
    )
      continue;
    if (path === "docs/agents/triage-labels.md")
      text = text.replace(/^\| `[\w-]+` +\|/gm, "|");
    if (path === "guidance/github-repository-configuration.md")
      text = text.replace(/`(?:needs-info|factory:needs-input)`/g, "");
    assert.doesNotMatch(text, former, path);
  }
});

test("no source input names the retained source layout", () => {
  // Repository Standards runs and retains source inputs; they cite its
  // commands, never where it keeps them.
  for (const path of sourceInputFiles())
    assert.ok(
      !readFileSync(join(root, path), "utf8").includes(
        ".repo-standards/inputs/source",
      ),
      `${path} names .repo-standards/inputs/source`,
    );
});

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

// The orchestrate skill's previous procedure links these references.
const orchestrateReferences = [
  "templates.md",
  "launches.md",
  "close.md",
  "intake.md",
];

function operation(name) {
  return fileURLToPath(new URL(`../operations/${name}`, import.meta.url));
}

function documentationScope() {
  const documentation = trackedFiles()
    .filter(
      (path) =>
        path.startsWith("docs/") &&
        path.toLocaleLowerCase("en-US").endsWith(".md"),
    )
    .filter(
      (path) => !fileDeclarations().some(({ target }) => path === target),
    );
  return [...documentation, ...rootDocuments].sort();
}

test("the repository passes the documentation navigation check at its root", () => {
  const outcome = invokeCheck(operation("check-documentation.mjs"), root, {
    operation: {
      declaration: "documentation",
      phase: "checks",
      id: "documentation-navigation",
    },
    declarations: fileDeclarations(),
    allowedTargets: { paths: documentationScope(), directories: [] },
  });

  assert.equal(outcome.status, 0, outcome.stderr);
  assert.equal(outcome.result.status, "passed", outcome.result.message);
});

test("the repository passes the Repository README check at its root", () => {
  const outcome = invokeCheck(operation("check-repository-readme.mjs"), root, {
    operation: {
      declaration: "repository-readme",
      phase: "checks",
      id: "repository-readme-structure",
    },
    allowedTargets: { paths: ["README.md"], directories: [] },
  });

  assert.equal(outcome.status, 0, outcome.stderr);
  assert.equal(outcome.result.status, "passed", outcome.result.message);
});

// The factory's repository files, which only the factory profile installs.
const factoryFiles = [
  ".scriptorium/config.json",
  ".scriptorium/Dockerfile",
  ".github/workflows/sandbox-image.yml",
  "vendor/repo-canon/sandbox-image.mjs",
];

test("the standard profile installs no factory file, and the factory profile adds exactly the factory's", () => {
  const profiles = declarations(root);
  assert.deepEqual(Object.keys(profiles), ["standard", "factory", "workbench"]);
  for (const path of factoryFiles)
    assert.ok(!profiles.standard.some(({ target }) => target === path));
  assert.ok(!profiles.standard.some(({ id }) => id === "factory-workflow"));
  assert.deepEqual(
    profiles.factory.filter(
      ({ id }) => !profiles.standard.some((entry) => entry.id === id),
    ),
    [
      {
        id: "skill-factory",
        kind: "skill",
        name: "factory",
        source: ".agents/skills/factory",
      },
      {
        id: "factory-configuration",
        kind: "file",
        target: ".scriptorium/config.json",
        exact: ".scriptorium/config.json",
      },
      {
        id: "factory-workflow",
        kind: "repository",
        rules: "rules/factory-workflow.md",
        guidance: "guidance/factory-workflow.md",
        discovery: "discovery/factory-workflow.md",
        checks: [
          {
            id: "factory-label-roles",
            run: {
              executable: "node",
              script: "operations/check-factory-label-roles.mjs",
              resources: [
                "operations/lib/local-check.mjs",
                "operations/lib/factory-label-roles.mjs",
              ],
              arguments: [],
            },
            prerequisite: {
              "version-arguments": ["--version"],
              version: ">=24.0.0 <25.0.0 || >=26.0.0 <27.0.0",
            },
            "timeout-seconds": 30,
          },
        ],
      },
      {
        id: "factory-sandbox-image",
        kind: "repository",
        targets: {
          paths: [
            ".scriptorium/Dockerfile",
            ".factory/Dockerfile",
            ".factory/config.json",
          ],
          directories: [],
        },
        rules: "rules/factory-sandbox-image.md",
        guidance: "guidance/factory-sandbox-image.md",
      },
      {
        id: "factory-sandbox-image-command",
        kind: "file",
        target: "vendor/repo-canon/sandbox-image.mjs",
        exact: "vendor/repo-canon/sandbox-image.mjs",
      },
      {
        id: "factory-sandbox-image-workflow",
        kind: "file",
        "check-locations": ["github"],
        target: ".github/workflows/sandbox-image.yml",
        exact: ".github/workflows/sandbox-image.yml",
      },
    ],
  );
});

test("both profiles inherit the exact standards update workflow, installed only at github, from defaults", () => {
  for (const profile of ["standard", "factory"])
    assert.deepEqual(
      declarations(root)[profile].find(
        ({ id }) => id === "standards-update-workflow",
      ),
      {
        id: "standards-update-workflow",
        kind: "file",
        "check-locations": ["github"],
        target: ".github/workflows/standards-update.yml",
        exact: ".github/workflows/standards-update.yml",
      },
    );
});

test("the standards retire the in-repository factory, its sandbox base, and the issue-contract kind runtime", () => {
  const manifest = JSON.stringify(declarations(root));
  for (const retired of [
    ".sandcastle",
    "sandbox-image-base",
    "check-sandbox-image",
    "issue-contract-kind",
  ])
    assert.ok(!manifest.includes(retired), `standards.yaml names ${retired}`);
  for (const path of [
    ".sandcastle",
    "operations/check-sandbox-image.mjs",
    "operations/sandbox-image-base.Dockerfile",
    "operations/lib/issue-contract-kind.mjs",
  ])
    assert.ok(!existsSync(join(root, path)), `${path} is retired`);
});

// Each declaration with rules or adoption guidance, across both profiles, and
// its decided outcome, as ADR 0016 decides. A guidance split moves a
// declaration's entry to `rules` or `both`.
const requirementOutcomes = {
  comments: "both",
  planning: "both",
  documentation: "both",
  "factory-workflow": "both",
  "factory-sandbox-image": "both",
  "git-attributes": "both",
  "github-repository-configuration": "both",
  "project-agent-guidance": "both",
  "project-readmes": "both",
  "repository-license": "both",
  "repository-readme": "both",
  "typescript-node-stack": "both",
  "typescript-astro-stack": "both",
  "typescript-vite-stack": "both",
};

test("self-adoption leaves Repo Canon's own installed source unvendored", () => {
  const paths = [
    "vendor/repo-canon/validate-issue-contract.mjs",
    "vendor/repo-canon/validate.mjs",
    "operations/lib/rendered-markdown.mjs",
    "operations/lib/factory-labels.mjs",
    "operations/lib/canonical-labels.mjs",
    ".agents/skills/triage/ready.mjs",
    ".agents/skills/review/round.mjs",
    ".agents/skills/code-review/ownership-facts.mjs",
    ...readdirSync(join(root, ".agents/skills/babysit"), {
      recursive: true,
      encoding: "utf8",
    })
      .filter((name) => name.endsWith(".mjs"))
      .map((name) => `.agents/skills/babysit/${name}`),
  ];
  const attributes = execFixtureGit(
    ["-C", root, "check-attr", "linguist-vendored", "--", ...paths],
    { encoding: "utf8" },
  );
  assert.deepEqual(
    attributes.trim().split("\n"),
    paths.map((path) => `${path}: linguist-vendored: unspecified`),
  );
});

// Every declaration in `standards.yaml`, with the source files its `guidance`
// and `rules` fields name.
function manifestDeclarations() {
  return [
    ...new Map(
      Object.values(declarations(root))
        .flat()
        .map((entry) => [JSON.stringify(entry), entry]),
    ).values(),
  ];
}

test("each declaration with rules or adoption guidance has its decided outcome", () => {
  const outcomes = Object.fromEntries(
    manifestDeclarations()
      .filter(({ guidance, rules }) => guidance || rules)
      .map(({ id, guidance, rules }) => [
        id,
        guidance && rules ? "both" : rules ? "rules" : "guidance",
      ]),
  );
  assert.deepEqual(outcomes, requirementOutcomes);
});

test("planning policy has a declared home reached by guide pointers and entry points", () => {
  for (const profile of ["standard", "factory"]) {
    const planning = declarations(root)[profile].find(
      ({ id }) => id === "planning",
    );
    assert.equal(planning?.rules, "rules/planning.md");
  }
  assert.ok(!declarations(root).workbench.some(({ id }) => id === "planning"));
  const guide = interpretMarkdown(read("CONTRIBUTING.md"));
  const rules = interpretMarkdown(read("rules/planning.md"));
  for (const heading of [
    "Triage",
    "Readiness",
    "Findings",
    "Owner questions",
  ]) {
    const section = guide.sections([heading]).values().next().value[0];
    assert.ok(section, heading);
    const blocks = marked
      .lexer(section.source)
      .filter(({ type }) => type !== "space");
    assert.deepEqual(
      blocks.map(({ type }) => type),
      ["paragraph"],
      heading,
    );
    const [target] = section.content.text().links;
    assert.equal(
      target,
      `.repo-standards/rules/planning.md#${heading.toLowerCase().replaceAll(" ", "-")}`,
      heading,
    );
    assert.ok(
      rules.headings.some(({ name }) => name === heading),
      heading,
    );
  }
  const tree = directoryTree(root);
  for (const name of ["factory", "triage", "implement", "review"])
    assert.ok(readSet(tree, name).members.includes("rules/planning.md"), name);
});

test("the contribution guide leaves documentation rules to their declaration", () => {
  assert.ok(
    !interpretMarkdown(read("CONTRIBUTING.md")).headings.some(
      ({ folded }) => folded === "documentation",
    ),
  );
});

test("the source keeps each rule in one place, with web stacks sharing their source", () => {
  const rules = manifestDeclarations().filter(({ rules }) => rules);
  for (const { id, rules: path } of rules)
    assert.equal(
      path,
      ["typescript-astro-stack", "typescript-vite-stack"].includes(id)
        ? "rules/typescript-web-stacks.md"
        : `rules/${id}.md`,
      `${id} keeps its rules in rules/`,
    );
  assert.deepEqual(
    readdirSync(join(root, "rules")).sort(),
    [
      ...new Set(rules.map(({ rules: path }) => path.slice("rules/".length))),
    ].sort(),
    "rules/ holds only declared rules",
  );
  assert.ok(
    !documentationScope().some((path) => path.startsWith("rules/")),
    "rules stay outside this repository's documentation scope",
  );
});

// Phrases that mark a one-time adoption step, which belongs in adoption
// guidance and never in rules: an assessment instruction, a question for the
// maintainer, a migration, or a step of the adoption run.
const oneTimeStepMarkers = [
  /\bassess\b[^.]*?\bas\b/i,
  /\bask(?:s|ing)? (?:the )?maintainers?\b/i,
  /\buntil the maintainer answers\b/i,
  /\bduring (?:an|the) (?:update|adoption)\b/i,
  /\bmigrat(?:e|es|ion|ions)\b/i,
  /\bbefore adoption continues\b/i,
  /\bstops the run\b/i,
];

function oneTimeSteps(text) {
  const flowed = text.replaceAll(/\s+/g, " ");
  return oneTimeStepMarkers
    .map((marker) => marker.exec(flowed)?.[0])
    .filter(Boolean);
}

test("the one-time step markers find each kind of step", () => {
  for (const [text, step] of [
    [
      "Assess `repository-license` as\n`blocked`.",
      "Assess `repository-license` as",
    ],
    ["Otherwise, ask the maintainer to name it.", "ask the maintainer"],
    ["During an update, move the file.", "During an update"],
    ["Until the maintainer answers, wait.", "Until the maintainer answers"],
  ])
    assert.deepEqual(oneTimeSteps(text), [step], text);
  assert.deepEqual(
    oneTimeSteps("Assess purpose against evidence. Keep it as it is."),
    [],
  );
});

test("no rules file holds a one-time adoption step", () => {
  for (const { id, rules } of manifestDeclarations().filter(
    ({ rules }) => rules,
  ))
    assert.deepEqual(
      oneTimeSteps(readFileSync(join(root, rules), "utf8")),
      [],
      `${id}'s rules hold one-time steps; move them to its adoption guidance`,
    );
});

test("reviewer schema and wait policy have a single home in the GitHub rules", () => {
  assert.doesNotMatch(
    read(".agents/skills/babysit/SKILL.md"),
    /commentMarker|responseMinutes|"version"|onOpen|reviewRequests|5 minutes|30 minutes/,
  );
  assert.doesNotMatch(
    read("CONTRIBUTING.md"),
    /bounds\.responseMinutes|bounds\.reviewMinutes|5 minutes|merging agent comments/,
  );
});

test("neither the GitHub rules nor babysit names a particular reviewer", () => {
  const { account } = JSON.parse(
    readFileSync(join(root, ".github/pull-request-reviewer.json"), "utf8"),
  );
  for (const path of [
    "rules/github-repository-configuration.md",
    ".agents/skills/babysit/SKILL.md",
  ]) {
    const text = readFileSync(join(root, path), "utf8");
    assert.ok(!text.includes(account), `${path} names ${account}`);
    assert.doesNotMatch(text, /codex|copilot|coderabbit/i, path);
  }
});

// #1041 lands after #1042, adding the planning pointer and its reviewed cap edit.
// Later growth needs a reviewed edit.
const agentMapLineLimit = 24;

function mapProfiles() {
  return Object.values(declarations(root)).filter((entries) =>
    entries.some(
      ({ target, exact }) => target === "AGENTS.md" && exact === "AGENTS.md",
    ),
  );
}

function oneMapSentence(text) {
  // Read rendered text so dots in link targets and inline code do not count.
  const content = interpretMarkdown(
    text.replace(/`[^`]*`/g, "code"),
  ).content.text().text;
  const endings = content.match(/[.!?](?:\s|$)/g) ?? [];
  return endings.length === 1 && /[.!?]$/.test(content.trim());
}

function agentMapFailures(text, limit = agentMapLineLimit) {
  const failures = [];
  const lines = text
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n").length;
  if (lines > limit)
    failures.push(`AGENTS.md has ${lines} lines, limit ${limit}`);
  let section = "";
  let routing = 0;
  let title = false;
  let skills = false;
  for (const token of marked.lexer(text)) {
    if (token.type === "space") continue;
    if (token.type === "heading") {
      if (token.depth === 1 && !title && !section) title = true;
      else if (token.depth === 2 && token.text === "Agent skills" && !skills)
        skills = true;
      else
        failures.push("AGENTS.md headings must label the map and Agent skills");
      section = token.depth === 2 ? token.text : "";
      continue;
    }
    if (token.type === "list" && !token.ordered) {
      for (const item of token.items) {
        const links = localLinks(
          root,
          "AGENTS.md",
          interpretMarkdown(item.text).content.elements,
        );
        if (
          !links.some(({ path, broken }) => {
            if (!path || path === "AGENTS.md") return false;
            // Self-adoption can lag this source. Resolve installed-rule
            // targets through the declarations every map adopter installs.
            if (path.startsWith(".repo-standards/rules/"))
              return mapProfiles().every((entries) =>
                entries.some(
                  ({ rules, optional }) =>
                    rules &&
                    !optional &&
                    path === `.repo-standards/${rules}` &&
                    existsSync(join(root, rules)),
                ),
              );
            return !broken;
          })
        )
          failures.push("AGENTS.md entry needs a local path link");
        if (item.tokens.some(({ type }) => !["text", "space"].includes(type)))
          failures.push("AGENTS.md entry must be one paragraph");
        if (!oneMapSentence(item.text))
          failures.push("AGENTS.md entry must be one sentence");
      }
      continue;
    }
    if (
      token.type === "paragraph" &&
      section === "Agent skills" &&
      routing++ === 0
    ) {
      // Rewording the routing sentence needs no assertion changes (ADR 0032).
      if (oneMapSentence(token.text)) continue;
    }
    failures.push(
      "AGENTS.md holds prose outside its routing sentence or non-map content",
    );
  }
  return failures;
}

test("AGENTS.md is a stable map with one routing sentence", () => {
  assert.deepEqual(agentMapFailures(read("AGENTS.md")), []);
  assert.ok(
    mapProfiles().length > 0,
    "adoption installs the checked map exactly",
  );
});

test("AGENTS.md map check accepts reworded entries and routing", () => {
  assert.deepEqual(
    agentMapFailures(`# Agent guidance

- Before a change: [contribution guide](CONTRIBUTING.md).

## Agent skills

Choose the appropriate skill from the installed stages.

- Before delegating: [method](.agents/skills/implement/DELEGATION.md).
`),
    [],
  );
});

test("AGENTS.md map check resolves declared installed rules from source inputs", () => {
  assert.deepEqual(
    agentMapFailures(
      "# Contributor map\n\n- Before planning: [planning rules](.repo-standards/rules/planning.md).\n",
    ),
    [],
  );
});

test("AGENTS.md map check rejects rule prose, missing path links and excess lines", () => {
  const map =
    "# Agent guidance\n\n- Before changing: [guide](CONTRIBUTING.md).\n";
  for (const invalid of [
    `${map}\nAlways run validation.\n`,
    "# Agent guidance\n\n- Before changing: [guide](CONTRIBUTING.md). Always run validation before pushing.\n",
    `${map}\n## Always rebase before you push\n`,
    `${map}\n# Always rebase before you push\n`,
    `${map}\n### Always rebase before you push\n`,
    "# Agent guidance\n\n- Before changing: read the guide.\n",
    "# Agent guidance\n\n- Before changing: [guide](https://example.com/guide).\n",
    `${map}\n## Agent skills\n\nRoute by outcome. Also run validation.\n`,
    `${map}\n## Agent skills\n\nRoute by outcome.\n\nAlways run validation.\n`,
    `${map}\n## Other section\n\nRoute by outcome.\n`,
    `${map}\n> Always run validation.\n`,
    "# Agent guidance\n\n- Before changing: [missing](missing-file.md).\n",
    "# Agent guidance\n\n- Before planning: [missing](.repo-standards/rules/missing.md).\n",
    "# Agent guidance\n\n- Before factory work: [factory rules](.repo-standards/rules/factory-workflow.md).\n",
    "# Agent guidance\n\n- Before Node work: [stack rules](.repo-standards/rules/typescript-node-stack.md).\n",
  ])
    assert.ok(agentMapFailures(invalid).length > 0, invalid);
  assert.deepEqual(agentMapFailures(map, 3), []);
  assert.match(agentMapFailures(map, 2).join("\n"), /3 lines, limit 2/);
});

test("standards.yaml declares no repository-owned optional policy file", () => {
  assert.doesNotMatch(
    JSON.stringify(declarations(root)),
    /pull-request-reviewer\.json|factory-review-policy\.json|factory-model-policy\.json/,
  );
});

// Configuration version 3 maps each run kind a repository turns on to a skill
// and its arguments; policy and host own execution choices. Labels belong to the
// `state:`, `gate:`, `factory:` and `priority:` families (ADR 0031), distinct
// ignoring case. Triage needs the triage result its readiness is checked
// against (ADR 0030). This repository imports no factory code, so the shape
// is checked here.
// Seam (deferred): Scriptorium's label-role set, copied from its released schema; consumers: 1; extract at 3.
const runKindNames = ["triage", "implement", "review"];
const labelRoles = [
  "triage",
  "reporter",
  "grill",
  "owner",
  "carried",
  "ready",
  "ownerReview",
  "majorRelease",
  "running",
  "paused",
  "failed",
  "skip",
  "hold",
  "releaseHold",
  "priorityHigh",
  "priorityNormal",
  "priorityLow",
];

function trimmed(value) {
  return (
    typeof value === "string" && value.length > 0 && value.trim() === value
  );
}

function factoryConfigurationFailure(configuration) {
  if (configuration?.version !== 3)
    return `version ${configuration?.version} is not 3`;
  const allowed = [
    "$schema",
    "version",
    "labels",
    "modelLabelPrefix",
    "runKinds",
    "contractResult",
    "triageResult",
    "comments",
  ];
  const unknown = Object.keys(configuration).filter(
    (key) => !allowed.includes(key),
  );
  if (unknown.length) return `unknown fields: ${unknown.join(", ")}`;
  const labels = Object.entries(configuration.labels ?? {});
  const roles = labels.map(([role]) => role);
  if (roles.some((role) => !labelRoles.includes(role)))
    return `unknown label roles: ${roles.filter((role) => !labelRoles.includes(role)).join(", ")}`;
  if (!labels.every(([, name]) => trimmed(name)))
    return "labels need trimmed names";
  if (
    !labels.every(([, name]) => /^(?:state|gate|factory|priority):/.test(name))
  )
    return "labels outside the state:, gate:, factory: and priority: families";
  if (
    new Set(labels.map(([, name]) => name.toLowerCase())).size !== labels.length
  )
    return "labels are not distinct ignoring case";
  for (const role of ["ready", "running", "failed", "paused"])
    if (!configuration.labels?.[role]) return `labels.${role} is missing`;
  if (!trimmed(configuration.modelLabelPrefix))
    return "modelLabelPrefix is missing";
  for (const result of ["contractResult", "triageResult"]) {
    const value = configuration[result];
    if (value === undefined && result === "triageResult") continue;
    if (!trimmed(value?.marker) || !trimmed(value?.author))
      return `${result} needs a marker and an author`;
  }
  const kinds = configuration.runKinds ?? {};
  if (!kinds.implement) return "the implement run kind is missing";
  for (const [kind, run] of Object.entries(kinds)) {
    if (!runKindNames.includes(kind)) return `unknown run kind ${kind}`;
    if (!trimmed(run?.skill) || typeof run.arguments !== "string")
      return `runKinds.${kind} needs a skill and arguments`;
    const fields = ["skill", "arguments", "resultLabels"];
    if (kind === "review") fields.push("differentProvider");
    if (Object.keys(run).some((key) => !fields.includes(key)))
      return `runKinds.${kind} has an unknown field`;
    if (
      run.resultLabels !== undefined &&
      (!Array.isArray(run.resultLabels) ||
        !run.resultLabels.every(trimmed) ||
        new Set(run.resultLabels).size !== run.resultLabels.length)
    )
      return `runKinds.${kind}.resultLabels needs distinct trimmed names`;
    if (
      run.differentProvider !== undefined &&
      typeof run.differentProvider !== "boolean"
    )
      return "runKinds.review.differentProvider is not a boolean";
  }
  if (kinds.triage) {
    for (const role of ["triage", "reporter", "grill", "owner"])
      if (!configuration.labels?.[role]) return `triage needs labels.${role}`;
    if (!configuration.triageResult) return "triage needs a triageResult";
  }
  return null;
}

test("the factory configuration is version 3 with Repo Canon's three run kinds", () => {
  const configuration = JSON.parse(
    readFileSync(join(root, ".scriptorium/config.json"), "utf8"),
  );
  assert.equal(factoryConfigurationFailure(configuration), null);
  assert.equal(configuration.labels.carried, "state:carried");
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(configuration.runKinds).map(([kind, { skill }]) => [
        kind,
        skill,
      ]),
    ),
    { triage: "triage", implement: "implement", review: "review" },
  );
  for (const skill of runKindNames)
    assert.ok(existsSync(join(root, ".agents/skills", skill, "SKILL.md")));
  assert.equal(configuration.runKinds.review.differentProvider, true);
  assert.deepEqual(configuration.runKinds.triage.resultLabels, [
    "type:",
    "model:",
    "priority:",
    "factory:skip",
  ]);
  assert.equal(
    configuration.contractResult.author,
    "github-actions[bot]",
    "the issue-contract workflow posts the contract result",
  );
});

test("the factory configuration check rejects version 2 and malformed version 3", () => {
  const shipped = JSON.parse(
    readFileSync(join(root, ".scriptorium/config.json"), "utf8"),
  );
  const { runKinds, ...rest } = shipped;
  const version2 = {
    ...rest,
    version: 2,
    skill: "implement",
    arguments: "#{issue}",
  };
  const implementOnly = {
    ...rest,
    runKinds: { implement: runKinds.implement },
  };
  delete implementOnly.triageResult;
  assert.equal(factoryConfigurationFailure(implementOnly), null);
  for (const kind of runKindNames) {
    for (const resultLabels of [[], ["type:", "factory:skip"]])
      assert.equal(
        factoryConfigurationFailure({
          ...shipped,
          runKinds: {
            ...runKinds,
            [kind]: { ...runKinds[kind], resultLabels },
          },
        }),
        null,
        `${kind}: ${JSON.stringify(resultLabels)}`,
      );
  }
  for (const configuration of [
    version2,
    { ...version2, version: 3 },
    { ...shipped, runKinds: { triage: runKinds.triage } },
    {
      ...shipped,
      labels: { ...shipped.labels, needsInput: "factory:needs-input" },
    },
    { ...shipped, labels: { ...shipped.labels, other: "State:Ready" } },
    {
      ...shipped,
      runKinds: {
        ...runKinds,
        implement: { ...runKinds.implement, model: "claude-opus-5-5" },
      },
    },
    {
      ...shipped,
      runKinds: { ...runKinds, review: { skill: "review", arguments: null } },
    },
    ...["triage", "review"].flatMap((kind) =>
      ["provider", "model", "effort"].map((field) => ({
        ...shipped,
        runKinds: {
          ...runKinds,
          [kind]: { ...runKinds[kind], [field]: "embedded-choice" },
        },
      })),
    ),
    {
      ...shipped,
      runKinds: {
        ...runKinds,
        implement: { ...runKinds.implement, retry: {} },
      },
    },
    { ...implementOnly, runKinds },
    ...runKindNames.flatMap((kind) =>
      [
        null,
        "model:",
        [""],
        [" model:"],
        ["model: "],
        [1],
        ["model:", "model:"],
      ].map((resultLabels) => ({
        ...shipped,
        runKinds: {
          ...runKinds,
          [kind]: { ...runKinds[kind], resultLabels },
        },
      })),
    ),
  ])
    assert.notEqual(
      factoryConfigurationFailure(configuration),
      null,
      JSON.stringify(configuration),
    );
});

test("this repository's toolchain Dockerfile has one stage and needs no build context", () => {
  const dockerfile = readFileSync(
    join(root, ".scriptorium/Dockerfile"),
    "utf8",
  );
  assert.equal([...dockerfile.matchAll(/^FROM\s/gim)].length, 1);
  assert.doesNotMatch(dockerfile, /^(?:COPY|ADD|ENTRYPOINT|CMD)\s/im);
});

test("no tracked file reaches the observation limit that would reject inspection", () => {
  const oversized = trackedFiles()
    .map((path) => ({ path, state: lstatSync(join(root, path)) }))
    .filter(({ state }) => state.isFile() && state.size >= observationFileLimit)
    .map(({ path, state }) => `${path} (${state.size} bytes)`);

  assert.deepEqual(
    oversized,
    [],
    `keep every tracked file below ${observationFileLimit} bytes so the CLI can observe it`,
  );
});

// Expected digests were taken from the upstream v1.3.1 checkout, independently
// of the distributed snapshot. Keep the plugin manifest as the set authority.
const upstreamSnapshot = JSON.parse(
  readFileSync(join(root, "test/fixtures/mattpocock-v1.3.1.json"), "utf8"),
);
const snapshotRoot = join(root, "vendor/mattpocock-skills");
const upstreamManifest = JSON.parse(
  readFileSync(join(snapshotRoot, ".claude-plugin/plugin.json"), "utf8"),
);

function declaredSkills() {
  return manifestDeclarations()
    .filter(({ kind }) => kind === "skill")
    .map(({ name, source }) => ({ name, source }));
}

function snapshotFiles(directory, prefix = "") {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = `${prefix}${entry.name}`;
    return entry.isDirectory()
      ? snapshotFiles(join(directory, entry.name), `${path}/`)
      : [path];
  });
}

// Adoption installs only workflow skills, as ADR 0018 decides, each an owned
// skill (ADR 0028): 17 taken from upstream, triage among them (ADR 0021), and
// the creation skills, babysit, factory, orchestrate, release, retro and review,
// written for Repo Canon.
const workflowSkills = [
  "babysit",
  "code-review",
  "codebase-design",
  "create-adopted-repo",
  "create-repository",
  "diagnosing-bugs",
  "domain-modeling",
  "factory",
  "grill-with-docs",
  "grilling",
  "implement",
  "improve-codebase-architecture",
  "orchestrate",
  "pr",
  "prototype",
  "release",
  "research",
  "retro",
  "review",
  "tdd",
  "to-spec",
  "to-tickets",
  "triage",
  "wayfinder",
  "writing-for-agents",
];

test("named workflow skills are discoverable in both harnesses with a name-only trigger", () => {
  for (const name of [
    "grill-with-docs",
    "improve-codebase-architecture",
    "to-spec",
    "to-tickets",
    "triage",
    "wayfinder",
  ]) {
    const directory = join(root, ".agents/skills", name);
    const frontmatter = readFileSync(join(directory, "SKILL.md"), "utf8").split(
      "---",
    )[1];
    assert.match(frontmatter, /^disable-model-invocation: false$/m, name);
    assert.ok(
      frontmatter.includes(
        `description: Use only when the request names ${name}. `,
      ),
      name,
    );
    assert.match(
      readFileSync(join(directory, "agents/openai.yaml"), "utf8"),
      /^ {2}allow_implicit_invocation: true$/m,
      name,
    );
  }
});

test("implement allows model invocation in both harness formats", () => {
  const directory = join(root, ".agents/skills/implement");
  const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(
    readFileSync(join(directory, "SKILL.md"), "utf8"),
  )?.[1];
  assert.ok(frontmatter);
  assert.doesNotMatch(frontmatter, /^disable-model-invocation:/m);
  assert.match(
    readFileSync(join(directory, "agents/openai.yaml"), "utf8"),
    /^ {2}allow_implicit_invocation: true$/m,
  );
});

test("creation entry points are discoverable standalone and allow model invocation", () => {
  const bundled = readdirSync(join(root, ".agents/skills"), {
    withFileTypes: true,
  })
    .filter((entry) => entry.isDirectory())
    .filter((entry) =>
      existsSync(join(root, ".agents/skills", entry.name, "SKILL.md")),
    )
    .map((entry) => entry.name);
  for (const name of ["create-repository", "create-adopted-repo"]) {
    assert.ok(bundled.includes(name), name);
    const directory = join(root, ".agents/skills", name);
    const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(
      readFileSync(join(directory, "SKILL.md"), "utf8"),
    )?.[1];
    assert.ok(frontmatter);
    assert.match(frontmatter, /^disable-model-invocation: false$/m);
    assert.match(
      readFileSync(join(directory, "agents/openai.yaml"), "utf8"),
      /^ {2}allow_implicit_invocation: true$/m,
    );
  }
});

// The skill setup files take these seeds as their upstream bases (ADR 0028),
// so they stay vendored without the setup skill itself.
const setupSeeds =
  /^skills\/engineering\/setup-matt-pocock-skills\/(?!SKILL\.md$)[^/]+\.md$/;

test("adoption declares exactly the workflow skills and no show-me skill", () => {
  assert.deepEqual(
    declaredSkills()
      .map(({ name }) => name)
      .sort(),
    workflowSkills,
  );
  assert.ok(!existsSync(join(root, "vendor/humanlayer-skills/skills/show-me")));
});

test("both profiles install HumanLayer's pinned upstream license beside the skills", () => {
  for (const profile of ["standard", "factory"])
    assert.deepEqual(
      declarations(root)[profile].find(
        ({ id }) => id === "humanlayer-skills-license",
      ),
      {
        id: "humanlayer-skills-license",
        kind: "file",
        target: ".agents/skills/LICENSE.humanlayer-skills",
        exact: "vendor/humanlayer-skills/LICENSE",
      },
    );

  const directory = join(root, "vendor/humanlayer-skills");
  assert.deepEqual(snapshotFiles(directory).sort(), [
    "LICENSE",
    "UPSTREAM.json",
  ]);
  assert.deepEqual(
    JSON.parse(readFileSync(join(directory, "UPSTREAM.json"), "utf8")),
    {
      repository: "https://github.com/humanlayer/skills",
      commit: "653b6411c1f70c275a18e37673b042ff99f67ceb",
      path: "LICENSE",
    },
  );
  // Digest from the pinned upstream LICENSE, independently downloaded and
  // compared with the copy shipped in v0.10.1. Never derive it from vendor/.
  assert.equal(
    createHash("sha256")
      .update(readFileSync(join(directory, "LICENSE")))
      .digest("hex"),
    "5f13c18ea00ea5c1384f41745feeca774079164f7f59a92e4ac0899ad217b26f",
  );
});

// Notices in credits are literal copies; THIRD_PARTY_NOTICES links to copies.
const licensePaths = [
  "vendor/mattpocock-skills/LICENSE",
  "vendor/humanlayer-skills/LICENSE",
  "vendor/marked/LICENSE",
  "vendor/parse5/LICENSE.parse5",
  "vendor/parse5/LICENSE.entities",
  "vendor/postern/LICENSE",
];

function noticeLinks(text) {
  return localLinks(
    root,
    "THIRD_PARTY_NOTICES.md",
    interpretMarkdown(text).content.elements,
  ).map(({ path }) => path);
}

function checkNotices(readBytes) {
  const links = noticeLinks(
    readBytes("THIRD_PARTY_NOTICES.md").toString("utf8"),
  );
  assert.deepEqual(links.toSorted(), ["LICENSE", ...licensePaths].toSorted());
  for (const path of links)
    assert.deepEqual(readBytes(path), readFileSync(join(root, path)), path);
  for (const { path, license } of skillNotices())
    assert.ok(
      readBytes(path).includes(readFileSync(join(root, license))),
      `${path} must reproduce ${license} byte for byte`,
    );
}

function skillNotices() {
  const bases = JSON.parse(read("upstream-bases.json")).skills;
  return declaredSkills().flatMap(({ name, source }) =>
    [
      ...(bases[name]?.path ? [licensePaths[0]] : []),
      ...(name === "pr" ? [licensePaths[1]] : []),
    ].map((license) => ({ path: `${source}/CREDITS.md`, license })),
  );
}

test("owned skills and third-party notices retain their vendored licenses byte for byte", () => {
  checkNotices((path) => readFileSync(join(root, path)));
  const notices = read("THIRD_PARTY_NOTICES.md");
  const reordered = notices
    .replaceAll(licensePaths[0], "LICENSE.swap")
    .replaceAll(licensePaths[1], licensePaths[0])
    .replaceAll("LICENSE.swap", licensePaths[1]);
  checkNotices((path) =>
    path === "THIRD_PARTY_NOTICES.md"
      ? Buffer.from(reordered)
      : readFileSync(join(root, path)),
  );
});

test("dropped or altered license notices fail, including linked notices", () => {
  const readBytes = (path) => readFileSync(join(root, path));
  for (const { path, license: licensePath } of [
    ...skillNotices(),
    ...licensePaths.map((path) => ({ path, license: path })),
  ]) {
    const original = readBytes(path);
    const license = readBytes(licensePath);
    for (const replacement of [
      Buffer.alloc(0),
      Buffer.from(license.toString().replace("Copyright", "Altered copyright")),
    ]) {
      const changed = Buffer.from(
        original.toString().replace(license.toString(), replacement.toString()),
      );
      assert.throws(
        () =>
          checkNotices((requested) =>
            requested === path ? changed : readBytes(requested),
          ),
        assert.AssertionError,
        path,
      );
    }
  }
  const text = read("THIRD_PARTY_NOTICES.md");
  for (const target of licensePaths)
    assert.throws(
      () =>
        checkNotices((path) =>
          path === "THIRD_PARTY_NOTICES.md"
            ? Buffer.from(text.replace(target, "LICENSE"))
            : readBytes(path),
        ),
      assert.AssertionError,
      target,
    );
});

test("operations retaining third-party notices also retain every linked license", () => {
  const licenses = noticeLinks(read("THIRD_PARTY_NOTICES.md"));
  const resources = declaredOperations(root)
    .map(({ run }) => run.resources ?? [])
    .filter((paths) => paths.includes("THIRD_PARTY_NOTICES.md"));
  assert.ok(resources.length > 0);
  for (const paths of resources)
    for (const license of licenses) {
      assert.ok(
        paths.includes(license),
        `retain ${license} with third-party notices`,
      );
      assert.ok(existsSync(join(root, license)), `${license} exists`);
    }
});

test("the vendored Matt Pocock tree holds only owned skills' upstream bases and setup seeds, matching v1.3.1", () => {
  assert.equal(upstreamManifest.version, "1.3.1");
  assert.deepEqual(snapshotIdentity(root), {
    repository: "https://github.com/mattpocock/skills",
    tag: upstreamSnapshot.tag,
    commit: upstreamSnapshot.commit,
  });
  const { skills: sources, setupFiles } = basePaths(root);
  for (const seed of setupFiles)
    assert.match(seed, setupSeeds, `${seed} is a setup seed`);
  for (const source of sources) {
    assert.ok(
      upstreamManifest.skills.includes(`./${source}`),
      `${source} is a skill of the pinned manifest`,
    );
  }
  const retained = Object.keys(upstreamSnapshot.files).filter(
    (path) =>
      !path.startsWith("skills/") ||
      setupSeeds.test(path) ||
      sources.some((source) => path.startsWith(`${source}/`)),
  );
  // UPSTREAM.json is Repo Canon's provenance record, not an upstream file.
  assert.deepEqual(
    snapshotFiles(snapshotRoot)
      .filter((path) => path !== "UPSTREAM.json")
      .sort(),
    retained.sort(),
  );
  for (const path of retained) {
    assert.equal(
      createHash("sha256")
        .update(readFileSync(join(snapshotRoot, path)))
        .digest("hex"),
      upstreamSnapshot.files[path],
      `${path} matches ${upstreamSnapshot.tag} (${upstreamSnapshot.commit})`,
    );
  }
});

// A route is a `/name` invocation or a Skill tool call naming the skill in the
// same sentence, such as `call the Skill tool twice, for "a" and "b"`.
function routesTo(content, target) {
  const name = RegExp.escape(target);
  return (
    new RegExp(`/${name}(?![a-z0-9-])`).test(content) ||
    new RegExp(`Skill tool\\b[^.\\n]*?["\`]${name}["\`]`).test(content)
  );
}

// Owned skills are edited rather than overridden, so none routes to a skill
// that adoption does not install.
test("installed skills route to no uninstalled vendored skill", () => {
  const installed = declaredSkills();
  // An owned skill taken from upstream is installed under its upstream name.
  const uninstalled = upstreamManifest.skills
    .map((path) => basename(path))
    .filter((name) => !installed.some((skill) => skill.name === name));
  assert.ok(uninstalled.includes("setup-matt-pocock-skills"));
  for (const { name, source } of installed) {
    for (const path of snapshotFiles(join(root, source))) {
      const content = readFileSync(join(root, source, path), "utf8");
      for (const target of uninstalled)
        assert.ok(
          !routesTo(content, target),
          `${name} (${source}/${path}) routes to uninstalled ${target}; edit the owned skill instead of overriding the route`,
        );
    }
  }
});

test("the owned setup files install from themselves and record how they differ from their v1.3.1 seeds", () => {
  const declared = manifestDeclarations();
  const bases = JSON.parse(
    readFileSync(join(root, "upstream-bases.json"), "utf8"),
  ).files;
  for (const { target, seed, edited } of [
    { target: "docs/agents/domain.md", seed: "domain.md", edited: true },
    {
      target: "docs/agents/issue-tracker.md",
      seed: "issue-tracker-github.md",
      edited: true,
    },
    {
      target: "docs/agents/triage-labels.md",
      seed: "triage-labels.md",
      edited: true,
    },
  ]) {
    assert.ok(
      declared.some(
        (entry) => entry.target === target && entry.exact === target,
      ),
    );
    const sameAsSeed =
      createHash("sha256")
        .update(readFileSync(join(root, target)))
        .digest("hex") ===
      upstreamSnapshot.files[
        `skills/engineering/setup-matt-pocock-skills/${seed}`
      ];
    assert.equal(sameAsSeed, !edited, `${target} edited: ${edited}`);
    assert.equal(bases[target].edits === null, !edited, target);
  }
});

const triageDocuments = snapshotFiles(join(root, ".agents/skills/triage"))
  .filter((path) => path.endsWith(".md") && path !== "CREDITS.md")
  .map((path) => `.agents/skills/triage/${path}`);

test("setup overrides have no second home in shared documents", () => {
  for (const document of [
    "CONTRIBUTING.md",
    "rules/github-repository-configuration.md",
    "rules/factory-workflow.md",
    "rules/documentation.md",
    "AGENTS.md",
    "docs/agents/README.md",
    ...triageDocuments,
  ])
    assert.doesNotMatch(
      read(document).replaceAll(/\s+/g, " "),
      /take precedence over (?:its|the configuration's) upstream Meaning column|upstream tracker guide|precedence over the fallback/,
      document,
    );
  for (const [path, required] of [
    ["CONTRIBUTING.md", ["Triage", "Readiness"]],
    ["rules/factory-workflow.md", ["State labels"]],
  ]) {
    const headings = interpretMarkdown(read(path)).headings.map(
      ({ name }) => name,
    );
    for (const name of required)
      assert.ok(headings.includes(name), `${path}: ${name}`);
  }
});

test("the agent documentation index links the triage label mapping", () => {
  assert.ok(
    localLinks(
      root,
      "docs/agents/README.md",
      interpretMarkdown(read("docs/agents/README.md")).content.elements,
    ).some(
      ({ path, broken }) => path === "docs/agents/triage-labels.md" && !broken,
    ),
  );
});

test("the pr skill has a Related issue section", () => {
  assert.ok(
    interpretMarkdown(read(".agents/skills/pr/SKILL.md")).headings.some(
      ({ name, level }) => name === "Related issue" && level === 3,
    ),
  );
  assert.deepEqual(
    interpretMarkdown(read(".github/PULL_REQUEST_TEMPLATE.md")).headings.map(
      ({ name }) => name,
    ),
    ["Summary", "Evidence", "Merge Danger", "Related issue"],
  );
});

test("adoption installs the model-invocable babysit skill in place of deliver", () => {
  assert.deepEqual(
    declaredSkills().find((skill) => skill.name === "babysit"),
    { name: "babysit", source: ".agents/skills/babysit" },
  );
  assert.ok(!declaredSkills().some(({ name }) => name === "deliver"));
  const frontmatter =
    /^---\n([\s\S]*?)\n---\n/.exec(
      readFileSync(join(root, ".agents/skills/babysit/SKILL.md"), "utf8"),
    )?.[1] ?? "";
  assert.match(frontmatter, /^name: babysit$/m);
  assert.match(frontmatter, /^description: \S/m);
  assert.doesNotMatch(frontmatter, /disable-model-invocation/);
  assert.deepEqual(readdirSync(join(root, ".agents/skills/babysit")).sort(), [
    "BRANCH-UPDATE.md",
    "COMMANDS.md",
    "CREDITS.md",
    "SKILL.md",
    "body-links.mjs",
    "branch-update.mjs",
    "declared-deletions.mjs",
    "land-deadline.mjs",
    "land-evidence.mjs",
    "land-git.mjs",
    "land-operation.mjs",
    "land-owner.mjs",
    "land.mjs",
    "merge.mjs",
    "owner-gates.mjs",
    "platform.mjs",
    "pull-request-reviewer.mjs",
    "request.mjs",
    "required-checks.mjs",
    "review-outcome.mjs",
    "review-policy.mjs",
    "reviewer.mjs",
    "runtime",
    "runtime-module.mjs",
    "trusted-result-account.mjs",
    "trusted-review-config.mjs",
    "wait.mjs",
  ]);
});

test("adoption installs Repo Canon's own triage, with its retained files", () => {
  assert.deepEqual(
    declaredSkills().find((skill) => skill.name === "triage"),
    { name: "triage", source: ".agents/skills/triage" },
  );
  const owned = join(root, ".agents/skills/triage");
  assert.deepEqual(
    snapshotFiles(owned)
      .filter((path) => !path.startsWith("runtime/"))
      .sort(),
    [
      "ACCEPT.md",
      "AGENT-BRIEF.md",
      "CREDITS.md",
      "FACTORY.md",
      "ORCHESTRATING.md",
      "OUT-OF-SCOPE.md",
      "REVIEW.md",
      "SKILL.md",
      "agents/openai.yaml",
      "ready.mjs",
    ],
  );
  assert.ok(
    existsSync(join(snapshotRoot, "skills/engineering/triage/SKILL.md")),
    "the vendored snapshot keeps triage's upstream base",
  );
  const config = "agents/openai.yaml";
  assert.equal(
    readFileSync(join(owned, config), "utf8"),
    readFileSync(
      join(snapshotRoot, "skills/engineering/triage", config),
      "utf8",
    ).replace(
      "allow_implicit_invocation: false",
      "allow_implicit_invocation: true",
    ),
    "triage retains its upstream interface and enables discovery",
  );
});

test("only workbench installs its owner-facing skills, while Canon retains the complete orchestrate source", () => {
  for (const [profile, selected] of Object.entries(declarations(root))) {
    assert.deepEqual(
      selected
        .filter(({ kind }) => kind === "skill")
        .map(({ name }) => name)
        .sort(),
      workflowSkills.filter((name) =>
        profile === "workbench"
          ? name !== "factory"
          : ![
              "create-adopted-repo",
              "create-repository",
              "orchestrate",
              "retro",
            ].includes(name) &&
            (profile === "factory" || name !== "factory"),
      ),
      `${profile} skill membership`,
    );
  }
  assert.deepEqual(
    declaredSkills().find((skill) => skill.name === "orchestrate"),
    { name: "orchestrate", source: ".agents/skills/orchestrate" },
  );
  const directory = join(root, ".agents/skills/orchestrate");
  assert.deepEqual(
    snapshotFiles(directory)
      .filter((path) => !path.startsWith("runtime/"))
      .sort(),
    [
      "CREDITS.md",
      "SKILL.md",
      "admission.mjs",
      "agents/openai.yaml",
      "references/admission.md",
      "references/assignments.md",
      "references/close.md",
      "references/handover.md",
      "references/intake.md",
      "references/launches.md",
      "references/previous-procedure.md",
      "references/templates.md",
      "references/updates.md",
      "references/writing-while-waiting.md",
      "workbench.mjs",
    ],
  );
  const frontmatter =
    /^---\n([\s\S]*?)\n---\n/.exec(
      readFileSync(join(directory, "SKILL.md"), "utf8"),
    )?.[1] ?? "";
  assert.match(frontmatter, /^name: orchestrate$/m);
  assert.match(frontmatter, /^description: \S/m);
  // Naming it in ordinary speech loads it, so both harnesses must list it.
  assert.match(frontmatter, /^disable-model-invocation: false$/m);
  assert.match(
    readFileSync(join(directory, "agents/openai.yaml"), "utf8"),
    /^ {2}allow_implicit_invocation: true$/m,
  );
});

// The entry runs requests through `scriptorium`. The previous Workbench procedure keeps
// shipping for running plans, but the entry never routes a session to it.
test("orchestrate's entry links only its assignment format", () => {
  const path = ".agents/skills/orchestrate/SKILL.md";
  const core = read(path);
  assert.deepEqual(
    localLinks(root, path, interpretMarkdown(core).content.elements)
      .filter((link) => link.path !== path)
      .map((link) => [link.path, Boolean(link.broken)]),
    [[".agents/skills/orchestrate/references/assignments.md", false]],
  );
  assert.doesNotMatch(core, /workbench\.mjs|admission|`workbench /);
  assert.equal(core.match(/previous-procedure\.md/g)?.length, 1);
});

test("the previous orchestrate procedure keeps its sections and links its references", () => {
  const path = ".agents/skills/orchestrate/references/previous-procedure.md";
  const document = interpretMarkdown(read(path));
  const links = localLinks(root, path, document.content.elements);
  for (const name of orchestrateReferences)
    assert.ok(
      links.some(
        (link) =>
          link.path === `.agents/skills/orchestrate/references/${name}` &&
          !link.broken,
      ),
      `links ${name}`,
    );
  for (const section of [
    "Workbench",
    "Lifecycle",
    "The wait step",
    "Report-back",
  ])
    assert.ok(
      document.headings.some(
        ({ name, level }) => name === section && level === 2,
      ),
      section,
    );
});

test("hand launches use the generated brief, with no launch template left to copy", () => {
  const tokens = marked.lexer(
    read(".agents/skills/orchestrate/references/launches.md"),
  );
  assert.ok(
    !tokens.some((token) => token.type === "code" && token.lang === "text"),
  );
  const headings = tokens
    .filter((token) => token.type === "heading")
    .map((token) => token.text);
  for (const name of "Triage run|Grill|Publication and review|Architecture review|Retro|Shared launch template".split(
    "|",
  ))
    assert.ok(!headings.includes(name), name);
  for (const name of "Starting a launch|Owner steps|Worker|Replacing a worker|Expedited change|Handover|The workbench script".split(
    "|",
  ))
    assert.ok(headings.includes(name), name);
  const stages = marked
    .lexer(read("rules/factory-workflow.md"))
    .find((token) => token.type === "table");
  assert.ok(stages?.type === "table");
  assert.equal(stages.header.length, 4);
  for (const [stage, , skill, input] of stages.rows) {
    const named = skill.tokens.map((token) => token.type).includes("codespan");
    assert.ok(named || /^none\b/i.test(skill.text), stage.text);
    assert.ok(input.text, stage.text);
  }
  // Brief review is triage's accept mode, not a gap.
  const [, , briefReview] = stages.rows.find(
    ([stage]) => stage.text === "Brief review and readiness",
  );
  const [named] = briefReview.tokens;
  assert.deepEqual([named.type, named.text], ["codespan", "triage"]);
});

test("improve-codebase-architecture keeps its line limit and launch heading order", () => {
  const architectureText = read(
    ".agents/skills/improve-codebase-architecture/SKILL.md",
  );
  const architectureLines = architectureText.trimEnd().split("\n").length;
  assert.ok(architectureLines <= 200);
  const architecture = interpretMarkdown(architectureText);
  const headings = architecture.headings.map(({ name }) => name);
  assert.ok(headings.includes("Orchestrated launch"));
  assert.ok(
    headings.indexOf("Orchestrated launch") < headings.indexOf("Process"),
  );
});

test("entry-point read sets resolve every member at its source", () => {
  const tree = directoryTree(root);
  const entries = entryPoints(tree);
  assert.deepEqual(
    entries,
    ownedSkills(root)
      .map(({ name }) => name)
      .sort(),
  );
  const sets = new Map(entries.map((name) => [name, readSet(tree, name)]));
  const orchestrate = sets.get("orchestrate").members;
  for (const member of [
    ".agents/skills/orchestrate/SKILL.md",
    ...orchestrateReferences.map(
      (name) => `.agents/skills/orchestrate/references/${name}`,
    ),
    ".agents/skills/orchestrate/references/assignments.md",
  ])
    assert.ok(orchestrate.includes(member), member);
  // The entry reads no repository policy or companion skill.
  assert.ok(
    orchestrate.every((member) =>
      member.startsWith(".agents/skills/orchestrate/"),
    ),
  );
  for (const rule of ["factory-workflow", "github-repository-configuration"])
    assert.ok(sets.get("factory").members.includes(`rules/${rule}.md`));
  const requiredCompanions = {
    "create-adopted-repo": ["create-repository"],
    "grill-with-docs": ["grilling", "domain-modeling", "to-spec", "to-tickets"],
  };
  for (const [entry, companions] of Object.entries(requiredCompanions)) {
    const { members } = sets.get(entry);
    const unique = new Set(members);
    for (const companion of companions)
      for (const member of sets.get(companion).members)
        assert.ok(
          unique.has(member),
          `${entry} must reach ${member} via ${companion}`,
        );
  }
  for (const { members } of sets.values()) {
    for (const member of members) {
      assert.match(member, /\.md$/);
      assert.doesNotMatch(
        member,
        /(?:CREDITS\.md|GLOSSARY\.md|docs\/adr\/|\.repo-standards\/)/,
      );
    }
  }
});

test("owned skill Markdown honors its word ceilings and frozen allowances", () => {
  assert.deepEqual(checkSkillWords(directoryTree(root)).failures, []);
});

// Check the whole installed directory and the shared delegation guidance.
// The only exempt test source is this exact detector declaration; comments,
// strings and assertions elsewhere in the test remain subject to the scan.
const privateOrchestrationNames =
  /\bT3(?:\b|code)|\bt3_|\bt3:|delegate_task|schedule_task|watch_pull_request/i;

test("shared orchestration material excludes private application mappings everywhere", () => {
  const directory = join(root, ".agents/skills/orchestrate");
  const paths = [
    ...snapshotFiles(directory).map(
      (path) => `.agents/skills/orchestrate/${path}`,
    ),
    "authoring-notes.md",
    "docs/usage/adopt-repo-canon.md",
    "docs/development/README.md",
    "AGENTS.md",
    "CONTRIBUTING.md",
    ...triageDocuments,
    "test/repository-conformance.test.mjs",
    "scripts/create-planning-skill-fixtures.mjs",
    "test/planning-skill-fixtures.test.mjs",
    "docs/development/skill-exercises.md",
  ];
  for (const path of paths) {
    let text = readFileSync(join(root, path), "utf8");
    if (path === "test/repository-conformance.test.mjs") {
      const detector = `const privateOrchestrationNames =\n  ${privateOrchestrationNames};`;
      assert.equal(
        text.split(detector).length,
        2,
        "one exact detector declaration",
      );
      text = text.replace(detector, "");
    }
    assert.doesNotMatch(text, privateOrchestrationNames, path);
  }
});

test("factory configuration pins the released schema", () => {
  const configuration = JSON.parse(read(".scriptorium/config.json"));
  assert.equal(
    configuration.$schema,
    "https://raw.githubusercontent.com/lutzseverino/scriptorium/scriptorium-v4.6.1/schemas/factory-configuration.schema.json",
  );
});

test("babysit leaves review and no-check outcome rules to the GitHub rules", () => {
  assert.doesNotMatch(
    read(".agents/skills/babysit/SKILL.md"),
    /comments on it that the configured reviewer|fully or partly|minutes of the latest review request|unfinished/,
  );
});

test("babysit leaves merge eligibility to the GitHub rules", () => {
  assert.doesNotMatch(
    read(".agents/skills/babysit/SKILL.md").replaceAll(/\s+/g, " "),
    /plan-limit 403|Resource not accessible by integration|bootstrap bypass|positive current-head success/,
  );
});

test("review routes failed reruns to babysit's failing-check step", () => {
  const failureStep = read(".agents/skills/babysit/SKILL.md").match(
    /^(\d+)\. Verify failing checks\b/m,
  );
  assert.ok(failureStep, "babysit must number its failing-check step");

  const failedRerun = read(".agents/skills/review/SKILL.md")
    .replaceAll(/\s+/g, " ")
    .match(/\bfailed check\b[^.]*/);
  assert.deepEqual(failedRerun?.[0].match(/\bsteps?\b|\d+/g), [
    "step",
    failureStep[1],
  ]);
});

test("readiness mechanics and brief syntax live only in the GitHub rules", () => {
  assert.doesNotMatch(
    read("CONTRIBUTING.md"),
    /issue_id|node_id|`admin`|`maintain`|`triage` role|brief's heading comes right after/,
  );
});

test("delivery and triage requirements keep their single homes", () => {
  /** @type {[string[], RegExp][]} */
  const homes = [
    [
      [
        "CONTRIBUTING.md",
        ".agents/skills/babysit/SKILL.md",
        ".agents/skills/implement/SKILL.md",
      ],
      /factory:skip/,
    ],
    [
      [".agents/skills/babysit/SKILL.md", ".agents/skills/implement/SKILL.md"],
      /factory:needs-input/,
    ],
    [
      [
        ".agents/skills/orchestrate/SKILL.md",
        ".agents/skills/orchestrate/references/previous-procedure.md",
      ],
      /Never infer a default|readiness label|`state:ready`/,
    ],
    [
      triageDocuments,
      /Never infer a default|Reversible within the work|one channel (?:for questions )?to the owner|never write a brief you accept|applies no readiness|cites only records in the repository/i,
    ],
    [
      [
        ...triageDocuments,
        ".agents/skills/orchestrate/SKILL.md",
        ".agents/skills/orchestrate/references/launches.md",
        ".agents/skills/orchestrate/references/previous-procedure.md",
      ],
      /The grill calls the Skill tool twice|updates `GLOSSARY\.md` and ADRs inline|in short rounds of numbered questions|one question at a time/,
    ],
    [
      ["CONTRIBUTING.md"],
      /request\.onOpen|request\.comment|reviewRequests|fully or partly|request bound|request phrase/,
    ],
    [
      [".agents/skills/babysit/SKILL.md"],
      /ticket or scope|another layer|only the owner writes/,
    ],
    [
      ["rules/factory-workflow.md"],
      /Owner review is required when either|Before merging a designated PR|Any head change requires renewed owner approval/,
    ],
  ];
  for (const [paths, phrase] of homes)
    for (const path of paths)
      assert.doesNotMatch(read(path).replaceAll(/\s+/g, " "), phrase, path);
  for (const file of ["request.mjs", "wait.mjs", "merge.mjs"])
    assert.doesNotMatch(
      read(`.agents/skills/babysit/${file}`),
      /update-branch|updateBranch/,
    );
});

// GitHub's heading anchor: lowercase, punctuation dropped, spaces hyphenated.
const headingAnchor = (name) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s/g, "-");

test("every skill step's comment rules section exists", () => {
  const anchors = interpretMarkdown(read("rules/comments.md")).headings.map(
    ({ name }) => headingAnchor(name),
  );
  const named = [];
  for (const { source } of declaredSkills())
    for (const path of readdirSync(join(root, source), { recursive: true }))
      if (String(path).endsWith(".md"))
        for (const [, anchor] of read(join(source, String(path))).matchAll(
          /\.repo-standards\/rules\/comments\.md#([\w-]+)/g,
        )) {
          named.push(anchor);
          assert.ok(anchors.includes(anchor), `${source}/${path}: #${anchor}`);
        }
  for (const skill of ["babysit", "factory", "orchestrate", "triage"])
    assert.ok(
      readdirSync(join(root, ".agents/skills", skill), { recursive: true })
        .filter((path) => String(path).endsWith(".md"))
        .some((path) =>
          read(join(".agents/skills", skill, String(path))).includes(
            ".repo-standards/rules/comments.md#",
          ),
        ),
      `${skill} names the comment rules' sections`,
    );
  assert.ok(named.length > 0);
});

test("the disclaimer lines live only in the comment rules and the shapes checks enforce", () => {
  const owners = ["rules/comments.md"];
  const documents = [
    "CONTRIBUTING.md",
    ...readdirSync(join(root, "rules")).map((name) => `rules/${name}`),
    ...declaredSkills().flatMap(({ source }) =>
      readdirSync(join(root, source), { recursive: true })
        .filter((path) => String(path).endsWith(".md"))
        .map((path) => join(source, String(path))),
    ),
  ];
  for (const path of documents.filter((path) => !owners.includes(path)))
    assert.doesNotMatch(read(path), /This was generated by AI/, path);
});

test("the comment rules' review template is the review merge accepts", () => {
  const head = "c".repeat(40);
  const reviews = interpretMarkdown(read("rules/comments.md"))
    .sections(["Reviews"])
    .values()
    .next().value[0];
  const template = marked
    .lexer(reviews.source)
    .find(({ type }) => type === "code").text;
  const unfilled = template.replace("<full head SHA>", head);
  assert.equal(completeReview(unfilled, head), false);
  const filled = unfilled
    .replace("<note>", "a gap")
    .replaceAll("`<path>:<line>`", "`rules/comments.md:1`")
    .replaceAll("<criterion, then the finding>", "Criterion: none. A finding.")
    .replace("<commit>", "1a2b3c4")
    .replace("<issue>", "#1");
  assert.equal(completeReview(filled, head), true);
  assert.equal(holdingReview(filled, head), false);
  const unfilledFinding = filled.replace(
    "Criterion: none. A finding.",
    "<criterion, then the finding>",
  );
  assert.equal(completeReview(unfilledFinding, head), false);
});

test("the comment rules' status-marker table is the validator's marker set", () => {
  const section = interpretMarkdown(read("rules/comments.md"))
    .sections(["Status markers"])
    .values()
    .next().value[0];
  const table = marked
    .lexer(section.source)
    .find(({ type }) => type === "table");
  assert.deepEqual(
    table.rows.map(([marker]) => marker.text.trim()),
    statusMarkers,
  );
});

test("the comment rules' lead-line examples start an accepted Agent Brief", () => {
  const section = interpretMarkdown(read("rules/comments.md"))
    .sections(["Lead line"])
    .values()
    .next().value[0];
  const leadLines = marked
    .lexer(section.source)
    .filter(({ type }) => type === "code")
    .flatMap(({ text }) => text.split("\n"));
  assert.ok(leadLines.length > 0);
  for (const leadLine of leadLines) {
    const decision = decideIssueContract({
      repository,
      event: { issue: { number: 42 } },
      issue: {
        number: 42,
        body: featureBody,
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
      comments: [
        {
          id: 12,
          user: { login: "maintainer" },
          body: completeAgentBrief.replace(/^[^\n]+/, leadLine),
        },
      ],
      issueEvents: [],
      blockedBy: [],
      parent: null,
      relatedIssues: {},
      permissions: {},
    });
    assert.equal(decision.exitCode, 0, decision.message);
  }
});

test("the comment rules' triage disclaimer example passes the issue-contract check", () => {
  const document = interpretMarkdown(read("rules/comments.md"));
  const policy = document.sections(["Disclaimers"]).values().next().value[0];
  const examples = marked
    .lexer(policy.source)
    .filter(({ type }) => type === "code");
  const triageLine = examples
    .map(({ text }) => text)
    .find((text) => text.startsWith(">") && text.includes("during triage"));
  assert.ok(triageLine);
  const decision = decideIssueContract({
    repository,
    event: { issue: { number: 42 } },
    issue: {
      number: 42,
      body: featureBody,
      labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
      state: "open",
    },
    comments: [
      {
        id: 12,
        user: { login: "maintainer" },
        body: completeAgentBrief.replace(/^[^\n]+/, triageLine),
      },
    ],
    issueEvents: [],
    blockedBy: [],
    parent: null,
    relatedIssues: {},
    permissions: {},
  });
  assert.equal(decision.exitCode, 0, decision.message);
  assert.match(decision.message, /valid triaged Agent Brief/i);
});
