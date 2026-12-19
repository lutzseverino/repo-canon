import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  chmodSync,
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
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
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

// Reconstruct the retained layout independently of the prepare and seed
// commands. The CI and selection text are stand-ins.
function retainedLayoutFixture(work, cli) {
  const source = join(work, "original-source");
  mkdirSync(source);
  const archive = join(work, "original-source.tar");
  git(root, "archive", `--output=${archive}`, "HEAD");
  checked("tar", ["-xf", archive, "-C", source]);
  const repository = join(work, "original-wordtally");
  mkdirSync(repository);
  const put = (path, content) => {
    const target = join(repository, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
    chmodSync(target, 0o644);
  };
  const fixture = pathToFileURL(
    join(source, "scripts/release/adoption-fixture.mjs"),
  ).href;
  const files = JSON.parse(
    checked(process.execPath, [
      "--input-type=module",
      "-e",
      "const { files } = await import(process.argv[1]); console.log(JSON.stringify(files));",
      fixture,
    ]),
  );
  delete files[".scriptorium/Dockerfile"];
  for (const [path, content] of Object.entries(files)) put(path, content);
  const validated = invoke(cli, source, ["source", "validate"]);
  assert.equal(validated.valid, true);
  const standard = validated.profiles.standard.declarations.filter(
    (entry) =>
      (!entry.platform || entry.platform === "github") &&
      (!entry["check-locations"] ||
        entry["check-locations"].includes("github")),
  );
  for (const entry of standard) {
    if (entry.exact) put(entry.target, readFileSync(join(source, entry.exact)));
    if (entry.rules && !entry.optional)
      put(
        `.repo-standards/rules/${entry.id}.md`,
        readFileSync(join(source, entry.rules)),
      );
    if (entry.kind === "skill") {
      const target = join(repository, ".agents/skills", entry.name);
      mkdirSync(dirname(target), { recursive: true });
      cpSync(join(source, entry.source), target, { recursive: true });
    }
  }
  put(
    ".repo-standards/selection.yaml",
    "profile: standard\nplatform: github\nchecks: github\n",
  );
  put(".github/workflows/ci.yml", "name: Wordtally tests\n");
  git(repository, "init", "--quiet", "--initial-branch=main");
  commitAll(repository, "Retained Wordtally layout");
  const tree = git(repository, "rev-parse", "HEAD^{tree}");
  return { repository, tree };
}

function prepare(work, cli, original, name = "guidance") {
  const revision = git(root, "rev-parse", "HEAD");
  const input = join(work, "case.json");
  writeFileSync(input, JSON.stringify({ seed: original, ...scenario }));
  const bundle = join(work, name);
  const report = exercise(["prepare", root, revision, cli, bundle, input]);
  assert.equal(report.candidate, revision);
  assert.equal(report.seedTree, original.tree);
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
  const original = retainedLayoutFixture(work, cli);
  const { bundle, pin } = prepare(work, cli, original);
  const checkout = seed(work, bundle, pin);
  const head = git(checkout, "rev-parse", "HEAD");
  assert.equal(git(checkout, "rev-parse", "HEAD^{tree}"), original.tree);
  assert.ok(existsSync(join(checkout, ".repo-standards/selection.yaml")));
  assert.ok(existsSync(join(checkout, rule)));
  assert.equal(existsSync(join(checkout, ".scriptorium/Dockerfile")), false);
  assert.equal(existsSync(join(checkout, "docs/agents/project.md")), false);
  assert.equal(
    existsSync(join(checkout, "docs/development/release-exercise.md")),
    false,
  );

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
  const original = retainedLayoutFixture(work, cli);
  const checkout = join(work, "wordtally");
  git(
    work,
    "clone",
    "--quiet",
    "--no-hardlinks",
    original.repository,
    checkout,
  );
  writeFileSync(join(checkout, reviewer), scenario.reviewer);
  commitAll(checkout, "Controlled reviewer on the trusted base");
  const base = git(checkout, "rev-parse", "HEAD");
  const { bundle, pin } = prepare(work, cli, original);
  exercise(["packet", bundle, pin, "resume", checkout, "base", base]);

  git(checkout, "checkout", "--quiet", "-b", "review");
  writeFileSync(join(checkout, "README.md"), scenario.readme);
  commitAll(checkout, "README change under review");
  const head = git(checkout, "rev-parse", "HEAD");
  // A local stand-in for the holding-review record. The offline packet reader
  // runs before the live caller's existing native-timeout and review checks.
  const holdingReview = join(work, "holding-review.json");
  const review = JSON.stringify({ base, commit: head, verdict: "holding" });
  writeFileSync(holdingReview, review);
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

  const checks = ".github/required-checks.json";
  writeFileSync(join(checkout, checks), "{}\n");
  rejects(packet("spec"), /checkout changed.*required-checks/);
  git(checkout, "restore", checks);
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
  const originalSkill = readFileSync(skill);
  writeFileSync(skill, "Substituted skill\n");
  rejects(packet("standards"), /guidance bundle changed.*review\/SKILL/);
  writeFileSync(skill, originalSkill);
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
  const { bundle, pin } = prepare(work, cli, retainedLayoutFixture(work, cli));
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
