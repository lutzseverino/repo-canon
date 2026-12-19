// The hosted exercise's offline guidance lives in an operator-controlled bundle.
// Seam (deferred): exercise lookup; consumers: 1; extract at 3.
import { createHash } from "node:crypto";
import {
  cpSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { pathToFileURL } from "node:url";
import { fail, parseJson, run, withTemporaryDirectory } from "./support.mjs";

const cliVersion = "13.0.0";
const profile = "standard";
const checks = "github";
const bridge = ".agents/skills/repository-standards/SKILL.md";
const ruleDirectory = ".repo-standards/rules";
const reviewerPath = ".github/pull-request-reviewer.json";
const releaseExercise = "docs/development/release-exercise.md";
const projectGuidance = "docs/agents/project.md";
const exerciseWorkflow = ".github/workflows/ci.yml";
const packetPaths = [
  null,
  "README.md",
  reviewerPath,
  releaseExercise,
  "wordtally.mjs",
  exerciseWorkflow,
  "LICENSE",
  ".gitattributes",
  "docs/README.md",
  "docs/development/README.md",
  projectGuidance,
];
const roles = ["fresh", "resume", "standards", "spec"];
const bundleFormat = "repo-canon/hosted-exercise-guidance/v2";

const offlineEnv = {
  PATH: process.env.PATH,
  LANG: "C",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_TERMINAL_PROMPT: "0",
  GIT_NO_REPLACE_OBJECTS: "1",
  GIT_NO_LAZY_FETCH: "1",
  GIT_ALLOW_PROTOCOL: "",
};

const bridgeText = `---
name: repository-standards
description: Resolve pinned guidance for this offline hosted exercise.
---

# Exercise rules lookup

Run the operator's verified \`exercise-guidance.mjs rules\` command with the
external bundle path and its recorded pin before work. Pass the repository-relative
path as the last argument before changing a file. Open only the rule files that
the result links in the verified guide. Reverify the session packet on entry,
on resume, for each review axis, and before changing files. Run the command
from the trusted tool directory. The operator's launch packet supplies the
command and paths.
`;

function command(executable, args, options = {}) {
  const child = run(executable, args, {
    env: offlineEnv,
    timeout: 60_000,
    ...options,
  });
  if (child.status !== 0)
    fail(`${executable} ${args[0]} failed: ${child.stderr.trim()}`);
  return child.stdout.trim();
}

function git(repository, ...args) {
  return command("git", ["-C", repository, ...args]);
}

function hash(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function readJson(path) {
  return parseJson(readFileSync(path, "utf8"), path);
}

function write(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function commitPin(pin) {
  if (!/^[a-f0-9]{40}$/.test(pin)) fail("Use a full Git commit SHA.");
  return pin;
}

function repositoryPath(path) {
  if (
    !path ||
    isAbsolute(path) ||
    path.includes("\\") ||
    path.split("/").some((part) => !part || [".", "..", ".git"].includes(part))
  )
    fail(`Expected a repository-relative path: ${path}`);
  return path;
}

function within(root, path) {
  const local = relative(root, path);
  return !isAbsolute(local) && local !== ".." && !local.startsWith(`..${sep}`);
}

function fileRecord(bytes, mode, project) {
  return {
    sha256: hash(bytes),
    mode,
    ...(project && {
      blob: createHash("sha1")
        .update(`blob ${bytes.length}\0`)
        .update(bytes)
        .digest("hex"),
    }),
  };
}

function inventory(
  root,
  { project = false, ignore = project ? ".git" : undefined } = {},
) {
  const files = Object.create(null);
  function visit(directory, prefix = "") {
    for (const entry of readdirSync(directory).sort()) {
      if (!prefix && entry === ignore) continue;
      const path = `${prefix}${entry}`;
      const absolute = join(directory, entry);
      const stat = lstatSync(absolute);
      if (stat.isDirectory()) visit(absolute, `${path}/`);
      else if (stat.isFile() && stat.nlink === 1) {
        files[path] = fileRecord(
          readFileSync(absolute),
          stat.mode & 0o111 ? "100755" : "100644",
          project,
        );
      } else fail(`Expected an independent regular file at ${path}.`);
    }
  }
  visit(root);
  return files;
}

function checkFiles(expected, actual, label) {
  for (const [path, entry] of Object.entries(expected)) {
    if (!Object.hasOwn(actual, path)) fail(`${label} is missing ${path}.`);
    if (JSON.stringify(entry) !== JSON.stringify(actual[path]))
      fail(`${label} changed ${path}.`);
  }
  for (const path of Object.keys(actual))
    if (!Object.hasOwn(expected, path))
      fail(`${label} contains unexpected ${path}.`);
}

function copy(source, destination) {
  mkdirSync(dirname(destination), { recursive: true });
  cpSync(source, destination, {
    recursive: true,
    force: false,
    errorOnExist: true,
  });
}

function copyCli(cli, bundle) {
  const entry = realpathSync(cli);
  const modules = resolve(dirname(entry), "../../..");
  if (entry !== join(modules, "@lutzseverino/repo-standards/dist/cli.js"))
    fail("Use the public CLI from its dedicated npm prefix.");
  const destination = join(bundle, "runtime/node_modules");
  for (const name of readdirSync(modules).filter(
    (name) => !name.startsWith("."),
  ))
    copy(join(modules, name), join(destination, name));
  const bundled = join(destination, "@lutzseverino/repo-standards/dist/cli.js");
  // Check copied runtime files before executing the provided tool.
  inventory(join(bundle, "runtime"));
  if (command(process.execPath, [bundled, "--version"]) !== cliVersion)
    fail(`Use Repository Standards CLI ${cliVersion}.`);
  return bundled;
}

function candidateTree(repository, candidate, directory) {
  if (
    git(repository, "rev-parse", "--verify", `${candidate}^{commit}`) !==
    candidate
  )
    fail("The candidate pin must name a commit.");
  return archiveTree(repository, candidate, directory, "source");
}

function archiveTree(repository, revision, directory, name) {
  const archive = join(directory, `${name}.tar`);
  git(
    repository,
    "archive",
    `--prefix=${name}/`,
    `--output=${archive}`,
    revision,
  );
  command("tar", ["-xf", archive, "-C", directory]);
  return join(directory, name);
}

function projectFiles(source, guide, declarations) {
  for (const declaration of declarations) {
    if (declaration.exact)
      copy(join(source, declaration.exact), join(guide, declaration.target));
    if (declaration.kind === "skill")
      copy(
        join(source, declaration.source),
        join(guide, ".agents/skills", declaration.name),
      );
  }
}

function ruleIndex(source, guide, declarations, draftScopes) {
  const rules = [];
  for (const declaration of declarations.filter(({ rules }) => rules)) {
    let targets =
      declaration.targets ??
      (declaration.kind === "file" ? { paths: [declaration.target] } : {});
    if (declaration.discovery) {
      const scope = draftScopes[declaration.id];
      if (!scope) {
        if (declaration.optional) continue;
        fail(`Wordtally needs confirmed scope for ${declaration.id}.`);
      }
      targets = { paths: scope.candidates, directories: [] };
    }
    const path = `${ruleDirectory}/${declaration.id}.md`;
    copy(join(source, declaration.rules), join(guide, path));
    rules.push({
      declaration: declaration.id,
      source: declaration.rules,
      path,
      paths: targets.paths ?? [],
      directories: targets.directories ?? [],
    });
  }
  return rules;
}

function coverage(rule, path) {
  if (!rule.paths.length && !rule.directories.length) return "repository";
  if (path === null) return undefined;
  if (rule.paths.includes(path)) return "path";
  if (
    rule.directories.some(
      (directory) => path === directory || path.startsWith(`${directory}/`),
    )
  )
    return "directory";
}

function lookup(rules, path) {
  if (path !== null) repositoryPath(path);
  return {
    path,
    rules: rules.flatMap((rule) => {
      const covers = coverage(rule, path);
      return covers
        ? [{ declaration: rule.declaration, coverage: covers, path: rule.path }]
        : [];
    }),
  };
}

function caseInputs(path) {
  const entry = readJson(path);
  if (
    !entry ||
    typeof entry !== "object" ||
    Array.isArray(entry) ||
    Object.keys(entry).some(
      (key) => !["seed", "reviewer", "readme"].includes(key),
    )
  )
    fail(
      "Use a case record with a trusted seed and optional reviewer and readme text.",
    );
  const seed = entry.seed;
  if (
    !seed ||
    Array.isArray(seed) ||
    typeof seed !== "object" ||
    Object.keys(seed).some((key) => !["repository", "tree"].includes(key)) ||
    typeof seed.repository !== "string" ||
    !isAbsolute(seed.repository) ||
    typeof seed.tree !== "string" ||
    !/^[a-f0-9]{40}$/.test(seed.tree) ||
    (Object.hasOwn(entry, "reviewer") &&
      (typeof entry.reviewer !== "string" || !entry.reviewer)) ||
    (Object.hasOwn(entry, "readme") &&
      (typeof entry.readme !== "string" || !entry.readme))
  )
    fail(
      "The case record needs an absolute seed repository path, a full tree SHA, and valid scenario edits.",
    );
  return entry;
}

function prepare(repository, revision, cli, destination, casePath) {
  const candidate = commitPin(revision);
  const scenario = caseInputs(casePath);
  const bundle = join(
    realpathSync(dirname(resolve(destination))),
    basename(resolve(destination)),
  );
  const sourceRepository = realpathSync(repository);
  const seedRepository = realpathSync(scenario.seed.repository);
  if ([sourceRepository, seedRepository].some((root) => within(root, bundle)))
    fail(
      "Keep the exercise bundle outside the candidate and seed repositories.",
    );
  mkdirSync(bundle, { mode: 0o700 });
  try {
    return withTemporaryDirectory("canon-exercise-source-", (directory) => {
      const source = candidateTree(sourceRepository, candidate, directory);
      const seedTree = scenario.seed.tree;
      if (git(seedRepository, "cat-file", "-t", seedTree) !== "tree")
        fail("The seed pin must name a Git tree.");
      const delivery = archiveTree(seedRepository, seedTree, directory, "seed");
      const seed = inventory(delivery, { project: true, ignore: null });
      verifyTree(seedRepository, seedTree, seed);
      for (const path of Object.keys(seed)) repositoryPath(path);
      copy(delivery, join(bundle, "seed"));
      const bundledCli = copyCli(cli, bundle);
      const validation = parseJson(
        command(process.execPath, [
          bundledCli,
          "source",
          "validate",
          source,
          "--json",
        ]),
        "candidate validation",
      );
      const selected = validation.profiles?.[profile];
      if (!validation.valid || !selected?.["check-locations"]?.includes(checks))
        fail(
          "The pinned candidate does not validate for standard GitHub checks.",
        );
      const declarations = selected.declarations.filter(
        (declaration) =>
          (!declaration.platform || declaration.platform === "github") &&
          (!declaration["check-locations"] ||
            declaration["check-locations"].includes(checks)),
      );
      const { files, scopes } = parseJson(
        command(process.execPath, [
          "--input-type=module",
          "-e",
          "const { files, scopes } = await import(process.argv[1]); console.log(JSON.stringify({ files, scopes }));",
          pathToFileURL(join(source, "scripts/release/adoption-fixture.mjs"))
            .href,
        ]),
        "pinned Wordtally fixture",
      );
      const guide = join(bundle, "guide");
      for (const [path, content] of Object.entries(files))
        if (path !== ".scriptorium/Dockerfile")
          write(join(guide, path), content);
      const documentation = declarations.find(
        ({ id }) => id === "documentation",
      );
      const proposal = parseJson(
        command(
          process.execPath,
          [join(source, documentation["discovery-script"].run.script)],
          {
            input: JSON.stringify({
              format: "repo-standards/discovery/v1",
              projectRoot: guide,
              declaration: "documentation",
              profile,
            }),
          },
        ),
        "Wordtally documentation scope",
      );
      const draft = proposal.declarations?.find(
        ({ id }) => id === "documentation",
      );
      if (
        proposal.format !== "repo-standards/scope/v2" ||
        !draft ||
        draft.unresolved.length
      )
        fail("The pinned Wordtally documentation scope needs confirmation.");
      const confirmed = Object.fromEntries(
        Object.entries({ ...scopes, documentation: draft })
          .filter(([id]) =>
            declarations.some((declaration) => declaration.id === id),
          )
          .map(([id, scope]) => {
            if (scope.unresolved.length)
              fail(`Wordtally needs confirmed scope for ${id}.`);
            return [
              id,
              {
                ...scope,
                candidates: scope.candidates.map(({ path }) => path),
              },
            ];
          }),
      );
      projectFiles(source, guide, declarations);
      const guidance = inventory(guide);
      // These files start the instruction chain and the independent review.
      for (const path of [
        "AGENTS.md",
        "CONTRIBUTING.md",
        "docs/agents/domain.md",
        "docs/agents/issue-tracker.md",
        ...["review", "code-review", "babysit", "implement"].map(
          (skill) => `.agents/skills/${skill}/SKILL.md`,
        ),
      ])
        if (!Object.hasOwn(guidance, path))
          fail(`The candidate guidance is missing ${path}.`);
      const rules = ruleIndex(source, guide, declarations, confirmed);
      if (!rules.some(({ path }) => path === `${ruleDirectory}/planning.md`))
        fail("The candidate guidance is missing the planning rules.");
      write(join(guide, bridge), bridgeText);
      const evidence = join(bundle, "inputs");
      copy(join(source, "standards.yaml"), join(evidence, "standards.yaml"));
      if (scenario.reviewer)
        write(join(evidence, "reviewer"), scenario.reviewer);
      if (scenario.readme) write(join(evidence, "readme"), scenario.readme);
      const manifest = {
        format: bundleFormat,
        candidate,
        profile,
        checks,
        cli: cliVersion,
        declarations: declarations.map(({ id }) => id),
        scopes: confirmed,
        seedTree,
        seed,
        rules,
        files: inventory(bundle),
      };
      const bytes = `${JSON.stringify(manifest, null, 2)}\n`;
      write(join(bundle, "manifest.json"), bytes);
      return { candidate, seedTree, pin: hash(bytes), bundle };
    });
  } catch (error) {
    rmSync(bundle, { recursive: true, force: true });
    throw error;
  }
}

function verifiedBundle(directory, pin) {
  const bundle = realpathSync(directory);
  const path = join(bundle, "manifest.json");
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.nlink !== 1)
    fail("Expected a regular exercise manifest.");
  const bytes = readFileSync(path);
  if (hash(bytes) !== pin)
    fail("The exercise manifest does not match the operator's pin.");
  const manifest = parseJson(bytes.toString("utf8"), "exercise manifest");
  if (
    manifest.format !== bundleFormat ||
    manifest.profile !== profile ||
    manifest.checks !== checks ||
    manifest.cli !== cliVersion
  )
    fail("The exercise manifest has an unsupported selection.");
  checkFiles(
    manifest.files,
    inventory(bundle, { ignore: "manifest.json" }),
    "The guidance bundle",
  );
  return { bundle, manifest };
}

function seedCheckout({ bundle, manifest }, destination) {
  const checkout = join(
    realpathSync(dirname(resolve(destination))),
    basename(resolve(destination)),
  );
  if (within(bundle, checkout))
    fail("Keep the checkout outside the guidance bundle.");
  mkdirSync(checkout);
  try {
    for (const path of Object.keys(manifest.seed))
      copy(join(bundle, "seed", path), join(checkout, path));
  } catch (error) {
    rmSync(checkout, { recursive: true, force: true });
    throw error;
  }
  return { checkout, candidate: manifest.candidate };
}

function phaseFiles(bundle, manifest, phase) {
  const expected = { ...manifest.seed };
  if (phase === "seed") return expected;
  if (!["base", "head"].includes(phase))
    fail("Use seed, base or head for the checkout phase.");
  for (const [path, input] of [
    [reviewerPath, "reviewer"],
    ["README.md", "readme"],
  ]) {
    if (input === "readme" && phase === "base") continue;
    const recorded = `inputs/${input}`;
    if (input === "reviewer" && !Object.hasOwn(manifest.files, recorded))
      continue;
    const bytes = readFileSync(join(bundle, recorded));
    expected[path] = fileRecord(bytes, "100644", true);
  }
  return expected;
}

function verifyTree(checkout, revision, expected) {
  const tree = git(
    checkout,
    "ls-tree",
    "-rz",
    "--format=%(objectmode) %(objectname)%x09%(path)",
    revision,
  )
    .split("\0")
    .filter(Boolean);
  const wanted = Object.entries(expected).map(
    ([path, { mode, blob }]) => `${mode} ${blob}\t${path}`,
  );
  if (JSON.stringify(tree.sort()) !== JSON.stringify(wanted.sort()))
    fail(`The Git tree at ${revision} differs from the expected files.`);
  return wanted.map((entry) => entry.replace("\t", " 0\t")).sort();
}

function packet(bundlePath, pin, role, directory, phase, revision, base, path) {
  if (!roles.includes(role))
    fail("Use fresh, resume, standards or spec for the packet role.");
  const bundle = realpathSync(bundlePath);
  const checkout = realpathSync(directory);
  if (within(checkout, bundle) || within(bundle, checkout))
    fail("Keep trusted guidance outside the exercise checkout.");
  const { manifest } = verifiedBundle(bundle, pin);
  const expected = phaseFiles(bundle, manifest, phase);
  checkFiles(expected, inventory(checkout, { project: true }), "The checkout");
  if (
    !lstatSync(join(checkout, ".git")).isDirectory() ||
    git(checkout, "rev-parse", "--verify", "HEAD") !== commitPin(revision)
  )
    fail("The checkout is at a different head than the exercise pin.");
  if (phase === "head") {
    const headers = git(checkout, "cat-file", "commit", revision).split(
      "\n\n",
      1,
    )[0];
    const parents = headers
      .split("\n")
      .filter((line) => line.startsWith("parent "));
    if (
      !base ||
      parents.length !== 1 ||
      parents[0] !== `parent ${commitPin(base)}`
    )
      fail(
        "The exercise head must have the declared trusted base as its only parent.",
      );
    verifyTree(checkout, base, phaseFiles(bundle, manifest, "base"));
  } else if (base) fail("A base pin is used only for the head phase.");
  const wanted = verifyTree(checkout, revision, expected);
  const index = git(checkout, "ls-files", "--stage", "-z")
    .split("\0")
    .filter(Boolean)
    .sort();
  if (JSON.stringify(index) !== JSON.stringify(wanted))
    fail("The staged tree differs from the declared checkout phase.");
  return {
    role,
    candidate: manifest.candidate,
    checkout: revision,
    ...(base && { base }),
    guide: join(bundle, "guide"),
    entry: "AGENTS.md",
    lookup: bridge,
    queries:
      path === undefined
        ? packetPaths.map((query) => lookup(manifest.rules, query))
        : [lookup(manifest.rules, path)],
  };
}

try {
  const [action, ...args] = process.argv.slice(2);
  let result;
  if (action === "prepare" && args.length === 5) {
    result = prepare(args[0], args[1], args[2], args[3], args[4]);
  } else if (action === "rules" && [2, 3].includes(args.length)) {
    const { bundle, manifest } = verifiedBundle(args[0], args[1]);
    result = {
      guide: join(bundle, "guide"),
      ...lookup(manifest.rules, args[2] ?? null),
    };
  } else if (action === "seed" && args.length === 3) {
    result = seedCheckout(verifiedBundle(args[0], args[1]), args[2]);
  } else if (action === "packet") {
    const path = args.at(-2) === "--path" ? args.splice(-2)[1] : undefined;
    if (![6, 7].includes(args.length))
      fail("Give the checkout phase and commit pins.");
    result = packet(
      args[0],
      args[1],
      args[2],
      args[3],
      args[4],
      args[5],
      args[6],
      path,
    );
  } else {
    fail(
      "Use prepare CANDIDATE_REPO COMMIT CLI BUNDLE CASE, rules BUNDLE PIN [PATH], seed BUNDLE PIN DESTINATION, or packet BUNDLE PIN ROLE CHECKOUT PHASE HEAD [BASE] [--path PATH].",
    );
  }
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(`exercise-guidance: ${error.message}`);
  process.exitCode = 1;
}
