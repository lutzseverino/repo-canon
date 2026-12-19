import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { adoptFixture } from "../scripts/release/adoption.mjs";
import { execFixtureGit } from "../scripts/support/fixture-git.mjs";
import {
  checkLocationSource,
  commitAll,
  fixtureDeferrals,
  invoke,
  sourceUrl,
  version,
} from "./helpers/check-locations.mjs";
import { publicCli } from "./helpers/fixture-source.mjs";

const tool = fileURLToPath(
  new URL("../scripts/release/exercise-guidance.mjs", import.meta.url),
);
const root = fileURLToPath(new URL("../", import.meta.url));
const reviewer = ".github/pull-request-reviewer.json";
const bridge = ".agents/skills/repository-standards/SKILL.md";
const rule = ".repo-standards/rules/planning.md";
const repositoryRules = [
  "comments",
  "github-repository-configuration",
  "planning",
  "project-readmes",
];
const paths = [
  null,
  "README.md",
  reviewer,
  "docs/development/release-exercise.md",
  "wordtally.mjs",
  ".github/workflows/ci.yml",
  "LICENSE",
  ".gitattributes",
  "docs/README.md",
  "docs/development/README.md",
  "docs/agents/project.md",
];
const scenario = {
  files: {
    "docs/development/release-exercise.md": "# Release exercise\n",
    "docs/agents/project.md": "# Wordtally exercise guidance\n",
    ".github/workflows/ci.yml": "name: Wordtally tests\n",
  },
  reviewer:
    JSON.stringify({
      version: 1,
      account: "fixture-reviewer",
      request: { comment: "Review this exercise", onOpen: false },
      unavailable: [],
      bounds: { responseMinutes: 1, reviewMinutes: 1 },
    }) + "\n",
  readme: "# Wordtally\n\n## Release exercise\n",
};

function workDirectory(t) {
  const work = mkdtempSync(join(tmpdir(), "canon-exercise-guidance-"));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  return work;
}

function run(executable, args, options = {}) {
  const child = spawnSync(executable, args, {
    encoding: "utf8",
    timeout: 30_000,
    ...options,
  });
  assert.ifError(child.error);
  return child;
}

function checked(executable, args, options) {
  const result = run(executable, args, options);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout.trim();
}

function exercise(args, options) {
  return JSON.parse(checked(process.execPath, [tool, ...args], options));
}

function rejects(args, diagnostic, options) {
  const result = run(process.execPath, [tool, ...args], options);
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, diagnostic);
}

function git(cwd, ...args) {
  return execFixtureGit(["-C", cwd, ...args]).trim();
}

function prepare(work, cli, name = "guidance") {
  const revision = git(root, "rev-parse", "HEAD");
  const input = join(work, "case.json");
  writeFileSync(input, JSON.stringify(scenario));
  const bundle = join(work, name);
  const report = exercise(["prepare", root, revision, cli, bundle, input]);
  assert.equal(report.candidate, revision);
  assert.equal(report.bundle, bundle);
  assert.match(report.pin, /^[a-f0-9]{64}$/);
  return report;
}

function seed(work, bundle, pin) {
  const checkout = join(work, "wordtally");
  exercise(["seed", bundle, pin, checkout]);
  git(checkout, "init", "--quiet", "--initial-branch=main");
  commitAll(checkout, "Wordtally seed");
  return checkout;
}

test("fresh and resumed Wordtally sessions verify guidance before hosted access", (t) => {
  const work = workDirectory(t);
  const cli = publicCli(work);
  const { bundle, pin } = prepare(work, cli);
  const checkout = seed(work, bundle, pin);
  const head = git(checkout, "rev-parse", "HEAD");

  // Run the first lookup from a clean checkout before any remote is configured.
  // Its exact agent map's link resolves inside the external verified guide.
  const fresh = exercise(
    ["packet", bundle, pin, "fresh", checkout, "seed", head],
    { cwd: checkout },
  );
  const guide = fresh.guide;
  const agentMap = readFileSync(join(guide, fresh.entry), "utf8");
  assert.equal(agentMap, readFileSync(join(checkout, "AGENTS.md"), "utf8"));
  assert.ok(agentMap.includes(`(${fresh.lookup})`));
  assert.ok(existsSync(join(guide, fresh.lookup)));
  assert.equal(git(checkout, "remote"), "");
  assert.equal(git(checkout, "status", "--porcelain"), "");

  const repository = exercise(["rules", bundle, pin], { cwd: checkout });
  assert.deepEqual(
    repository.rules.map(({ declaration }) => declaration),
    repositoryRules,
  );
  const readme = exercise(["rules", bundle, pin, "README.md"], {
    cwd: checkout,
  });
  assert.deepEqual(
    readme.rules.map(({ declaration }) => declaration),
    [...repositoryRules, "repository-readme"],
  );
  const resumed = exercise(
    ["packet", bundle, pin, "resume", checkout, "seed", head],
    { cwd: checkout },
  );
  assert.deepEqual(resumed, { ...fresh, role: "resume" });

  // Reproduce the original stop in the separate unadopted checkout. Even with
  // the public CLI skill, runtime and rule files it has no recorded selection.
  assert.equal(existsSync(join(checkout, bridge)), false);
  cpSync(
    join(
      bundle,
      "runtime/node_modules/@lutzseverino/repo-standards/skills/repository-standards",
    ),
    join(checkout, ".agents/skills/repository-standards"),
    { recursive: true },
  );
  cpSync(
    join(guide, ".repo-standards/rules"),
    join(checkout, ".repo-standards/rules"),
    { recursive: true },
  );
  cpSync(join(bundle, "runtime"), join(checkout, ".repo-standards/runtime"), {
    recursive: true,
  });
  const localCli = join(
    checkout,
    ".repo-standards/runtime/node_modules/@lutzseverino/repo-standards/dist/cli.js",
  );
  for (const path of [null, "README.md"]) {
    const stop = run(
      process.execPath,
      [localCli, "rules", ...(path ? [path] : []), "--json"],
      { cwd: checkout },
    );
    assert.equal(stop.status, 1);
    assert.match(stop.stdout + stop.stderr, /NO_SELECTION/);
  }
  assert.equal(existsSync(join(checkout, ".repo-standards/lock.json")), false);
  assert.equal(existsSync(join(checkout, ".repo-standards/state.json")), false);
  assert.equal(git(checkout, "remote"), "");
});

test("both independent packets verify the scenario separately and preserve delivery pins", (t) => {
  const work = workDirectory(t);
  const cli = publicCli(work);
  const initial = prepare(work, cli);
  const checkout = seed(work, initial.bundle, initial.pin);
  writeFileSync(join(checkout, reviewer), scenario.reviewer);
  commitAll(checkout, "Controlled reviewer on the trusted base");
  const base = git(checkout, "rev-parse", "HEAD");
  exercise([
    "packet",
    initial.bundle,
    initial.pin,
    "resume",
    checkout,
    "base",
    base,
  ]);

  git(checkout, "checkout", "--quiet", "-b", "review");
  writeFileSync(join(checkout, "README.md"), scenario.readme);
  commitAll(checkout, "README change under review");
  const head = git(checkout, "rev-parse", "HEAD");
  // A local stand-in for the holding-review record. The offline packet reader
  // runs before the live caller's existing native-timeout and review checks.
  const holdingReview = join(work, "holding-review.json");
  const review = JSON.stringify({ base, commit: head, verdict: "holding" });
  writeFileSync(holdingReview, review);
  const { bundle, pin } = prepare(work, cli, "recovery-guidance");
  const packet = (role) => [
    "packet",
    bundle,
    pin,
    role,
    checkout,
    "head",
    head,
    base,
  ];
  const standards = exercise(packet("standards"));
  const spec = exercise(packet("spec"));
  assert.deepEqual(spec, { ...standards, role: "spec" });
  assert.deepEqual(
    standards.queries.map(({ path }) => path),
    paths,
  );
  assert.equal(standards.base, base);
  assert.equal(standards.checkout, head);
  const beforeEdit = exercise([...packet("standards"), "--path", "README.md"]);
  assert.deepEqual(beforeEdit.queries, [standards.queries[1]]);
  assert.ok(JSON.stringify(standards).length < 16_000);
  assert.equal(git(checkout, "rev-parse", "main"), base);
  assert.equal(git(checkout, "rev-parse", "HEAD"), head);
  assert.equal(readFileSync(holdingReview, "utf8"), review);
  assert.equal(git(checkout, "status", "--porcelain"), "");
  rejects([...packet("spec").slice(0, -1), head], /declared trusted base/);

  const injected = join(checkout, "__proto__");
  writeFileSync(injected, "Unexpected input");
  rejects(
    [...packet("standards"), "--path", "README.md"],
    /unexpected __proto__/,
  );
  rmSync(injected);
  writeFileSync(join(checkout, reviewer), "{}\n");
  rejects(packet("spec"), /checkout changed.*reviewer/);
  git(checkout, "restore", reviewer);
  writeFileSync(join(checkout, "README.md"), "Stale staged README\n");
  git(checkout, "add", "README.md");
  writeFileSync(join(checkout, "README.md"), scenario.readme);
  rejects(packet("spec"), /staged tree differs/);
  git(checkout, "restore", "--staged", "README.md");

  // A head cannot supply any guidance, even if it matches the trusted
  // manifest or tries to redirect an AGENTS link.
  const impostor = join(checkout, "impostor");
  mkdirSync(impostor);
  cpSync(join(bundle, "manifest.json"), join(impostor, "manifest.json"));
  rejects(
    ["packet", impostor, pin, "spec", checkout, "head", head, base],
    /outside the exercise checkout/,
  );
  const untrusted = join(checkout, "AGENTS.md");
  writeFileSync(untrusted, "Untrusted pull request guidance\n");
  rejects(packet("spec"), /checkout changed AGENTS.md/);
  git(checkout, "restore", "AGENTS.md");
  rmSync(impostor, { recursive: true });

  const manifest = join(bundle, "manifest.json");
  const originalManifest = readFileSync(manifest, "utf8");
  writeFileSync(manifest, originalManifest.replace(standards.candidate, head));
  rejects(packet("standards"), /does not match the operator's pin/);
  writeFileSync(manifest, originalManifest);

  const guideRule = join(standards.guide, rule);
  renameSync(guideRule, join(work, "planning.md"));
  rejects(packet("standards"), /guidance bundle is missing.*planning/);
  symlinkSync(join(work, "planning.md"), guideRule);
  rejects(packet("spec"), /regular file.*planning/);
  rmSync(guideRule);
  renameSync(join(work, "planning.md"), guideRule);

  const skill = join(standards.guide, ".agents/skills/review/SKILL.md");
  const original = readFileSync(skill);
  writeFileSync(skill, "Substituted skill\n");
  rejects(packet("standards"), /guidance bundle changed.*review\/SKILL/);
  writeFileSync(skill, original);
  writeFileSync(
    join(
      bundle,
      "runtime/node_modules/@lutzseverino/repo-standards/package.json",
    ),
    "{}\n",
  );
  rejects(packet("spec"), /guidance bundle changed.*package.json/);
});

test("all eleven compact lookup results match a genuine CLI 13 standard GitHub adoption control", (t) => {
  const work = workDirectory(t);
  const cli = publicCli(work);
  const { bundle, pin } = prepare(work, cli);
  const control = join(work, "control");
  mkdirSync(control);
  checkLocationSource(t, root, work);
  const { project } = adoptFixture(
    cli,
    sourceUrl,
    version,
    "standard",
    "13.0.0",
    control,
    {
      requiredRemoteSetup: fixtureDeferrals(),
      initialArgs: [
        "--profile",
        "standard",
        "--standards-version",
        version,
        "--checks",
        "github",
      ],
    },
  );
  // Keep the scope confirmed on the original Wordtally fixture in both
  // views, and give the control the same scenario seed files after adoption.
  for (const [path, content] of Object.entries(scenario.files))
    writeFileSync(join(project, path), content);
  for (const path of paths) {
    const lookup = exercise(["rules", bundle, pin, ...(path ? [path] : [])]);
    const reference = invoke(cli, project, ["rules", ...(path ? [path] : [])]);
    const actual = lookup.rules.map((entry) => ({
      ...entry,
      content: readFileSync(join(lookup.guide, entry.path), "utf8"),
    }));
    assert.equal(lookup.path, reference.path);
    assert.deepEqual(actual, reference.rules, path ?? "repository");
  }
});
